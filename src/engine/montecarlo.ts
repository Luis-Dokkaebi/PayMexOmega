/**
 * Monte Carlo de volatilidad rugosa (rough Bergomi, Bayer-Friz-Gatheral 2016) con
 * régimen oculto de Markov (HMM calma/estrés) y saltos compensados.
 *
 *   v_t = ξ0 · m(régimen) · exp( η W^H_t − ½ η² Var[W^H_t] )
 *   W^H_t = √(2H) ∫_0^t (t−s)^{H−½} dW_s        (Riemann-Liouville / Volterra)
 *   d ln S = (μ − ½ v − λ κ) dt + √v (ρ dW + √(1−ρ²) dW⊥) + J dN
 *
 * Benchmark: movimiento browniano geométrico (GBM) con los mismos choques.
 */
import { excessKurtosis, gaussian, mulberry32, quantile, clamp } from './math'

export interface McParams {
  s0: number
  days: number
  rMxn: number
  rUsd: number
  sigmaImp: number
  rr25: number // 25Δ risk reversal en puntos de vol (positivo = calls USD caros)
  hurst: number
  eta: number
  driftAdj: number
  volMult: number
  pStress0: number
  nPaths: number
  seed: number
}

export interface McResult {
  steps: number
  dt: number
  rho: number
  paths: Float32Array // nPaths × (steps+1) spot
  vols: Float32Array // nPaths × (steps+1) varianza instantánea
  stressShare: Float32Array // fracción de trayectorias en estrés por paso
  terminal: Float64Array
  gbmTerminal: Float64Array
  fan: FanPoint[]
  kurtRough: number
  kurtGbm: number
  realizedVol: number
  elapsedMs: number
}

export interface FanPoint {
  day: number
  p01: number
  p05: number
  p25: number
  p50: number
  p75: number
  p95: number
  p99: number
}

const STRESS_VOL_MULT = 1.55
const P_CALM_TO_STRESS = 0.012 // diario
const P_STRESS_TO_CALM = 0.035 // diario
const JUMP = {
  calm: { lambda: 2, mu: 0.0, sd: 0.006 },
  stress: { lambda: 14, mu: 0.011, sd: 0.014 },
}

/** Pesos del kernel fraccional integrados por intervalo: w_k = ∫ (k·dt − s)^{H−½} ds / dt. */
export function volterraWeights(steps: number, dt: number, hurst: number): Float64Array {
  const a = hurst + 0.5
  const w = new Float64Array(steps + 1)
  for (let k = 1; k <= steps; k++) {
    w[k] = (Math.pow(k * dt, a) - Math.pow((k - 1) * dt, a)) / (a * dt)
  }
  return w
}

/** ρ spot-vol implícita desde el risk reversal 25Δ (heurística monotónica). */
export function rhoFromRiskReversal(rr25: number): number {
  return clamp(Math.tanh(rr25 / 2.2), -0.9, 0.9)
}

export function simulate(p: McParams): McResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const steps = Math.max(5, Math.round(p.days))
  const dt = 1 / 365
  const n = p.nPaths
  const H = clamp(p.hurst, 0.05, 0.5)
  const rho = rhoFromRiskReversal(p.rr25)
  const rhoBar = Math.sqrt(1 - rho * rho)
  const xi0 = Math.pow(p.sigmaImp * p.volMult, 2)
  const mu = p.rMxn - p.rUsd + p.driftAdj
  const w = volterraWeights(steps, dt, H)
  const scale = Math.sqrt(2 * H * dt)
  // Varianza exacta del esquema discreto, para que E[v_t] = ξ0 sin sesgo.
  const varWH = new Float64Array(steps + 1)
  for (let i = 1; i <= steps; i++) {
    let s = 0
    for (let k = 1; k <= i; k++) s += w[k] * w[k]
    varWH[i] = 2 * H * dt * s
  }
  const kappa = (j: typeof JUMP.calm) => Math.exp(j.mu + 0.5 * j.sd * j.sd) - 1

  const rand = mulberry32(p.seed)
  const gauss = gaussian(rand)
  const stride = steps + 1
  const paths = new Float32Array(n * stride)
  const vols = new Float32Array(n * stride)
  const stressCount = new Float64Array(stride)
  const terminal = new Float64Array(n)
  const gbmTerminal = new Float64Array(n)
  const z1 = new Float64Array(steps)
  const roughRets: number[] = []
  const gbmRets: number[] = []
  let sumSq = 0

  for (let path = 0; path < n; path++) {
    let stress = rand() < p.pStress0
    let lnS = Math.log(p.s0)
    let lnG = lnS
    const base = path * stride
    paths[base] = p.s0
    vols[base] = xi0
    if (stress) stressCount[0]++
    for (let i = 0; i < steps; i++) {
      // W^H en t_i usando choques previos (convolución causal).
      let wh = 0
      for (let j = 0; j < i; j++) wh += w[i - j] * z1[j]
      wh *= scale
      const regimeMult = stress ? STRESS_VOL_MULT * STRESS_VOL_MULT : 1
      const v = xi0 * regimeMult * Math.exp(p.eta * wh - 0.5 * p.eta * p.eta * varWH[i])
      const a = gauss()
      const b = gauss()
      z1[i] = a
      const dZ = (rho * a + rhoBar * b) * Math.sqrt(dt)
      const jp = stress ? JUMP.stress : JUMP.calm
      let jump = 0
      if (rand() < jp.lambda * dt) jump = jp.mu + jp.sd * gauss()
      const ret = (mu - 0.5 * v - jp.lambda * kappa(jp)) * dt + Math.sqrt(v) * dZ + jump
      const gRet = (mu - 0.5 * xi0) * dt + Math.sqrt(xi0) * dZ
      lnS += ret
      lnG += gRet
      sumSq += ret * ret
      if (path < 400) {
        roughRets.push(ret)
        gbmRets.push(gRet)
      }
      paths[base + i + 1] = Math.exp(lnS)
      vols[base + i + 1] = v
      // Transición del HMM.
      stress = stress ? rand() >= P_STRESS_TO_CALM : rand() < P_CALM_TO_STRESS
      if (stress) stressCount[i + 1]++
    }
    terminal[path] = Math.exp(lnS)
    gbmTerminal[path] = Math.exp(lnG)
  }

  const fan: FanPoint[] = []
  const col = new Float64Array(n)
  for (let i = 0; i <= steps; i++) {
    for (let k = 0; k < n; k++) col[k] = paths[k * stride + i]
    col.sort()
    fan.push({
      day: i,
      p01: quantile(col, 0.01),
      p05: quantile(col, 0.05),
      p25: quantile(col, 0.25),
      p50: quantile(col, 0.5),
      p75: quantile(col, 0.75),
      p95: quantile(col, 0.95),
      p99: quantile(col, 0.99),
    })
  }
  const stressShare = Float32Array.from(stressCount, (c) => c / n)
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  return {
    steps,
    dt,
    rho,
    paths,
    vols,
    stressShare,
    terminal,
    gbmTerminal,
    fan,
    kurtRough: excessKurtosis(roughRets),
    kurtGbm: excessKurtosis(gbmRets),
    realizedVol: Math.sqrt(sumSq / (n * steps * dt)),
    elapsedMs: t1 - t0,
  }
}

/** Extrae una trayectoria (para graficar). */
export function pathAt(r: McResult, idx: number): number[] {
  const stride = r.steps + 1
  return Array.from(r.paths.subarray(idx * stride, idx * stride + stride))
}

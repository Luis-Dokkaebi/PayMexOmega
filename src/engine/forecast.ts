/**
 * Pronóstico con variables exógenas (cabeza lineal estilo TimeXer: atención β sobre
 * tokens exógenos + componente endógeno AR(1)) envuelto en Adaptive Conformal
 * Inference (Gibbs & Candès, 2021):
 *
 *   ŷ_t = φ·y_{t−1} + κ·Σ β_i x_i(t)          (y = retorno log diario)
 *   s_t = |y_t − ŷ_t| / σ̂                     (σ̂ = σ_imp/√252: vol supuesta por el modelo)
 *   q_t = Quantile_{1−α_t}(s_{t−W..t−1})
 *   α_{t+1} = α_t + γ·(α − err_t),  err_t = 1{s_t > q_t}
 *
 * Histórico de 160 sesiones SIMULADO (semilla) con quiebre de régimen en t=110.
 */
import { clamp, gaussian, mulberry32, quantile } from './math'
import type { ExoVariable } from './exo'
import { softmax } from './exo'

export const ALPHA = 0.05
export const GAMMA = 0.02
const HISTORY = 160
const BREAK_AT = 110
const WINDOW = 60
const PHI = -0.05
const KAPPA = 0.004 // retorno diario por unidad de score exógeno

export interface ForecastPoint {
  t: number
  spot: number
  lo: number // banda ACI
  hi: number
  loStatic: number // banda conformal estática (split) para comparación
  hiStatic: number
  alphaT: number
  covered: boolean
  coveredStatic: boolean
  stress: boolean
}

export interface ForecastHorizon {
  h: number
  median: number
  lo: number
  hi: number
}

export interface ForecastResult {
  history: ForecastPoint[]
  horizon: ForecastHorizon[]
  coverageAci: number
  coverageStatic: number
  coverageAciPostBreak: number
  coverageStaticPostBreak: number
  finalAlpha: number
  finalQ: number
  breakAt: number
  exoHistory: number[][] // [t][i]
}

/** Trayectoria histórica sintética de cada señal exógena (con choque post-quiebre). */
function exoPaths(vars: ExoVariable[], gauss: () => number): number[][] {
  const out: number[][] = []
  let x = vars.map(() => 0)
  for (let t = 0; t < HISTORY; t++) {
    const target = vars.map((v) => (t >= BREAK_AT ? v.value : v.value * 0.3))
    x = x.map((xi, i) => clamp(0.85 * xi + 0.15 * target[i] + 0.06 * gauss(), -1, 1))
    out.push(x)
  }
  return out
}

export function forecast(vars: ExoVariable[], s0: number, sigmaImp: number, days: number, seed: number, volMult: number): ForecastResult {
  const gauss = gaussian(mulberry32(seed ^ 0x51ed))
  const betas = softmax(vars.map((v) => v.logit))
  const xs = exoPaths(vars, gauss)
  const exoScore = (t: number) => xs[t].reduce((a, x, i) => a + betas[i] * x, 0)
  const dailyVol = sigmaImp / Math.sqrt(252)

  // Proceso generador de datos (desconocido para el modelo): vol x2.2 tras el quiebre.
  const rets: number[] = []
  for (let t = 0; t < HISTORY; t++) {
    const stress = t >= BREAK_AT
    const vol = dailyVol * (stress ? 2.2 : 1)
    const prev = t > 0 ? rets[t - 1] : 0
    rets.push(PHI * prev + KAPPA * exoScore(t) * (stress ? 1.6 : 1) + vol * gauss())
  }
  // Ancla el último nivel en S0.
  const levels: number[] = []
  let lvl = s0
  for (let t = HISTORY - 1; t >= 0; t--) {
    levels[t] = lvl
    lvl = lvl / Math.exp(rets[t])
  }

  let alphaT = ALPHA
  const scores: number[] = []
  const history: ForecastPoint[] = []
  let calibStatic = NaN
  let hitsA = 0
  let hitsS = 0
  let hitsAPost = 0
  let hitsSPost = 0
  let nEval = 0
  let nPost = 0
  let q = 1.96
  for (let t = 1; t < HISTORY; t++) {
    const yhat = PHI * rets[t - 1] + KAPPA * exoScore(t)
    const sig = dailyVol
    const prevLevel = levels[t - 1]
    if (scores.length >= 20) {
      const win = scores.slice(-WINDOW).sort((a, b) => a - b)
      q = quantile(win, clamp(1 - alphaT, 0, 1))
      if (!Number.isFinite(q) || alphaT <= 0) q = win[win.length - 1] * 1.5
      if (Number.isNaN(calibStatic) && t >= 60) calibStatic = quantile(win, 1 - ALPHA)
    }
    const s = Math.abs(rets[t] - yhat) / sig
    const qs = Number.isNaN(calibStatic) ? q : calibStatic
    const covered = s <= q
    const coveredStatic = s <= qs
    if (t >= 60) {
      nEval++
      if (covered) hitsA++
      if (coveredStatic) hitsS++
      if (t >= BREAK_AT) {
        nPost++
        if (covered) hitsAPost++
        if (coveredStatic) hitsSPost++
      }
    }
    history.push({
      t: t - HISTORY + 1,
      spot: levels[t],
      lo: prevLevel * Math.exp(yhat - q * sig),
      hi: prevLevel * Math.exp(yhat + q * sig),
      loStatic: prevLevel * Math.exp(yhat - qs * sig),
      hiStatic: prevLevel * Math.exp(yhat + qs * sig),
      alphaT,
      covered,
      coveredStatic,
      stress: t >= BREAK_AT,
    })
    if (scores.length >= 20) alphaT = alphaT + GAMMA * (ALPHA - (covered ? 0 : 1))
    scores.push(s)
  }

  // Horizonte: deriva exógena actual + banda ACI escalada √h (vol prospectiva).
  const currentScore = vars.reduce((a, v, i) => a + betas[i] * v.value, 0)
  const sigH = dailyVol * volMult
  const horizon: ForecastHorizon[] = []
  for (let h = 0; h <= days; h += Math.max(1, Math.round(days / 30))) {
    const drift = KAPPA * currentScore * h
    horizon.push({ h, median: s0 * Math.exp(drift), lo: s0 * Math.exp(drift - q * sigH * Math.sqrt(h)), hi: s0 * Math.exp(drift + q * sigH * Math.sqrt(h)) })
  }
  return {
    history,
    horizon,
    coverageAci: hitsA / Math.max(nEval, 1),
    coverageStatic: hitsS / Math.max(nEval, 1),
    coverageAciPostBreak: hitsAPost / Math.max(nPost, 1),
    coverageStaticPostBreak: hitsSPost / Math.max(nPost, 1),
    finalAlpha: alphaT,
    finalQ: q,
    breakAt: BREAK_AT - HISTORY + 1,
    exoHistory: xs,
  }
}

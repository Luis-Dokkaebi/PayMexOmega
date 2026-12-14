/**
 * Deep Hedging (política Delta-Vega) entrenado por búsqueda de política
 * Cross-Entropy Method (CEM, método RL libre de gradiente) sobre las trayectorias
 * rough-Bergomi. Objetivo: minimizar E[L] + λ·CVaR_99%(L), con L neta de costos de
 * transacción y spread de liquidez dependiente de la volatilidad (λ=1 política principal).
 *
 *   h_t = clip(θ0 + θ1·a_t + θ2·u_t + θ3·(1 − τ_t/T), 0, 1)
 *   a_t = −sgn · ln(F_t/F_0) / (σ√T)    (movimiento adverso estandarizado: rasgo delta)
 *   u_t = √(v_t / v_0) − 1              (rasgo vega)
 *   costo_t = |Δh|·N·S_t·κ0·(1 + 2·max(u_t, 0))
 */
import { gaussian, mean, mulberry32, tailStats, clamp } from './math'
import type { McResult } from './montecarlo'
import type { DealParams, PricingParams, Quote } from './strategies'
import { effectiveRate } from './strategies'

export const REBALANCE_EVERY = 5
const LIQUIDITY_K = 2

export type Theta = [number, number, number, number]

export interface HedgeEval {
  cvar99: number
  expected: number
  costs: number
}

export interface FrontierPoint {
  label: string
  family: 'Forward estático' | 'Opción estática' | 'Deep Hedging (CEM)'
  expected: number
  cvar99: number
  costs: number
}

export interface HedgeResult {
  theta: Theta
  train: HedgeEval
  test: HedgeEval
  deltaCvar: number // |CVaR_test − CVaR_train| / max(|CVaR_test|, 1% nominal): error fuera de muestra
  history: number[] // mejor objetivo por iteración CEM
  frontier: FrontierPoint[]
  avgHedgeRatio: number
}

interface Ctx {
  mc: McResult
  deal: DealParams
  p: PricingParams
  fwdFactor: (i: number) => number
  sign: number
}

function makeCtx(mc: McResult, deal: DealParams, p: PricingParams): Ctx {
  const T = mc.steps
  return {
    mc,
    deal,
    p,
    sign: deal.exposure === 'export' ? 1 : -1,
    fwdFactor: (i) => Math.exp((p.rMxn - p.rUsd) * ((T - i) / 365)),
  }
}

/** Simula la política sobre trayectorias [from, to). Devuelve pérdidas netas por trayectoria. */
function runPolicy(ctx: Ctx, theta: Theta, from: number, to: number, ratioOut?: { sum: number; n: number }) {
  const { mc, deal, p, sign } = ctx
  const stride = mc.steps + 1
  const N = deal.notional
  const sqrtT = Math.sqrt(mc.steps / 365)
  const f0 = deal.s0 * ctx.fwdFactor(0)
  const budget = sign * N * deal.s0
  const losses = new Float64Array(to - from)
  let costSum = 0
  for (let k = from; k < to; k++) {
    const base = k * stride
    let h = 0
    let pnl = 0
    let cost = 0
    for (let i = 0; i < mc.steps; i += REBALANCE_EVERY) {
      const s = mc.paths[base + i]
      const fi = s * ctx.fwdFactor(i)
      const a = (-sign * Math.log(fi / f0)) / (p.sigmaImp * sqrtT)
      const u = Math.sqrt(mc.vols[base + i] / mc.vols[base]) - 1
      const target = clamp(theta[0] + theta[1] * a + theta[2] * u + theta[3] * (i / mc.steps), 0, 1)
      cost += Math.abs(target - h) * N * s * (p.spreadBps / 1e4) * (1 + LIQUIDITY_K * Math.max(u, 0))
      h = target
      if (ratioOut) {
        ratioOut.sum += h
        ratioOut.n++
      }
      const j = Math.min(i + REBALANCE_EVERY, mc.steps)
      const fj = mc.paths[base + j] * ctx.fwdFactor(j)
      pnl += -sign * h * N * (fj - fi)
    }
    const value = sign * N * mc.paths[base + mc.steps] + pnl - cost
    losses[k - from] = budget - value
    costSum += cost
  }
  return { losses, costs: costSum / (to - from) }
}

function evaluate(ctx: Ctx, theta: Theta, from: number, to: number): HedgeEval {
  const r = runPolicy(ctx, theta, from, to)
  const t = tailStats(r.losses)
  return { cvar99: t.cvar99, expected: t.mean, costs: r.costs }
}

/** CEM: muestrea θ ~ N(μ, σ), conserva élite, reajusta. Reproducible por semilla. */
function cem(ctx: Ctx, objective: (e: HedgeEval) => number, from: number, to: number, seed: number) {
  const gauss = gaussian(mulberry32(seed))
  let mu: Theta = [0.6, 0.3, 0.2, 0.1]
  let sd: Theta = [0.35, 0.4, 0.5, 0.35]
  const POP = 24
  const ELITE = 6
  const ITERS = 8
  const history: number[] = []
  let best: { theta: Theta; score: number } = { theta: mu, score: objective(evaluate(ctx, mu, from, to)) }
  for (let it = 0; it < ITERS; it++) {
    const pop = Array.from({ length: POP }, () => {
      const theta = mu.map((m, d) => m + sd[d] * gauss()) as Theta
      return { theta, score: objective(evaluate(ctx, theta, from, to)) }
    }).sort((x, y) => x.score - y.score)
    const elite = pop.slice(0, ELITE)
    if (elite[0].score < best.score) best = elite[0]
    mu = [0, 1, 2, 3].map((d) => mean(elite.map((e) => e.theta[d]))) as Theta
    sd = [0, 1, 2, 3].map((d) => {
      const m = mu[d]
      const v = mean(elite.map((e) => (e.theta[d] - m) ** 2))
      return Math.max(Math.sqrt(v), 0.03)
    }) as Theta
    history.push(best.score)
  }
  return { theta: best.theta, history }
}

function staticFrontier(ctx: Ctx, q: Quote, from: number, to: number): FrontierPoint[] {
  const { mc, deal, p, sign } = ctx
  const stride = mc.steps + 1
  const N = deal.notional
  const budget = sign * N * deal.s0
  const pts: FrontierPoint[] = []
  for (const family of ['Forward estático', 'Opción estática'] as const) {
    for (let h = 0; h <= 1.0001; h += 0.2) {
      const losses = new Float64Array(to - from)
      for (let k = from; k < to; k++) {
        const sT = mc.paths[k * stride + mc.steps]
        const hedged = effectiveRate(family === 'Forward estático' ? 'forward' : 'option', sT, deal, p, q)
        const rate = h * hedged + (1 - h) * sT
        losses[k - from] = budget - sign * N * rate
      }
      const t = tailStats(losses)
      pts.push({ label: `${Math.round(h * 100)}%`, family, expected: t.mean, cvar99: t.cvar99, costs: 0 })
    }
  }
  return pts
}

export function deepHedge(mc: McResult, deal: DealParams, p: PricingParams, q: Quote, seed: number): HedgeResult {
  const ctx = makeCtx(mc, deal, p)
  const n = mc.terminal.length
  const split = Math.floor(n / 2)
  const mainObjective = (e: HedgeEval) => e.expected + e.cvar99 // λ = 1, CVaR-dominante
  const frontier = staticFrontier(ctx, q, split, n)
  // Frontera media–CVaR: min E[L] + λ·CVaR99(L) para varios niveles de aversión λ.
  const runs = [0.02, 0.08, 0.25, 1].map((lambda) => {
    const r = cem(ctx, (e) => e.expected + lambda * e.cvar99, 0, split, seed ^ Math.round(lambda * 9973))
    const test = evaluate(ctx, r.theta, split, n)
    frontier.push({ label: `λ=${lambda}`, family: 'Deep Hedging (CEM)', expected: test.expected, cvar99: test.cvar99, costs: test.costs })
    return { ...r, train: evaluate(ctx, r.theta, 0, split), test }
  })
  // Selección de modelo (Optimizador): mejor objetivo λ=1 EN MUESTRA; el test queda ciego.
  const main = runs.reduce((a, b) => (mainObjective(b.train) < mainObjective(a.train) ? b : a))
  const ratio = { sum: 0, n: 0 }
  runPolicy(ctx, main.theta, split, n, ratio)
  return {
    theta: main.theta,
    train: main.train,
    test: main.test,
    // Denominador acotado por 1% del nominal: evita explosión relativa cuando CVaR ≈ 0 (cobertura completa).
    deltaCvar: Math.abs(main.test.cvar99 - main.train.cvar99) / Math.max(Math.abs(main.test.cvar99), 0.01 * deal.notional * deal.s0),
    history: main.history,
    frontier,
    avgHedgeRatio: ratio.sum / Math.max(ratio.n, 1),
  }
}

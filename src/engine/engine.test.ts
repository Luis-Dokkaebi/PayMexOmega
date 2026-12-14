import { describe, expect, test } from 'vitest'
import { coveredInterestForward, garmanKohlhagen, normCdf, tailStats } from './math'
import { simulate } from './montecarlo'
import { evaluateStrategies, quote } from './strategies'
import { deepHedge } from './hedging'
import { forecast } from './forecast'
import { DEFAULT_EXO, exoEffect } from './exo'
import { counterpartyBrier, optimizeRegime, parseInvoice, regimeBrier, INVOICE_TEXT } from './agents'
import { BASE_DEAL, BASE_PRICING, buildMcParams } from './scenario'

describe('math core', () => {
  test('normCdf matches reference values', () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 7)
    expect(normCdf(1.959964)).toBeCloseTo(0.975, 6)
    expect(normCdf(-2.326348)).toBeCloseTo(0.01, 6)
  })

  test('covered interest parity forward', () => {
    const f = coveredInterestForward(19, 0.0725, 0.036, 60)
    expect(f).toBeCloseTo((19 * (1 + 0.0725 / 6)) / (1 + 0.036 / 6), 10)
    expect(f).toBeGreaterThan(19)
  })

  test('Garman-Kohlhagen satisfies put-call parity', () => {
    const inp = { spot: 19, strike: 18.7, rDom: 0.0725, rFor: 0.036, sigma: 0.115, days: 60 }
    const g = garmanKohlhagen(inp)
    const t = 60 / 365
    const parity = 19 * Math.exp(-0.036 * t) - 18.7 * Math.exp(-0.0725 * t)
    expect(g.call - g.put).toBeCloseTo(parity, 8)
  })

  test('tailStats: CVaR99 >= VaR99 >= VaR95', () => {
    const xs = Array.from({ length: 1000 }, (_, i) => i)
    const t = tailStats(xs)
    expect(t.cvar99).toBeGreaterThanOrEqual(t.var99)
    expect(t.var99).toBeGreaterThanOrEqual(t.var95)
  })
})

describe('engine integration', () => {
  const exo = exoEffect(DEFAULT_EXO)
  const mc = simulate(buildMcParams(BASE_DEAL, BASE_PRICING, { hurst: 0.32, eta: 1.4, nPaths: 600, seed: 7, shock: false }, exo))

  test('Monte Carlo is reproducible by seed', () => {
    const again = simulate(buildMcParams(BASE_DEAL, BASE_PRICING, { hurst: 0.32, eta: 1.4, nPaths: 600, seed: 7, shock: false }, exo))
    expect(again.terminal[123]).toBe(mc.terminal[123])
  })

  test('rough paths have heavier tails than GBM', () => {
    expect(mc.kurtRough).toBeGreaterThan(mc.kurtGbm)
  })

  test('forward hedge has smaller CVaR than unhedged', () => {
    const { rows } = evaluateStrategies(mc.terminal, BASE_DEAL, BASE_PRICING)
    const none = rows.find((r) => r.id === 'none')!
    const fwd = rows.find((r) => r.id === 'forward')!
    expect(fwd.cvar99).toBeLessThan(none.cvar99)
  })

  test('zero-cost collar: cap premium equals protection premium', () => {
    const q = quote(BASE_DEAL, BASE_PRICING)
    expect(q.premiumCap).toBeCloseTo(q.premiumProtect, 5)
    expect(q.strikeCap).toBeGreaterThan(q.forward)
  })

  test('deep hedging beats no hedge on out-of-sample CVaR', () => {
    const q = quote(BASE_DEAL, BASE_PRICING)
    const h = deepHedge(mc, BASE_DEAL, BASE_PRICING, q, 7)
    const none = h.frontier.find((p) => p.family === 'Forward estático' && p.label === '0%')!
    expect(h.test.cvar99).toBeLessThan(none.cvar99)
  })

  test('ACI coverage stays near nominal after regime break', () => {
    const f = forecast(DEFAULT_EXO, 19, 0.115, 60, 7, 1)
    expect(f.coverageAci).toBeGreaterThan(0.88)
    expect(f.coverageAciPostBreak).toBeGreaterThanOrEqual(f.coverageStaticPostBreak)
  })
})

describe('agents', () => {
  test('invoice parser extracts all fields', () => {
    const p = parseInvoice(INVOICE_TEXT)
    expect(p.folio).toBe('EX-2026-89')
    expect(p.amountUsd).toBe(250000)
    expect(p.accuracy).toBe(1)
  })

  test('optimizer reduces Brier score', () => {
    const f = forecast(DEFAULT_EXO, 19, 0.115, 60, 3, 1)
    const labels = f.exoHistory.map((_, t) => t >= 110)
    const m0 = { bias: 0, weights: DEFAULT_EXO.map(() => 0.1) }
    const r = optimizeRegime(m0, f.exoHistory, labels, 50, 4)
    expect(regimeBrier(r.model, f.exoHistory, labels)).toBeLessThan(regimeBrier(m0, f.exoHistory, labels))
  })

  test('counterparty brier is bounded', () => {
    const c = counterpartyBrier(1, 0)
    expect(c.brier).toBeGreaterThan(0)
    expect(c.brier).toBeLessThan(0.25)
  })
})

/**
 * Valuación y comparación de las 5 estrategias sobre las trayectorias simuladas.
 * Distingue cobertura real (forward, opciones, collar, factoraje con contraparte
 * habilitada) de especulación direccional (sin cobertura = posición abierta).
 */
import { DAY_COUNT, bisect, clamp, coveredInterestForward, garmanKohlhagen, tailStats } from './math'

export type Exposure = 'export' | 'import'
export type StrategyId = 'none' | 'forward' | 'option' | 'collar' | 'factoring'

export interface DealParams {
  notional: number
  days: number
  s0: number
  exposure: Exposure
  marginTarget: number // margen bruto objetivo (fracción)
  cpDefaultProb: number // probabilidad de incumplimiento del comprador
  cpLgd: number // severidad
}

export interface PricingParams {
  rMxn: number
  rUsd: number
  sigmaImp: number
  rr25: number // puntos de vol
  spreadBps: number // spread bancario
  factoringSpread: number // sobretasa anual del factoraje
  strikeOffset: number // distancia del strike de protección vs forward (fracción)
  upsideWeight: number // preferencia por conservar upside (score de recomendación)
}

export interface Quote {
  forward: number
  forwardPoints: number // en pips (MXN × 10^4)
  strikeProtect: number
  strikeCap: number
  sigmaProtect: number
  sigmaCap: number
  premiumProtect: number // MXN por USD
  premiumCap: number // MXN por USD
  deltaProtect: number
  vegaProtect: number
}

export interface StrategyRow {
  id: StrategyId
  name: string
  kind: 'Cobertura' | 'Exposición abierta'
  cost: number // MXN, costo explícito / prima neta
  var95: number
  cvar99: number
  expectedLoss: number
  scenarioLow: number // P&L vs presupuesto con S_T = 16.50
  scenarioHigh: number // P&L vs presupuesto con S_T = 21.50
  netMargin: number // margen neto protegido en cola 1%
  lostUpside: number
  cpLoss: number
  score: number
}

export const SCENARIO_LOW = 16.5
export const SCENARIO_HIGH = 21.5

export const STRATEGY_NAMES: Record<StrategyId, string> = {
  none: 'Sin Cobertura',
  forward: 'Forward FX',
  option: 'Opción Put',
  collar: 'Collar Cambiario',
  factoring: 'Factoraje',
}

/** Sonrisa de volatilidad: σ(K) = σ_ATM + ½·RR·m, m = ln(K/F) / (0.674·σ√T) acotado. */
export function smileVol(strike: number, fwd: number, p: PricingParams, days: number): number {
  const t = days / 365
  const m = clamp(Math.log(strike / fwd) / (0.674 * p.sigmaImp * Math.sqrt(t)), -1.5, 1.5)
  return Math.max(0.02, p.sigmaImp + 0.5 * (p.rr25 / 100) * m)
}

export function quote(deal: DealParams, p: PricingParams): Quote {
  const fwd = coveredInterestForward(deal.s0, p.rMxn, p.rUsd, deal.days)
  const exporter = deal.exposure === 'export'
  const kProtect = fwd * (exporter ? 1 - p.strikeOffset : 1 + p.strikeOffset)
  const base = { spot: deal.s0, rDom: p.rMxn, rFor: p.rUsd, days: deal.days }
  const sigmaProtect = smileVol(kProtect, fwd, p, deal.days)
  const gkProtect = garmanKohlhagen({ ...base, strike: kProtect, sigma: sigmaProtect })
  const premiumProtect = exporter ? gkProtect.put : gkProtect.call
  // Collar costo cero: se resuelve el strike vendido tal que prima vendida = prima comprada.
  const capPrice = (k: number) => {
    const g = garmanKohlhagen({ ...base, strike: k, sigma: smileVol(k, fwd, p, deal.days) })
    return exporter ? g.call : g.put
  }
  const kCap = exporter
    ? bisect((k) => capPrice(k) - premiumProtect, fwd, fwd * 1.6)
    : bisect((k) => capPrice(k) - premiumProtect, fwd * 0.5, fwd)
  const sigmaCap = smileVol(kCap, fwd, p, deal.days)
  return {
    forward: fwd,
    forwardPoints: (fwd - deal.s0) * 1e4,
    strikeProtect: kProtect,
    strikeCap: kCap,
    sigmaProtect,
    sigmaCap,
    premiumProtect,
    premiumCap: capPrice(kCap),
    deltaProtect: exporter ? gkProtect.deltaPut : gkProtect.deltaCall,
    vegaProtect: gkProtect.vega,
  }
}

/** Tipo de cambio efectivo (MXN por USD) que obtiene cada estrategia dado S_T. */
export function effectiveRate(id: StrategyId, sT: number, deal: DealParams, p: PricingParams, q: Quote): number {
  const tau = deal.days / DAY_COUNT
  const sign = deal.exposure === 'export' ? 1 : -1 // costo resta al exportador, suma al importador
  const spread = (p.spreadBps / 1e4) * deal.s0
  const carry = 1 + p.rMxn * tau
  switch (id) {
    case 'none':
      return sT
    case 'forward':
      return q.forward - sign * spread
    case 'option': {
      const prem = (q.premiumProtect + spread) * carry
      return sign > 0 ? Math.max(sT, q.strikeProtect) - prem : Math.min(sT, q.strikeProtect) + prem
    }
    case 'collar': {
      const net = (q.premiumProtect - q.premiumCap + spread) * carry
      const lo = Math.min(q.strikeProtect, q.strikeCap)
      const hi = Math.max(q.strikeProtect, q.strikeCap)
      return clamp(sT, lo, hi) - sign * net
    }
    case 'factoring': {
      const f = p.rUsd + p.factoringSpread
      return sign > 0
        ? deal.s0 * (1 - f * tau) * carry
        : (deal.s0 * (1 + (p.rMxn + p.factoringSpread) * tau)) / (1 + p.rUsd * tau)
    }
  }
}

export function explicitCost(id: StrategyId, deal: DealParams, p: PricingParams, q: Quote): number {
  const n = deal.notional
  const spread = (p.spreadBps / 1e4) * deal.s0
  const tau = deal.days / DAY_COUNT
  switch (id) {
    case 'none':
      return 0
    case 'forward':
      return n * spread
    case 'option':
      return n * (q.premiumProtect + spread)
    case 'collar':
      return n * (q.premiumProtect - q.premiumCap + spread)
    case 'factoring':
      return n * deal.s0 * p.factoringSpread * tau
  }
}

const IDS: StrategyId[] = ['none', 'forward', 'option', 'collar', 'factoring']

export function evaluateStrategies(terminal: ArrayLike<number>, deal: DealParams, p: PricingParams): { rows: StrategyRow[]; quote: Quote; recommended: StrategyId } {
  const q = quote(deal, p)
  const sign = deal.exposure === 'export' ? 1 : -1
  const n = deal.notional
  const budget = sign * n * deal.s0
  const base = n * deal.s0
  const valueAt = (id: StrategyId, s: number) => sign * n * effectiveRate(id, s, deal, p, q)
  const rows = IDS.map((id): StrategyRow => {
    const losses = new Float64Array(terminal.length)
    let lost = 0
    for (let k = 0; k < terminal.length; k++) {
      const v = valueAt(id, terminal[k])
      losses[k] = budget - v
      lost += Math.max(valueAt('none', terminal[k]) - v, 0)
    }
    const t = tailStats(losses)
    const cpLoss = id === 'factoring' ? 0 : deal.cpDefaultProb * deal.cpLgd * base
    const lostUpside = lost / terminal.length
    const cost = explicitCost(id, deal, p, q)
    return {
      id,
      name: id === 'option' && deal.exposure === 'import' ? 'Opción Call' : STRATEGY_NAMES[id],
      kind: id === 'none' ? 'Exposición abierta' : 'Cobertura',
      cost,
      var95: t.var95,
      cvar99: t.cvar99,
      expectedLoss: t.mean,
      scenarioLow: valueAt(id, SCENARIO_LOW) - budget,
      scenarioHigh: valueAt(id, SCENARIO_HIGH) - budget,
      netMargin: deal.marginTarget - (t.cvar99 + cpLoss) / base,
      lostUpside,
      cpLoss,
      // CVaR ya es neto de prima/spread: no se suma el costo otra vez.
      score: t.cvar99 + cpLoss + p.upsideWeight * lostUpside,
    }
  })
  const recommended = rows.filter((r) => r.id !== 'none').reduce((a, b) => (b.score < a.score ? b : a)).id
  return { rows, quote: q, recommended }
}

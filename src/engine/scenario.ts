/**
 * Parámetros base del caso #EX-2026-89 (corredor México–China) y ensamblado
 * de parámetros del Monte Carlo. Etiquetas de origen:
 *   Verificado = contractual (factura) · Estimado = insumo de mercado editable · Simulado = salida del modelo.
 */
import type { ExoEffect } from './exo'
import type { McParams } from './montecarlo'
import type { DealParams, PricingParams } from './strategies'

export type Provenance = 'Verificado' | 'Estimado' | 'Simulado'

export interface ModelParams {
  hurst: number
  eta: number
  nPaths: number
  seed: number
  shock: boolean
}

export const BASE_DEAL: DealParams = {
  notional: 250_000,
  days: 60,
  s0: 19.0,
  exposure: 'export',
  marginTarget: 0.18,
  cpDefaultProb: 0.005,
  cpLgd: 0.6,
}

export const BASE_PRICING: PricingParams = {
  rMxn: 0.0725, // TIIE 28d (Estimado)
  rUsd: 0.036, // SOFR (Estimado)
  sigmaImp: 0.115, // vol implícita ATM 3M (Estimado)
  rr25: 1.4, // 25Δ risk reversal, puntos de vol (Estimado)
  spreadBps: 12,
  factoringSpread: 0.035,
  strikeOffset: 0.02,
  upsideWeight: 0.35,
}

export const BASE_MODEL: ModelParams = { hurst: 0.32, eta: 1.4, nPaths: 1000, seed: 2026, shock: false }

export const USD_CNY_SPOT = 7.12 // Estimado
export const HMM_REGIMES = { calm: 'Calma / Carry', stress: 'Estrés Geopolítico' } as const

/** Choque geopolítico / arancelario: H 0.32 → 0.11, σ_imp +4.5 pts, RR +1.6, HMM → estrés. */
export const SHOCK = { hurst: 0.11, sigmaAdd: 0.045, rrAdd: 1.6, pStressFloor: 0.85, tariff: 0.85, usmca: 0.7 }

export function buildMcParams(deal: DealParams, p: PricingParams, m: ModelParams, exo: ExoEffect): McParams {
  return {
    s0: deal.s0,
    days: deal.days,
    rMxn: p.rMxn,
    rUsd: p.rUsd,
    sigmaImp: p.sigmaImp,
    rr25: p.rr25,
    hurst: m.hurst,
    eta: m.eta,
    driftAdj: exo.driftAdj,
    volMult: exo.volMult,
    pStress0: m.shock ? Math.max(exo.pStress, SHOCK.pStressFloor) : exo.pStress,
    nPaths: m.nPaths,
    seed: m.seed,
  }
}

/** FX-08: PD efectiva del comprador condicionada al score exógeno (tensión arancelaria). */
export function effectivePd(basePd: number, exo: ExoEffect): number {
  return Math.min(0.5, basePd * Math.exp(2 * Math.max(exo.score, 0)))
}

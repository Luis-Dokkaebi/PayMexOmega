/**
 * Pipeline de riesgo en vivo: x_exo → Monte Carlo rugoso → estrategias (IRP + GK)
 * → deep hedging (diferido, no bloquea la UI) → pronóstico ACI → métricas MASS.
 */
import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_EXO, exoEffect } from '../engine/exo'
import type { ExoVariable } from '../engine/exo'
import { simulate } from '../engine/montecarlo'
import { evaluateStrategies } from '../engine/strategies'
import type { DealParams, PricingParams } from '../engine/strategies'
import { deepHedge } from '../engine/hedging'
import type { HedgeResult } from '../engine/hedging'
import { forecast } from '../engine/forecast'
import { INVOICE_TEXT, counterpartyBrier, parseInvoice, regimeBrier, splitHalfDeltaCvar } from '../engine/agents'
import type { RegimeModel } from '../engine/agents'
import { HMM_REGIMES, buildMcParams, effectivePd } from '../engine/scenario'
import type { ModelParams } from '../engine/scenario'

export interface RiskInputs {
  deal: DealParams
  pricing: PricingParams
  model: ModelParams
  exoVars: ExoVariable[]
  regime: RegimeModel
}

export const INITIAL_REGIME: RegimeModel = { bias: -1.2, weights: DEFAULT_EXO.map(() => 0.4) }

export function useRisk({ deal, pricing, model, exoVars, regime }: RiskInputs) {
  const exo = useMemo(() => exoEffect(exoVars), [exoVars])
  const mc = useMemo(() => simulate(buildMcParams(deal, pricing, model, exo)), [deal, pricing, model, exo])
  const dealEff = useMemo(() => ({ ...deal, cpDefaultProb: effectivePd(deal.cpDefaultProb, exo) }), [deal, exo])
  const ev = useMemo(() => evaluateStrategies(mc.terminal, dealEff, pricing), [mc, dealEff, pricing])
  const fc = useMemo(() => forecast(exoVars, deal.s0, pricing.sigmaImp, deal.days, model.seed, exo.volMult), [exoVars, deal.s0, pricing.sigmaImp, deal.days, model.seed, exo.volMult])

  const [hedge, setHedge] = useState<HedgeResult | null>(null)
  const [hedgePending, setHedgePending] = useState(true)
  useEffect(() => {
    setHedgePending(true)
    const id = window.setTimeout(() => {
      setHedge(deepHedge(mc, dealEff, pricing, ev.quote, model.seed))
      setHedgePending(false)
    }, 60)
    return () => window.clearTimeout(id)
  }, [mc, dealEff, pricing, ev.quote, model.seed])

  const agents = useMemo(() => {
    const sign = deal.exposure === 'export' ? 1 : -1
    const losses = Float64Array.from(mc.terminal, (s) => sign * deal.notional * (deal.s0 - s))
    const labels = fc.exoHistory.map((_, t) => t >= fc.exoHistory.length + fc.breakAt - 1)
    return {
      invoice: parseInvoice(INVOICE_TEXT),
      fx04: splitHalfDeltaCvar(losses),
      fx05: regimeBrier(regime, fc.exoHistory, labels),
      fx08: counterpartyBrier(model.seed, 2 * Math.max(exo.score, 0)),
      labels,
    }
  }, [mc, deal, fc, regime, model.seed, exo.score])

  const regimeLabel = mc.stressShare[0] > 0.5 ? HMM_REGIMES.stress : HMM_REGIMES.calm
  return { exo, mc, dealEff, ev, fc, hedge, hedgePending, agents, regimeLabel }
}

export type Risk = ReturnType<typeof useRisk>

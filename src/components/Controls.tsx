import type { ReactNode } from 'react'
import type { DealParams, Exposure, PricingParams } from '../engine/strategies'
import { coveredInterestForward } from '../engine/math'
import { USD_CNY_SPOT } from '../engine/scenario'
import type { ModelParams } from '../engine/scenario'
import type { Density } from '../ui/spec'
import { fmt2, fmt4, fmtPct, fmtUsd } from '../ui/format'
import { Button, Segmented, Slider, Tag } from './Primitives'

interface Props {
  deal: DealParams
  pricing: PricingParams
  model: ModelParams
  density: Density
  onDeal: (d: DealParams) => void
  onPricing: (p: PricingParams) => void
  onModel: (m: ModelParams) => void
  elapsedMs: number
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">{title}</h3>
      {children}
    </div>
  )
}

export function Controls({ deal, pricing, model, density, onDeal, onPricing, onModel, elapsedMs }: Props) {
  const gap = density === 'compact' ? 'gap-5' : 'gap-8'
  return (
    <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 ${gap}`}>
      <Group title="A · Operación comercial (endógena)">
        <Slider label="Monto nominal" value={deal.notional} min={50_000} max={2_000_000} step={10_000} onChange={(v) => onDeal({ ...deal, notional: v })} format={fmtUsd} p="Verificado" />
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Plazo T<Tag p="Verificado" /></span>
          <Segmented label="Plazo" value={deal.days} onChange={(v) => onDeal({ ...deal, days: v })} options={[30, 60, 90].map((d) => ({ value: d, label: `${d}d` }))} />
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Exposición<Tag p="Verificado" /></span>
          <Segmented<Exposure> label="Exposición" value={deal.exposure} onChange={(v) => onDeal({ ...deal, exposure: v })} options={[{ value: 'export', label: 'Cobra USD' }, { value: 'import', label: 'Paga USD' }]} />
        </div>
        <Slider label="S₀ pactado (MXN/USD)" value={deal.s0} min={17} max={21} step={0.01} onChange={(v) => onDeal({ ...deal, s0: v })} format={fmt4} p="Verificado" />
        <Slider label="Margen bruto objetivo" value={deal.marginTarget} min={0.05} max={0.35} step={0.005} onChange={(v) => onDeal({ ...deal, marginTarget: v })} format={(v) => fmtPct(v, 1)} p="Verificado" />
        <Slider label="PD base del comprador (FX-08)" value={deal.cpDefaultProb} min={0} max={0.05} step={0.001} onChange={(v) => onDeal({ ...deal, cpDefaultProb: v })} format={(v) => fmtPct(v, 1)} p="Estimado" />
      </Group>
      <Group title="Mercado FX (endógena)">
        <Slider label="TIIE 28d (r_MXN)" value={pricing.rMxn} min={0.03} max={0.12} step={0.0005} onChange={(v) => onPricing({ ...pricing, rMxn: v })} format={(v) => fmtPct(v)} p="Estimado" />
        <Slider label="SOFR (r_USD)" value={pricing.rUsd} min={0.01} max={0.07} step={0.0005} onChange={(v) => onPricing({ ...pricing, rUsd: v })} format={(v) => fmtPct(v)} p="Estimado" />
        <Slider label="σ implícita ATM 3M" value={pricing.sigmaImp} min={0.05} max={0.35} step={0.0025} onChange={(v) => onPricing({ ...pricing, sigmaImp: v })} format={(v) => fmtPct(v, 2)} p="Estimado" />
        <Slider label="25Δ Risk Reversal (vol pts)" value={pricing.rr25} min={-2} max={6} step={0.05} onChange={(v) => onPricing({ ...pricing, rr25: v })} format={fmt2} p="Estimado" />
        <div className="num grid grid-cols-4 gap-1 rounded border border-slate-200 p-2 text-[11px] dark:border-ink-800">
          <span className="font-sans text-slate-400">Fwd pts</span>
          {[30, 60, 90].map((d) => (
            <span key={d} className="text-right">
              <span className="font-sans text-slate-400">{d}d </span>
              {((coveredInterestForward(deal.s0, pricing.rMxn, pricing.rUsd, d) - deal.s0) * 1e4).toFixed(0)}
            </span>
          ))}
          <span className="col-span-4 font-sans text-slate-400">
            USD/CNY spot {fmt4(USD_CNY_SPOT)}
            <Tag p="Estimado" />
          </span>
        </div>
      </Group>
      <Group title="Estructuración">
        <Slider label="Strike protección vs forward" value={pricing.strikeOffset} min={0} max={0.06} step={0.0025} onChange={(v) => onPricing({ ...pricing, strikeOffset: v })} format={(v) => `${fmtPct(v, 2)} OTM`} p="Estimado" />
        <Slider label="Spread bancario" value={pricing.spreadBps} min={2} max={40} step={1} onChange={(v) => onPricing({ ...pricing, spreadBps: v })} format={(v) => `${v} pb`} p="Estimado" />
        <Slider label="Sobretasa factoraje" value={pricing.factoringSpread} min={0.01} max={0.08} step={0.0025} onChange={(v) => onPricing({ ...pricing, factoringSpread: v })} format={(v) => fmtPct(v, 2)} p="Estimado" />
        <Slider label="Peso de upside cedido (w)" value={pricing.upsideWeight} min={0} max={1} step={0.05} onChange={(v) => onPricing({ ...pricing, upsideWeight: v })} format={fmt2} p="Estimado" />
      </Group>
      <Group title="Modelo estocástico">
        <Slider label="Exponente de Hurst H" value={model.hurst} min={0.05} max={0.5} step={0.01} onChange={(v) => onModel({ ...model, hurst: v })} format={fmt2} p="Estimado" />
        <Slider label="Vol-of-vol η" value={model.eta} min={0.3} max={2.5} step={0.05} onChange={(v) => onModel({ ...model, eta: v })} format={fmt2} p="Estimado" />
        <Slider label="Trayectorias N" value={model.nPaths} min={500} max={4000} step={250} onChange={(v) => onModel({ ...model, nPaths: v })} format={(v) => v.toLocaleString('es-MX')} p="Simulado" />
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span className="num">semilla {model.seed} · {elapsedMs.toFixed(0)} ms</span>
          <Button onClick={() => onModel({ ...model, seed: (model.seed * 1103515245 + 12345) % 2147483647 })}>Nueva semilla</Button>
        </div>
      </Group>
    </div>
  )
}

import { Fragment } from 'react'
import type { DealParams, PricingParams, StrategyId, StrategyRow } from '../engine/strategies'
import { SCENARIO_HIGH, SCENARIO_LOW, effectiveRate } from '../engine/strategies'
import type { Quote } from '../engine/strategies'
import type { Risk } from '../ui/useRisk'
import type { Audience, Density } from '../ui/spec'
import { fmt2, fmt4, fmtMxn, fmtPct, fmtSignedMxn } from '../ui/format'
import { Stat, Tag } from './Primitives'

const plain = (a: Audience, quant: string, cfo: string) => (a === 'cfo' ? cfo : quant)

export function KpiStrip({ risk, audience, density }: { risk: Risk; audience: Audience; density: Density }) {
  const { ev, dealEff, regimeLabel, mc } = risk
  const none = ev.rows.find((r) => r.id === 'none')!
  const rec = ev.rows.find((r) => r.id === ev.recommended)!
  const gap = density === 'compact' ? 'gap-3 p-3' : 'gap-5 p-5'
  return (
    <div className={`grid grid-cols-2 rounded-md border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-6 dark:border-ink-800 dark:bg-ink-900 ${gap}`}>
      <Stat label="Exposición nominal" value={fmtMxn(dealEff.notional * dealEff.s0)} p="Verificado" hint={`USD ${fmt2(dealEff.notional / 1000)}k × ${fmt4(dealEff.s0)}`} />
      <Stat label={plain(audience, 'Forward IRP', 'Tipo de cambio asegurable')} value={fmt4(ev.quote.forward)} p="Estimado" hint={`${ev.quote.forwardPoints.toFixed(0)} pips · ${dealEff.days}d`} />
      <Stat label={plain(audience, 'VaR95 sin cobertura', 'Pérdida probable (1 en 20)')} value={fmtMxn(none.var95)} p="Simulado" hint={`N = ${mc.terminal.length} trayectorias`} />
      <Stat label={plain(audience, 'CVaR99 sin cobertura', 'Pérdida extrema promedio')} value={fmtMxn(none.cvar99)} p="Simulado" alert hint={`${fmtPct(none.cvar99 / (dealEff.notional * dealEff.s0))} del nominal`} />
      <Stat label={plain(audience, 'CVaR99 recomendado', 'Pérdida extrema con cobertura')} value={fmtMxn(rec.cvar99)} p="Simulado" hint={rec.name} />
      <Stat label={plain(audience, 'Régimen HMM', 'Entorno de mercado')} value={regimeLabel} p="Simulado" alert={regimeLabel.startsWith('Estrés')} hint={`P(estrés₀) ${fmtPct(mc.stressShare[0], 0)}`} />
    </div>
  )
}

interface TableProps {
  rows: StrategyRow[]
  recommended: StrategyId
  audience: Audience
  density: Density
}

export function StrategyTable({ rows, recommended, audience, density }: TableProps) {
  const cell = density === 'compact' ? 'px-2 py-1.5' : 'px-3 py-2.5'
  const head = [
    'Estrategia',
    plain(audience, 'Costo / Prima', 'Costo de cobertura'),
    plain(audience, 'VaR95', 'Pérdida 1 en 20'),
    plain(audience, 'CVaR99', 'Pérdida extrema'),
    `S_T = ${fmt2(SCENARIO_LOW)}`,
    `S_T = ${fmt2(SCENARIO_HIGH)}`,
    plain(audience, 'Margen neto protegido', 'Margen en escenario extremo'),
  ]
  return (
    <div className="overflow-x-auto">
      <table className="num w-full min-w-[720px] border-collapse text-[12px]">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[11px] font-medium text-slate-500 dark:border-ink-800 dark:text-slate-400">
            {head.map((h, i) => (
              <th key={h} className={`${cell} font-sans font-medium ${i > 0 ? 'text-right' : ''}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isRec = r.id === recommended
            return (
              <tr key={r.id} className={`border-b border-slate-100 last:border-0 dark:border-ink-800/70 ${isRec ? 'bg-blue-50/60 dark:bg-blue-950/20' : ''}`}>
                <td className={`${cell} font-sans`}>
                  <div className="flex items-center gap-2">
                    {isRec && <span className="h-3 w-[2px] bg-accent" aria-hidden />}
                    <span className="font-medium text-slate-900 dark:text-slate-100">{r.name}</span>
                    {isRec && <span className="text-[10px] uppercase tracking-wider text-accent">Recomendada</span>}
                  </div>
                  <div className="text-[10px] text-slate-400">{r.kind === 'Cobertura' ? 'Cobertura real · contraparte habilitada' : 'Especulación direccional (posición abierta)'}</div>
                </td>
                <td className={`${cell} text-right`}>{fmtMxn(r.cost)}<Tag p={r.id === 'none' ? 'Simulado' : 'Estimado'} /></td>
                <td className={`${cell} text-right`}>{fmtMxn(r.var95)}</td>
                <td className={`${cell} text-right ${r.id === 'none' ? 'text-risk' : ''}`}>{fmtMxn(r.cvar99)}</td>
                <td className={`${cell} text-right ${r.scenarioLow < -200_000 ? 'text-risk' : ''}`}>{fmtSignedMxn(r.scenarioLow)}</td>
                <td className={`${cell} text-right ${r.scenarioHigh < -200_000 ? 'text-risk' : ''}`}>{fmtSignedMxn(r.scenarioHigh)}</td>
                <td className={`${cell} text-right ${r.netMargin < 0.05 ? 'text-risk' : ''}`}>{fmtPct(r.netMargin)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        Todas las métricas en MXN sobre la base presupuesto ({audience === 'cfo' ? 'tipo de cambio pactado' : 'S₀ pactado'}). VaR/CVaR <Tag p="Simulado" /> sobre trayectorias rough-Bergomi; primas por Garman-Kohlhagen con sonrisa 25Δ <Tag p="Estimado" />. Escenarios 16.50 / 21.50 deterministas. Recomendación = argmin[CVaR99 + pérdida esperada de contraparte + w·upside cedido].
      </p>
    </div>
  )
}

const GRID = [16.5, 17.25, 18, 18.75, 19.5, 20.25, 21, 21.5]
const IDS: StrategyId[] = ['none', 'forward', 'option', 'collar', 'factoring']

export function StressMatrix({ deal, pricing, quote, names, density }: { deal: DealParams; pricing: PricingParams; quote: Quote; names: Record<StrategyId, string>; density: Density }) {
  const sign = deal.exposure === 'export' ? 1 : -1
  const base = deal.notional * deal.s0
  const cell = density === 'compact' ? 'px-1.5 py-1' : 'px-2 py-2'
  return (
    <div className="overflow-x-auto">
      <table className="num w-full min-w-[640px] border-collapse text-[11px]">
        <thead>
          <tr className="text-slate-500 dark:text-slate-400">
            <th className={`${cell} text-left font-sans font-medium`}>P&amp;L vs presupuesto · S_T →</th>
            {GRID.map((s) => (
              <th key={s} className={`${cell} text-right font-medium`}>{fmt2(s)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {IDS.map((id) => (
            <tr key={id} className="border-t border-slate-100 dark:border-ink-800/70">
              <td className={`${cell} font-sans font-medium text-slate-800 dark:text-slate-200`}>{names[id]}</td>
              {GRID.map((s) => {
                const pnl = sign * deal.notional * effectiveRate(id, s, deal, pricing, quote) - sign * base
                const rel = pnl / base
                const alert = rel < -0.04
                const shade = Math.min(Math.abs(rel) / 0.12, 1)
                return (
                  <Fragment key={s}>
                    <td
                      title={`${names[id]} @ ${fmt2(s)}: ${fmtSignedMxn(pnl)} (${fmtPct(rel)})`}
                      className={`${cell} text-right ${alert ? 'text-risk' : 'text-slate-700 dark:text-slate-300'}`}
                      style={{ background: alert ? `rgba(220,38,38,${0.06 + 0.16 * shade})` : rel > 0 ? `rgba(37,99,235,${0.04 + 0.1 * shade})` : undefined }}
                    >
                      {(pnl / 1000).toFixed(0)}k
                    </td>
                  </Fragment>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
        Miles de MXN. Rojo: pérdida mayor a 4% del nominal (alerta de cola). Cálculo determinista con forward IRP, strikes {fmt4(quote.strikeProtect)} / {fmt4(quote.strikeCap)} y primas GK vigentes <Tag p="Estimado" />.
      </p>
    </div>
  )
}

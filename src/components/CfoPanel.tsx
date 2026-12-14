import type { StrategyRow, StrategyId } from '../engine/strategies'
import type { Density } from '../ui/spec'
import { fmtMxn, fmtPct } from '../ui/format'
import { COLORS, useWidth } from '../charts/core'
import { Tag } from './Primitives'

interface Props {
  rows: StrategyRow[]
  recommended: StrategyId
  budget: number
  density: Density
}

/** Vista sin jerga: costo de cobertura vs pérdida extrema evitada y flujo neto en escenario adverso. */
export function CfoPanel({ rows, recommended, budget, density }: Props) {
  const [ref, width] = useWidth()
  const none = rows.find((r) => r.id === 'none')!
  const hedges = rows.filter((r) => r.id !== 'none')
  const data = hedges.map((r) => ({ r, cost: Math.max(r.cost, 0) + r.cpLoss, avoided: none.cvar99 + none.cpLoss - (r.cvar99 + r.cpLoss) }))
  const max = Math.max(...data.flatMap((d) => [d.cost, d.avoided]), 1)
  const rowH = density === 'compact' ? 34 : 44
  const labelW = 150
  const barW = Math.max(120, width - labelW - 110)
  const rec = data.find((d) => d.r.id === recommended)!
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <div className="text-[11px] text-slate-500">Recomendación</div>
          <div className="mt-1 text-xl font-semibold">{rec.r.name}</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Costo total de proteger<Tag p="Estimado" /></div>
          <div className="num mt-1 text-xl font-semibold">{fmtMxn(rec.cost)}</div>
          <div className="num text-[11px] text-slate-500">{fmtPct(rec.cost / budget)} del cobro</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Pérdida extrema que evita<Tag p="Simulado" /></div>
          <div className="num mt-1 text-xl font-semibold text-emerald-700 dark:text-emerald-400">{fmtMxn(rec.avoided)}</div>
          <div className="num text-[11px] text-slate-500">por cada $1 de costo: {(rec.avoided / Math.max(rec.cost, 1)).toFixed(1)}×</div>
        </div>
      </div>
      <div ref={ref}>
        <svg width={width} height={data.length * rowH + 24} role="img" aria-label="Costo de cobertura vs pérdida evitada">
          <text x={labelW} y={12} className="fill-slate-500 text-[10px]">costo (gris) · pérdida extrema evitada (azul)</text>
          {data.map((d, i) => {
            const y = 22 + i * rowH
            const h = (rowH - 12) / 2
            return (
              <g key={d.r.id}>
                <text x={0} y={y + h + 3} className={`text-[12px] ${d.r.id === recommended ? 'fill-accent font-semibold' : 'fill-slate-700 dark:fill-slate-300'}`}>{d.r.name}</text>
                <rect x={labelW} y={y} width={(Math.max(d.cost, 0) / max) * barW} height={h} fill={COLORS.muted} />
                <text x={labelW + (Math.max(d.cost, 0) / max) * barW + 6} y={y + h - 2} className="num fill-slate-500 text-[10.5px]">{fmtMxn(d.cost)}</text>
                <rect x={labelW} y={y + h + 2} width={(Math.max(d.avoided, 0) / max) * barW} height={h} fill={COLORS.accent} />
                <text x={labelW + (Math.max(d.avoided, 0) / max) * barW + 6} y={y + 2 * h} className="num fill-slate-700 text-[10.5px] dark:fill-slate-300">{fmtMxn(d.avoided)}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <table className="num w-full text-[12px]">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[11px] text-slate-500 dark:border-ink-800">
            <th className="py-1.5 font-sans font-medium">Flujo neto al cobro</th>
            <th className="py-1.5 text-right font-sans font-medium">Si el peso se fortalece (16.50)</th>
            <th className="py-1.5 text-right font-sans font-medium">Si el peso se debilita (21.50)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-slate-100 last:border-0 dark:border-ink-800/70">
              <td className="py-1.5 font-sans">{r.id === 'none' ? 'Sin proteger' : r.name}</td>
              <td className={`py-1.5 text-right ${budget + r.scenarioLow < budget * 0.95 ? 'text-risk' : ''}`}>{fmtMxn(budget + r.scenarioLow)}</td>
              <td className="py-1.5 text-right">{fmtMxn(budget + r.scenarioHigh)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

import { useState } from 'react'
import type { FrontierPoint } from '../engine/hedging'
import { fmtK, fmtMxn } from '../ui/format'
import { Axes, COLORS, TipRow, Tooltip, extent, linear, niceTicks, useWidth } from './core'
import type { TooltipState } from './core'

const M = { t: 22, r: 16, b: 34, l: 58 }
const FAMILY_STYLE: Record<FrontierPoint['family'], { color: string; dash?: string }> = {
  'Forward estático': { color: COLORS.slate },
  'Opción estática': { color: COLORS.muted, dash: '4 3' },
  'Deep Hedging (CEM)': { color: COLORS.accent },
}

export function FrontierChart({ points, height = 250 }: { points: FrontierPoint[]; height?: number }) {
  const [ref, width] = useWidth()
  const [tip, setTip] = useState<TooltipState | null>(null)
  const xDom = extent(points.map((p) => p.expected), 0.08)
  const yDom = extent(points.map((p) => p.cvar99), 0.08)
  const x = linear(xDom, [M.l, width - M.r])
  const y = linear(yDom, [height - M.b, M.t])
  const families = Object.keys(FAMILY_STYLE) as FrontierPoint['family'][]
  return (
    <div ref={ref} className="relative w-full">
      <svg width={width} height={height} role="img" aria-label="Frontera eficiente media-CVaR">
        <Axes x={x} y={y} xTicks={niceTicks(xDom[0], xDom[1], 5)} yTicks={niceTicks(yDom[0], yDom[1], 5)} xFmt={fmtK} yFmt={fmtK} m={M} width={width} height={height} xLabel="E[pérdida neta] MXN  (fuera de muestra)" yLabel="CVaR99 MXN" />
        {families.map((fam) => {
          const pts = points.filter((p) => p.family === fam).sort((a, b) => a.expected - b.expected)
          const st = FAMILY_STYLE[fam]
          return (
            <g key={fam}>
              {fam !== 'Deep Hedging (CEM)' && <path d={`M${pts.map((p) => `${x(p.expected)},${y(p.cvar99)}`).join('L')}`} fill="none" stroke={st.color} strokeDasharray={st.dash} strokeWidth={1.2} />}
              {pts.map((p) => (
                <g key={p.label}>
                  {fam === 'Deep Hedging (CEM)' ? (
                    <rect x={x(p.expected) - 4} y={y(p.cvar99) - 4} width={8} height={8} fill={st.color} transform={`rotate(45 ${x(p.expected)} ${y(p.cvar99)})`} />
                  ) : (
                    <circle cx={x(p.expected)} cy={y(p.cvar99)} r={3} fill="white" stroke={st.color} strokeWidth={1.4} className="dark:fill-ink-900" />
                  )}
                  <circle
                    cx={x(p.expected)}
                    cy={y(p.cvar99)}
                    r={9}
                    fill="transparent"
                    onMouseEnter={() =>
                      setTip({ x: x(p.expected), y: y(p.cvar99), content: (
                        <>
                          <div className="mb-1 font-sans text-[10px] uppercase tracking-wider text-slate-400">{fam} · {p.label}</div>
                          <TipRow k="E[pérdida]" v={fmtMxn(p.expected)} />
                          <TipRow k="CVaR99" v={fmtMxn(p.cvar99)} />
                          {p.costs > 0 && <TipRow k="Costos transacción" v={fmtMxn(p.costs)} />}
                        </>
                      ) })
                    }
                    onMouseLeave={() => setTip(null)}
                  />
                </g>
              ))}
            </g>
          )
        })}
      </svg>
      <div className="mt-1 flex flex-wrap gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        {families.map((f) => (
          <span key={f} className="flex items-center gap-1.5">
            <span className="inline-block h-[2px] w-4" style={{ background: FAMILY_STYLE[f].color }} />
            {f}
          </span>
        ))}
      </div>
      <Tooltip tip={tip} width={width} />
    </div>
  )
}

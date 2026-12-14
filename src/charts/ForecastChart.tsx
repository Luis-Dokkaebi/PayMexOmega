import { useState } from 'react'
import type { ForecastResult } from '../engine/forecast'
import { ALPHA } from '../engine/forecast'
import { fmt2, fmt4, fmtPct } from '../ui/format'
import { Axes, COLORS, TipRow, Tooltip, extent, linear, niceTicks, useWidth } from './core'
import type { TooltipState } from './core'

const M = { t: 22, r: 16, b: 34, l: 48 }
const SHOW_LAST = 100

export function ForecastChart({ f, height = 260 }: { f: ForecastResult; height?: number }) {
  const [ref, width] = useWidth()
  const [tip, setTip] = useState<TooltipState | null>(null)
  const hist = f.history.slice(-SHOW_LAST)
  const t0 = hist[0].t
  const tEnd = f.horizon[f.horizon.length - 1].h
  const yDom = extent([...hist.flatMap((p) => [p.lo, p.hi, p.spot]), ...f.horizon.flatMap((h) => [h.lo, h.hi])], 0.03)
  const x = linear([t0, tEnd], [M.l, width - M.r])
  const y = linear(yDom, [height - M.b, M.t])
  const area = (pts: { t: number; lo: number; hi: number }[]) => `M${pts.map((p) => `${x(p.t)},${y(p.hi)}`).join('L')}L${[...pts].reverse().map((p) => `${x(p.t)},${y(p.lo)}`).join('L')}Z`
  const line = (pts: { t: number; v: number }[]) => `M${pts.map((p) => `${x(p.t)},${y(p.v)}`).join('L')}`
  const horizonPts = f.horizon.map((h) => ({ t: h.h, lo: h.lo, hi: h.hi }))

  const ax = linear([t0, 0], [M.l, width - M.r])
  const ay = linear([0, 0.12], [60 - 14, 8])
  return (
    <div ref={ref} className="relative w-full">
      <svg width={width} height={height} role="img" aria-label="Pronóstico TimeXer con bandas ACI">
        <Axes x={x} y={y} xTicks={niceTicks(t0, tEnd, 7)} yTicks={niceTicks(yDom[0], yDom[1], 5)} xFmt={(v) => (v === 0 ? 'hoy' : `${v}`)} yFmt={fmt2} m={M} width={width} height={height} xLabel="sesiones" yLabel="USD/MXN" />
        <path d={area(hist)} fill={COLORS.accentMid} />
        <path d={line(hist.map((p) => ({ t: p.t, v: p.hiStatic })))} fill="none" stroke={COLORS.slate} strokeDasharray="3 3" strokeWidth={1} />
        <path d={line(hist.map((p) => ({ t: p.t, v: p.loStatic })))} fill="none" stroke={COLORS.slate} strokeDasharray="3 3" strokeWidth={1} />
        <path d={line(hist.map((p) => ({ t: p.t, v: p.spot })))} fill="none" stroke="currentColor" className="text-slate-800 dark:text-slate-200" strokeWidth={1.2} />
        {hist.filter((p) => !p.covered).map((p) => (
          <circle key={p.t} cx={x(p.t)} cy={y(p.spot)} r={2.6} fill={COLORS.risk} />
        ))}
        <path d={area(horizonPts)} fill={COLORS.accentSoft} stroke={COLORS.accent} strokeOpacity={0.35} />
        <path d={line(f.horizon.map((h) => ({ t: h.h, v: h.median })))} fill="none" stroke={COLORS.accent} strokeWidth={1.5} strokeDasharray="5 3" />
        {f.breakAt >= t0 && (
          <g>
            <line x1={x(f.breakAt)} x2={x(f.breakAt)} y1={M.t} y2={height - M.b} stroke={COLORS.risk} strokeOpacity={0.6} />
            <text x={x(f.breakAt) + 4} y={M.t + 8} className="fill-risk text-[10px]">
              quiebre de régimen
            </text>
          </g>
        )}
        <line x1={x(0)} x2={x(0)} y1={M.t} y2={height - M.b} stroke={COLORS.slate} strokeOpacity={0.5} />
        <rect
          x={M.l}
          y={M.t}
          width={width - M.l - M.r}
          height={height - M.t - M.b}
          fill="transparent"
          onMouseLeave={() => setTip(null)}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            const t = Math.round(x.invert(e.clientX - r.left + M.l))
            if (t <= 0) {
              const p = hist.find((q) => q.t === t)
              if (!p) return
              setTip({ x: x(t), y: y(p.hi), content: (
                <>
                  <div className="mb-1 font-sans text-[10px] uppercase tracking-wider text-slate-400">Sesión {t} · Simulado</div>
                  <TipRow k="Spot" v={fmt4(p.spot)} />
                  <TipRow k="Banda ACI" v={`${fmt4(p.lo)} – ${fmt4(p.hi)}`} color={COLORS.accent} />
                  <TipRow k="Conformal estático" v={`${fmt4(p.loStatic)} – ${fmt4(p.hiStatic)}`} color={COLORS.slate} />
                  <TipRow k="α_t" v={p.alphaT.toFixed(4)} />
                  <TipRow k="Cubierto" v={p.covered ? 'sí' : 'no'} />
                </>
              ) })
            } else {
              const h = f.horizon.reduce((a, b) => (Math.abs(b.h - t) < Math.abs(a.h - t) ? b : a))
              setTip({ x: x(h.h), y: y(h.hi), content: (
                <>
                  <div className="mb-1 font-sans text-[10px] uppercase tracking-wider text-slate-400">Horizonte +{h.h}d · Simulado</div>
                  <TipRow k="Mediana" v={fmt4(h.median)} color={COLORS.accent} />
                  <TipRow k="Banda 95% ACI" v={`${fmt4(h.lo)} – ${fmt4(h.hi)}`} />
                </>
              ) })
            }
          }}
        />
      </svg>
      <svg width={width} height={60} role="img" aria-label="Traza de alfa adaptativo">
        <text x={M.l} y={8} className="fill-slate-500 text-[10px]">α_t adaptativo (objetivo α = {fmtPct(ALPHA, 0)})</text>
        <line x1={M.l} x2={width - M.r} y1={ay(ALPHA)} y2={ay(ALPHA)} stroke={COLORS.muted} strokeDasharray="3 3" />
        <path d={`M${hist.map((p) => `${ax(p.t)},${ay(Math.max(0, Math.min(0.12, p.alphaT)))}`).join('L')}`} fill="none" stroke={COLORS.accent} strokeWidth={1.2} />
        <line x1={M.l} x2={width - M.r} y1={60 - 14} y2={60 - 14} className="stroke-slate-300 dark:stroke-ink-800" />
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  )
}

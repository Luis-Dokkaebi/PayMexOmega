import { useMemo, useState } from 'react'
import type { McResult } from '../engine/montecarlo'
import { pathAt } from '../engine/montecarlo'
import { quantile } from '../engine/math'
import { SCENARIO_HIGH, SCENARIO_LOW } from '../engine/strategies'
import type { ChartMode } from '../ui/spec'
import { fmt2, fmt4, fmtPct } from '../ui/format'
import { Axes, COLORS, TipRow, Tooltip, extent, linear, niceTicks, useWidth } from './core'
import type { TooltipState } from './core'

interface Props {
  mc: McResult
  mode: ChartMode
  exporter: boolean
  height?: number
}

const M = { t: 22, r: 16, b: 34, l: 48 }

export function McChart({ mc, mode, exporter, height = 280 }: Props) {
  const [ref, width] = useWidth()
  return (
    <div ref={ref} className="relative w-full">
      {mode === 'histogram' ? <Histogram mc={mc} width={width} height={height} exporter={exporter} /> : <Fan mc={mc} width={width} height={height} showPaths={mode === 'paths'} />}
    </div>
  )
}

function Fan({ mc, width, height, showPaths }: { mc: McResult; width: number; height: number; showPaths: boolean }) {
  const [tip, setTip] = useState<TooltipState | null>(null)
  const [hoverDay, setHoverDay] = useState<number | null>(null)
  const fan = mc.fan
  const yDom = extent([fan.map((f) => f.p01), fan.map((f) => f.p99), [SCENARIO_LOW, SCENARIO_HIGH]].flat(), 0.03)
  const x = linear([0, mc.steps], [M.l, width - M.r])
  const y = linear(yDom, [height - M.b, M.t])
  const band = (lo: keyof (typeof fan)[0], hi: keyof (typeof fan)[0]) =>
    `M${fan.map((f) => `${x(f.day)},${y(f[hi])}`).join('L')}L${[...fan].reverse().map((f) => `${x(f.day)},${y(f[lo])}`).join('L')}Z`
  const median = `M${fan.map((f) => `${x(f.day)},${y(f.p50)}`).join('L')}`
  const samples = useMemo(() => {
    if (!showPaths) return []
    const n = mc.terminal.length
    const sorted = Array.from(mc.terminal.keys()).sort((a, b) => mc.terminal[a] - mc.terminal[b])
    const tail = new Set([...sorted.slice(0, Math.ceil(n * 0.01)), ...sorted.slice(-Math.ceil(n * 0.01))])
    const idx = Array.from({ length: 48 }, (_, k) => Math.floor((k * n) / 48))
    return [...idx, ...tail].map((i) => ({ tail: tail.has(i), d: pathAt(mc, i) }))
  }, [mc, showPaths])
  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left + M.l
    const day = Math.max(0, Math.min(mc.steps, Math.round(x.invert(px))))
    const f = fan[day]
    setHoverDay(day)
    setTip({
      x: x(day),
      y: y(f.p95),
      content: (
        <>
          <div className="mb-1 font-sans text-[10px] uppercase tracking-wider text-slate-400">Día {day} · Simulado</div>
          <TipRow k="P99" v={fmt4(f.p99)} />
          <TipRow k="P95" v={fmt4(f.p95)} />
          <TipRow k="Mediana" v={fmt4(f.p50)} color={COLORS.accent} />
          <TipRow k="P05" v={fmt4(f.p05)} />
          <TipRow k="P01" v={fmt4(f.p01)} />
          <TipRow k="Prob. estrés HMM" v={fmtPct(mc.stressShare[day], 1)} />
        </>
      ),
    })
  }
  return (
    <>
      <svg width={width} height={height} role="img" aria-label="Abanico Monte Carlo USD/MXN">
        <Axes x={x} y={y} xTicks={niceTicks(0, mc.steps, 6)} yTicks={niceTicks(yDom[0], yDom[1], 5)} xFmt={(v) => `${v}d`} yFmt={fmt2} m={M} width={width} height={height} xLabel="días" yLabel="USD/MXN" />
        {[SCENARIO_LOW, SCENARIO_HIGH].map((s) => (
          <g key={s}>
            <line x1={M.l} x2={width - M.r} y1={y(s)} y2={y(s)} stroke={COLORS.muted} strokeDasharray="3 4" />
            <text x={width - M.r - 2} y={y(s) - 4} textAnchor="end" className="num fill-slate-500 text-[10px]">
              {fmt2(s)}
            </text>
          </g>
        ))}
        {!showPaths && (
          <>
            <path d={band('p01', 'p99')} fill={COLORS.accentSoft} />
            <path d={band('p05', 'p95')} fill={COLORS.accentSoft} />
            <path d={band('p25', 'p75')} fill={COLORS.accentMid} />
          </>
        )}
        {samples.map((s, k) => (
          <path key={k} d={`M${s.d.map((v, i) => `${x(i)},${y(v)}`).join('L')}`} fill="none" stroke={s.tail ? COLORS.risk : COLORS.muted} strokeOpacity={s.tail ? 0.85 : 0.35} strokeWidth={s.tail ? 1.1 : 0.8} />
        ))}
        <path d={median} fill="none" stroke={COLORS.accent} strokeWidth={1.6} />
        {mc.stressShare.length > 1 &&
          Array.from(mc.stressShare).map((p, i) => (
            <rect key={i} x={x(i)} y={height - M.b + 22} width={Math.max(1, x(1) - x(0))} height={3} fill={COLORS.risk} opacity={p * 0.9} />
          ))}
        {hoverDay !== null && <line x1={x(hoverDay)} x2={x(hoverDay)} y1={M.t} y2={height - M.b} stroke={COLORS.slate} strokeOpacity={0.4} />}
        <rect x={M.l} y={M.t} width={width - M.l - M.r} height={height - M.t - M.b} fill="transparent" onMouseMove={onMove} onMouseLeave={() => { setTip(null); setHoverDay(null) }} />
      </svg>
      <Tooltip tip={tip} width={width} />
    </>
  )
}

function Histogram({ mc, width, height, exporter }: { mc: McResult; width: number; height: number; exporter: boolean }) {
  const [tip, setTip] = useState<TooltipState | null>(null)
  const BINS = 48
  const data = useMemo(() => {
    const all = [...mc.terminal, ...mc.gbmTerminal]
    const lo = quantile(Float64Array.from(all).sort(), 0.001)
    const hi = quantile(Float64Array.from(all).sort(), 0.999)
    const w = (hi - lo) / BINS
    const count = (arr: Float64Array) => {
      const c = new Array<number>(BINS).fill(0)
      arr.forEach((v) => {
        const b = Math.floor((v - lo) / w)
        if (b >= 0 && b < BINS) c[b]++
      })
      return c.map((n) => n / arr.length)
    }
    const sorted = Float64Array.from(mc.terminal).sort()
    const varLevel = exporter ? quantile(sorted, 0.05) : quantile(sorted, 0.95)
    const cvarLevel = exporter ? quantile(sorted, 0.01) : quantile(sorted, 0.99)
    return { lo, hi, w, rough: count(mc.terminal), gbm: count(mc.gbmTerminal), varLevel, cvarLevel }
  }, [mc, exporter])
  const x = linear([data.lo, data.hi], [M.l, width - M.r])
  const yMax = Math.max(...data.rough, ...data.gbm) * 1.08
  const y = linear([0, yMax], [height - M.b, M.t])
  const gbmPath = `M${data.gbm.map((v, i) => `${x(data.lo + i * data.w)},${y(v)}L${x(data.lo + (i + 1) * data.w)},${y(v)}`).join('L')}`
  const inTail = (v: number) => (exporter ? v <= data.cvarLevel : v >= data.cvarLevel)
  return (
    <>
      <svg width={width} height={height} role="img" aria-label="Distribución terminal de S_T">
        <Axes x={x} y={y} xTicks={niceTicks(data.lo, data.hi, 6)} yTicks={niceTicks(0, yMax, 4)} xFmt={fmt2} yFmt={(v) => fmtPct(v, 0)} m={M} width={width} height={height} xLabel="S_T  USD/MXN" yLabel="frecuencia" />
        {data.rough.map((v, i) => {
          const mid = data.lo + (i + 0.5) * data.w
          return (
            <rect
              key={i}
              x={x(data.lo + i * data.w) + 0.5}
              y={y(v)}
              width={Math.max(1, x(data.lo + data.w) - x(data.lo) - 1)}
              height={height - M.b - y(v)}
              fill={inTail(mid) ? COLORS.risk : COLORS.accent}
              opacity={inTail(mid) ? 0.75 : 0.55}
              onMouseMove={() =>
                setTip({
                  x: x(mid),
                  y: y(v),
                  content: (
                    <>
                      <TipRow k="Intervalo" v={`${fmt4(data.lo + i * data.w)} – ${fmt4(data.lo + (i + 1) * data.w)}`} />
                      <TipRow k="Rough Bergomi" v={fmtPct(v, 2)} color={COLORS.accent} />
                      <TipRow k="GBM" v={fmtPct(data.gbm[i], 2)} color={COLORS.slate} />
                    </>
                  ),
                })
              }
              onMouseLeave={() => setTip(null)}
            />
          )
        })}
        <path d={gbmPath} fill="none" stroke={COLORS.slate} strokeWidth={1.2} />
        {[
          { v: data.varLevel, l: 'VaR95' },
          { v: data.cvarLevel, l: 'q99' },
        ].map((r) => (
          <g key={r.l}>
            <line x1={x(r.v)} x2={x(r.v)} y1={M.t} y2={height - M.b} stroke={COLORS.risk} strokeDasharray="4 3" />
            <text x={x(r.v) + 3} y={M.t + 8} className="num fill-risk text-[10px]">
              {r.l} {fmt2(r.v)}
            </text>
          </g>
        ))}
      </svg>
      <Tooltip tip={tip} width={width} />
    </>
  )
}

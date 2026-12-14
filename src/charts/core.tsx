/**
 * Primitivas SVG: escalas lineales, ticks "nice", ejes con cifras tabulares,
 * contenedor responsivo y tooltip con crosshair.
 */
import { useEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'

export interface Scale {
  (v: number): number
  domain: [number, number]
  range: [number, number]
  invert: (px: number) => number
}

export function linear(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain
  const [r0, r1] = range
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0)
  const f = ((v: number) => r0 + (v - d0) * k) as Scale
  f.domain = domain
  f.range = range
  f.invert = (px: number) => (k === 0 ? d0 : d0 + (px - r0) / k)
  return f
}

export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return [min]
  const span = max - min
  const raw = span / count
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => span / s <= count) ?? 10 * pow
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Number(v.toFixed(10)))
  return out
}

export function extent(values: number[], pad = 0.04): [number, number] {
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const p = (hi - lo || Math.abs(hi) || 1) * pad
  return [lo - p, hi + p]
}

/** Mide el ancho disponible del contenedor (ResizeObserver). */
export function useWidth(initial = 640): [RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(initial)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver((entries) => setW(Math.max(280, Math.floor(entries[0].contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

export interface Margin {
  t: number
  r: number
  b: number
  l: number
}

interface AxisProps {
  x: Scale
  y: Scale
  xTicks: number[]
  yTicks: number[]
  xFmt: (v: number) => string
  yFmt: (v: number) => string
  xLabel?: string
  yLabel?: string
  m: Margin
  height: number
  width: number
}

export function Axes({ x, y, xTicks, yTicks, xFmt, yFmt, xLabel, yLabel, m, height, width }: AxisProps) {
  return (
    <g className="num text-[10px]" fill="currentColor">
      {yTicks.map((t) => (
        <g key={`y${t}`}>
          <line x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} className="stroke-slate-200 dark:stroke-ink-800" strokeWidth={1} />
          <text x={m.l - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-slate-500 dark:fill-slate-400">
            {yFmt(t)}
          </text>
        </g>
      ))}
      {xTicks.map((t) => (
        <g key={`x${t}`}>
          <line x1={x(t)} x2={x(t)} y1={height - m.b} y2={height - m.b + 4} className="stroke-slate-400 dark:stroke-slate-600" />
          <text x={x(t)} y={height - m.b + 15} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400">
            {xFmt(t)}
          </text>
        </g>
      ))}
      <line x1={m.l} x2={width - m.r} y1={height - m.b} y2={height - m.b} className="stroke-slate-400 dark:stroke-slate-600" />
      {xLabel && (
        <text x={width - m.r} y={height - 4} textAnchor="end" className="fill-slate-500 font-sans text-[10px] dark:fill-slate-400">
          {xLabel}
        </text>
      )}
      {yLabel && (
        <text x={m.l} y={m.t - 8} textAnchor="start" className="fill-slate-500 font-sans text-[10px] dark:fill-slate-400">
          {yLabel}
        </text>
      )}
    </g>
  )
}

export interface TooltipState {
  x: number
  y: number
  content: ReactNode
}

export function Tooltip({ tip, width }: { tip: TooltipState | null; width: number }) {
  if (!tip) return null
  const left = tip.x > width - 200 ? tip.x - 190 : tip.x + 12
  return (
    <div
      role="tooltip"
      className="num pointer-events-none absolute z-10 min-w-[160px] rounded border border-slate-200 bg-white/95 px-2.5 py-2 text-[11px] text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:border-ink-800 dark:bg-ink-950/95 dark:text-slate-200"
      style={{ left, top: Math.max(4, tip.y - 10) }}
    >
      {tip.content}
    </div>
  )
}

export function TipRow({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 leading-5">
      <span className="flex items-center gap-1.5 font-sans text-slate-500 dark:text-slate-400">
        {color && <span className="inline-block h-2 w-2 rounded-sm" style={{ background: color }} />}
        {k}
      </span>
      <span>{v}</span>
    </div>
  )
}

export const COLORS = {
  accent: '#2563EB',
  accentSoft: 'rgba(37,99,235,0.10)',
  accentMid: 'rgba(37,99,235,0.20)',
  risk: '#DC2626',
  muted: '#94A3B8',
  emerald: '#059669',
  slate: '#475569',
}

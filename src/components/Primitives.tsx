import type { ReactNode } from 'react'
import type { Provenance } from '../engine/scenario'
import type { Density } from '../ui/spec'

const TAG_STYLE: Record<Provenance, string> = {
  Verificado: 'border-emerald-600/30 text-emerald-700 dark:text-emerald-400',
  Estimado: 'border-slate-400/40 text-slate-500 dark:text-slate-400',
  Simulado: 'border-accent/30 text-accent dark:text-blue-400',
}

export function Tag({ p }: { p: Provenance }) {
  return <span className={`ml-1.5 inline-block rounded-[3px] border px-1 py-px align-middle font-sans text-[9px] font-medium uppercase tracking-wider ${TAG_STYLE[p]}`}>{p}</span>
}

interface PanelProps {
  title: string
  subtitle?: string
  right?: ReactNode
  density: Density
  children: ReactNode
  className?: string
  id?: string
}

export function Panel({ title, subtitle, right, density, children, className = '', id }: PanelProps) {
  const pad = density === 'compact' ? 'p-3' : 'p-5'
  return (
    <section id={id} className={`rounded-md border border-slate-200 bg-white dark:border-ink-800 dark:bg-ink-900 ${className}`}>
      <header className={`flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-ink-800 ${density === 'compact' ? 'px-3 py-2' : 'px-5 py-3'}`}>
        <div>
          <h2 className="text-[13px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {right && <div className="flex shrink-0 flex-wrap items-center gap-2">{right}</div>}
      </header>
      <div className={pad}>{children}</div>
    </section>
  )
}

interface StatProps {
  label: string
  value: string
  p: Provenance
  hint?: string
  alert?: boolean
}

export function Stat({ label, value, p, hint, alert }: StatProps) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-y-0.5 text-[11px] leading-4 text-slate-500 dark:text-slate-400">
        <span>{label}</span>
        <Tag p={p} />
      </div>
      <div className={`num mt-1 text-lg font-semibold ${alert ? 'text-risk' : 'text-slate-900 dark:text-slate-100'}`}>{value}</div>
      {hint && <div className="num mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">{hint}</div>}
    </div>
  )
}

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format: (v: number) => string
  p: Provenance
}

export function Slider({ label, value, min, max, step, onChange, format, p }: SliderProps) {
  return (
    <label className="block">
      <div className="flex items-baseline justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {label}
          <Tag p={p} />
        </span>
        <span className="num text-[12px] font-medium text-slate-900 dark:text-slate-100">{format(value)}</span>
      </div>
      <input type="range" className="mt-1.5 w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
    </label>
  )
}

interface SegmentedProps<T extends string | number> {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label?: string
}

export function Segmented<T extends string | number>({ options, value, onChange, label }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded border border-slate-200 bg-slate-50 p-0.5 dark:border-ink-800 dark:bg-ink-950">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={o.value === value}
          className={`num rounded-[3px] px-2.5 py-1 text-[11px] font-medium transition-colors ${o.value === value ? 'bg-white text-slate-900 shadow-[0_0_0_1px_rgba(15,23,42,0.08)] dark:bg-ink-800 dark:text-slate-100' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

interface ButtonProps {
  children: ReactNode
  onClick: () => void
  variant?: 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  title?: string
}

export function Button({ children, onClick, variant = 'ghost', disabled, title }: ButtonProps) {
  const style = {
    primary: 'border-accent bg-accent text-white hover:bg-blue-700',
    ghost: 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-ink-800 dark:bg-ink-900 dark:text-slate-200 dark:hover:bg-ink-800',
    danger: 'border-risk/40 bg-white text-risk hover:bg-red-50 dark:bg-ink-900 dark:hover:bg-red-950/30',
  }[variant]
  return (
    <button type="button" title={title} disabled={disabled} onClick={onClick} className={`rounded border px-2.5 py-1 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${style}`}>
      {children}
    </button>
  )
}

export function Dot({ state }: { state: 'ok' | 'warn' | 'alert' }) {
  const c = { ok: 'bg-emerald-600', warn: 'bg-amber-500', alert: 'bg-risk' }[state]
  return <span className={`inline-block h-1.5 w-1.5 rounded-full ${c}`} aria-hidden />
}

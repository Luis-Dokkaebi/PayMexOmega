import { AGENTS } from '../engine/agents'
import type { AgentId } from '../engine/agents'
import type { Risk } from '../ui/useRisk'
import type { Density } from '../ui/spec'
import { fmt2, fmtPct } from '../ui/format'
import { Button, Dot, Tag } from './Primitives'

interface Props {
  risk: Risk
  shock: boolean
  hurst: number
  density: Density
  brierTrace: number[]
  onShock: () => void
  onRsiCycle: () => void
}

const POS: Record<AgentId | 'EVAL' | 'OPT' | 'HUM', [number, number]> = {
  'FX-01': [70, 130],
  'FX-08': [205, 72],
  'FX-05': [205, 196],
  'FX-04': [345, 130],
  'FX-06': [485, 130],
  HUM: [600, 130],
  EVAL: [345, 26],
  OPT: [485, 236],
}

function Node({ id, label, sub, active }: { id: keyof typeof POS; label: string; sub: string; active?: boolean }) {
  const [x, y] = POS[id]
  return (
    <g>
      <rect x={x - 52} y={y - 18} width={104} height={36} rx={4} className={active ? 'fill-blue-50 stroke-accent dark:fill-blue-950/40' : 'fill-white stroke-slate-300 dark:fill-ink-900 dark:stroke-slate-600'} strokeWidth={1} />
      <text x={x} y={y - 2} textAnchor="middle" fontSize={10.5} className="num fill-slate-900 font-semibold dark:fill-slate-100">{label}</text>
      <text x={x} y={y + 10} textAnchor="middle" fontSize={7.5} className="fill-slate-500 dark:fill-slate-400">{sub}</text>
    </g>
  )
}

function Edge({ from, to, risk = false, dashed = false, curve = 0 }: { from: keyof typeof POS; to: keyof typeof POS; risk?: boolean; dashed?: boolean; curve?: number }) {
  const [x1, y1] = POS[from]
  const [x2, y2] = POS[to]
  const sx = x1 + Math.sign(x2 - x1) * 52
  const ex = x2 - Math.sign(x2 - x1) * 52
  const mx = (sx + ex) / 2
  const my = (y1 + y2) / 2 + curve
  const d = x1 === x2 ? `M${x1},${y1 + 17}L${x2},${y2 - 17}` : `M${sx},${y1} Q${mx},${my} ${ex},${y2}`
  return <path d={d} fill="none" stroke={risk ? '#DC2626' : '#94A3B8'} strokeWidth={risk ? 1.8 : 1.1} strokeDasharray={dashed ? '4 3' : undefined} markerEnd={risk ? 'url(#arrow-risk)' : 'url(#arrow)'} />
}

export function AgentsPanel({ risk, shock, hurst, density, brierTrace, onShock, onRsiCycle }: Props) {
  const { agents, hedge, ev, dealEff, regimeLabel } = risk
  const metric: Record<AgentId, { value: string; ok: boolean; action: string }> = {
    'FX-01': { value: `${fmtPct(agents.invoice.accuracy, 0)} campos`, ok: agents.invoice.accuracy === 1, action: `folio ${agents.invoice.folio ?? '—'} validado` },
    'FX-04': { value: `ΔCVaR ${fmtPct(agents.fx04, 1)}`, ok: agents.fx04 < 0.15, action: agents.fx04 < 0.15 ? `H=${fmt2(hurst)} estable` : 'sugerir ↑N (error > 15%)' },
    'FX-05': { value: `Brier ${agents.fx05.toFixed(4)}`, ok: agents.fx05 < 0.12, action: 'actualizar β por descenso de gradiente' },
    'FX-06': { value: hedge ? `ΔCVaR ${fmtPct(hedge.deltaCvar, 1)}` : 'entrenando…', ok: !hedge || hedge.deltaCvar < 0.25, action: `recomienda ${ev.rows.find((r) => r.id === ev.recommended)?.name}` },
    'FX-08': { value: `Brier ${agents.fx08.brier.toFixed(4)}`, ok: agents.fx08.brier < 0.05, action: `PD efectiva ${fmtPct(dealEff.cpDefaultProb, 2)}` },
  }
  const cell = density === 'compact' ? 'py-1.5' : 'py-2'
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-[12px] text-slate-600 dark:text-slate-300">
          Régimen HMM: <span className={shock ? 'font-medium text-risk' : 'font-medium'}>{regimeLabel}</span> · H = <span className="num">{fmt2(hurst)}</span>
          <Tag p="Simulado" />
        </div>
        <div className="flex gap-2">
          <Button onClick={onRsiCycle}>Ejecutar ciclo RSI</Button>
          <Button variant={shock ? 'ghost' : 'danger'} onClick={onShock}>
            {shock ? 'Revertir choque' : 'Simular Choque Geopolítico / Arancelario'}
          </Button>
        </div>
      </div>
      <svg viewBox="0 0 660 264" className="mx-auto w-full max-w-[860px]" role="img" aria-label="Hipergrafo dirigido G(t) de agentes">
        <defs>
          <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L8,4L0,8z" fill="#94A3B8" /></marker>
          <marker id="arrow-risk" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L8,4L0,8z" fill="#DC2626" /></marker>
        </defs>
        <rect x={18} y={48} width={522} height={176} rx={10} fill="none" className="stroke-slate-300 dark:stroke-slate-700" strokeDasharray="2 4" />
        <text x={534} y={62} textAnchor="end" fontSize={8} className="fill-slate-400">hiperarista e_eval = {'{'}FX-01, FX-04, FX-05, FX-06, FX-08{'}'}</text>
        <Edge from="FX-01" to="FX-08" />
        <Edge from="FX-08" to="FX-04" />
        <Edge from="FX-05" to="FX-04" />
        <Edge from="FX-04" to="FX-06" />
        <Edge from="FX-06" to="HUM" />
        <Edge from="EVAL" to="FX-04" dashed />
        <Edge from="OPT" to="FX-05" dashed curve={30} />
        <Edge from="OPT" to="FX-06" dashed />
        {shock && <Edge from="FX-05" to="FX-06" risk curve={60} />}
        {AGENTS.map((a) => (
          <Node key={a.id} id={a.id} label={a.id} sub={a.name} active={shock && (a.id === 'FX-05' || a.id === 'FX-06')} />
        ))}
        <Node id="EVAL" label="Evaluador" sub="ΔCVaR · Brier OOS" />
        <Node id="OPT" label="Optimizador" sub="β, rutas, θ" />
        <Node id="HUM" label="Firma humana" sub="4 ojos · sin fondos" />
        {shock && (
          <text x={345} y={258} textAnchor="middle" fontSize={8.5} className="fill-risk">
            arista directa FX-05 → FX-06 abierta: flujo lineal roto por choque
          </text>
        )}
      </svg>
      <table className="num w-full text-[12px]">
        <thead>
          <tr className="border-b border-slate-200 text-left text-[11px] text-slate-500 dark:border-ink-800 dark:text-slate-400">
            <th className="py-1.5 font-sans font-medium">Ejecutor</th>
            <th className="py-1.5 font-sans font-medium">Evaluador (fuera de muestra)</th>
            <th className="py-1.5 font-sans font-medium">Optimizador</th>
            <th className="py-1.5 font-sans font-medium">Privilegios</th>
          </tr>
        </thead>
        <tbody>
          {AGENTS.map((a) => (
            <tr key={a.id} className="border-b border-slate-100 last:border-0 dark:border-ink-800/70">
              <td className={`${cell} font-sans`}>
                <span className="num font-medium">{a.id}</span> <span className="text-slate-500">{a.name}</span>
              </td>
              <td className={cell}>
                <span className="inline-flex items-center gap-1.5">
                  <Dot state={metric[a.id].ok ? 'ok' : 'alert'} />
                  {metric[a.id].value}
                  <Tag p="Simulado" />
                </span>
              </td>
              <td className={`${cell} font-sans text-slate-600 dark:text-slate-300`}>{metric[a.id].action}</td>
              <td className={`${cell} text-[10.5px] text-slate-500`}>{a.scopes.join(' · ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {brierTrace.length > 1 && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          RSI · Brier FX-05 por ciclo: <span className="num text-slate-800 dark:text-slate-200">{brierTrace.map((b) => b.toFixed(4)).join(' → ')}</span>
        </div>
      )}
    </div>
  )
}

import type { ExoEffect, ExoVariable } from '../engine/exo'
import { EXO_SENS } from '../engine/exo'
import { gaussian, mulberry32, clamp } from '../engine/math'
import type { ForecastResult } from '../engine/forecast'
import type { Density } from '../ui/spec'
import { fmt2, fmtPct } from '../ui/format'
import { Button, Tag } from './Primitives'

interface Props {
  vars: ExoVariable[]
  effect: ExoEffect
  fc: ForecastResult
  density: Density
  onChange: (v: ExoVariable[]) => void
  seed: number
}

export function ExoPanel({ vars, effect, fc, density, onChange, seed }: Props) {
  const perturb = () => {
    const g = gaussian(mulberry32(seed + Date.now()))
    onChange(vars.map((v) => ({ ...v, value: Number(clamp(v.value + 0.25 * g(), -1, 1).toFixed(2)), ageDays: 0 })))
  }
  const row = density === 'compact' ? 'py-1.5' : 'py-2.5'
  return (
    <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
      <div>
        <table className="num w-full text-[12px]">
          <thead>
            <tr className="border-b border-slate-200 text-left text-[11px] text-slate-500 dark:border-ink-800 dark:text-slate-400">
              <th className="py-1.5 font-sans font-medium">Señal x_i(t) · FX-05</th>
              <th className="w-[34%] py-1.5 font-sans font-medium">valor ∈ [−1, +1]</th>
              <th className="py-1.5 text-right font-sans font-medium">β_i</th>
              <th className="py-1.5 text-right font-sans font-medium">decay</th>
              <th className="py-1.5 text-right font-sans font-medium">β·x·d</th>
            </tr>
          </thead>
          <tbody>
            {vars.map((v, i) => (
              <tr key={v.id} className="border-b border-slate-100 last:border-0 dark:border-ink-800/70">
                <td className={`${row} pr-3 font-sans`}>
                  <div className="text-slate-800 dark:text-slate-200">{v.label}</div>
                  <div className="text-[10px] text-slate-400">
                    {v.source} · edad {v.ageDays}d · t½ {v.halfLifeDays}d
                  </div>
                </td>
                <td className={`${row} pr-3`}>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      className="w-full"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={v.value}
                      aria-label={v.label}
                      onChange={(e) => onChange(vars.map((w) => (w.id === v.id ? { ...w, value: Number(e.target.value), ageDays: 0 } : w)))}
                    />
                    <span className={`w-10 text-right ${v.value > 0.6 ? 'text-risk' : ''}`}>{v.value.toFixed(2)}</span>
                  </div>
                </td>
                <td className={`${row} text-right`}>{effect.betas[i].toFixed(3)}</td>
                <td className={`${row} text-right`}>{effect.decay[i].toFixed(3)}</td>
                <td className={`${row} text-right`}>{effect.contributions[i] >= 0 ? '+' : '−'}{Math.abs(effect.contributions[i]).toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button onClick={perturb}>Perturbar vector (±0.25σ)</Button>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Cada cambio recalcula Monte Carlo, primas GK, bandas ACI y estrategia recomendada.</span>
        </div>
      </div>
      <div className="space-y-3 text-[12px]">
        <div className="rounded border border-slate-200 p-3 dark:border-ink-800">
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Proyección del vector a la dinámica</div>
          <dl className="num mt-2 grid grid-cols-2 gap-y-1.5">
            <dt className="font-sans text-slate-500">score Σβxd</dt>
            <dd className="text-right">{fmt2(effect.score)}</dd>
            <dt className="font-sans text-slate-500">Δμ anual = {EXO_SENS.drift}·score</dt>
            <dd className="text-right">{fmtPct(effect.driftAdj)}<Tag p="Simulado" /></dd>
            <dt className="font-sans text-slate-500">multiplicador σ</dt>
            <dd className="text-right">×{effect.volMult.toFixed(3)}<Tag p="Simulado" /></dd>
            <dt className="font-sans text-slate-500">P(estrés₀) HMM</dt>
            <dd className={`text-right ${effect.pStress > 0.5 ? 'text-risk' : ''}`}>{fmtPct(effect.pStress, 1)}<Tag p="Simulado" /></dd>
          </dl>
        </div>
        <div className="rounded border border-slate-200 p-3 dark:border-ink-800">
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Adaptive Conformal Inference · 1−α = 95%</div>
          <dl className="num mt-2 grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-1.5">
            <dt />
            <dd className="text-right font-sans text-[10px] text-slate-400">ACI</dd>
            <dd className="text-right font-sans text-[10px] text-slate-400">Estático</dd>
            <dt className="font-sans text-slate-500">Cobertura total</dt>
            <dd className="text-right">{fmtPct(fc.coverageAci, 1)}</dd>
            <dd className="text-right">{fmtPct(fc.coverageStatic, 1)}</dd>
            <dt className="font-sans text-slate-500">Post-quiebre</dt>
            <dd className="text-right">{fmtPct(fc.coverageAciPostBreak, 1)}</dd>
            <dd className={`text-right ${fc.coverageStaticPostBreak < 0.9 ? 'text-risk' : ''}`}>{fmtPct(fc.coverageStaticPostBreak, 1)}</dd>
            <dt className="font-sans text-slate-500">α_T · q_T</dt>
            <dd className="col-span-2 text-right">{fc.finalAlpha.toFixed(4)} · {fc.finalQ.toFixed(3)}</dd>
          </dl>
          <p className="mt-2 text-[10px] text-slate-400">Histórico simulado (semilla) con quiebre de régimen; la cobertura es empírica, no supuesta.</p>
        </div>
      </div>
    </div>
  )
}

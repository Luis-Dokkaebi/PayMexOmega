import { useEffect, useMemo, useRef, useState } from 'react'
import { ADAPTER_V2, CONNECTORS, PAYLOAD_V2, PAYLOAD_V3, adapterSource, buildAdapter, inferAdapter, lineDiff, runRegression, validate } from '../engine/apiheal'
import type { AdapterConfig, TestResult } from '../engine/apiheal'
import type { Density } from '../ui/spec'
import { fmt4 } from '../ui/format'
import { Button, Dot, Tag } from './Primitives'

type Phase = 'green' | 'broken' | 'testing' | 'ready' | 'restored'

const LAST_GOOD = PAYLOAD_V2.usd_mxn_spot as number
const STEP_MS = 650

export function ApiMonitor({ density, onLog }: { density: Density; onLog: (actor: string, action: string) => void }) {
  const [phase, setPhase] = useState<Phase>('green')
  const [adapter, setAdapter] = useState<AdapterConfig>(ADAPTER_V2)
  const [tests, setTests] = useState<(TestResult & { state: 'idle' | 'fail' | 'pass' })[]>([])
  const [ticks, setTicks] = useState(0)
  const timers = useRef<number[]>([])
  const payload = phase === 'green' ? PAYLOAD_V2 : PAYLOAD_V3
  const inference = useMemo(() => inferAdapter(ADAPTER_V2, PAYLOAD_V3, LAST_GOOD), [])
  const diff = useMemo(() => lineDiff(adapterSource(ADAPTER_V2), adapterSource(inference.config)), [inference])

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])
  // El motor de riesgo sigue atendiendo valuaciones con el último valor válido.
  useEffect(() => {
    if (phase === 'green' || phase === 'restored') return
    const id = window.setInterval(() => setTicks((t) => t + 1), 400)
    return () => window.clearInterval(id)
  }, [phase])

  const breakApi = () => {
    const out = buildAdapter(adapter)(PAYLOAD_V3)
    const issues = validate(out)
    setPhase('broken')
    setTicks(0)
    setTests(runRegression(ADAPTER_V2, PAYLOAD_V3, LAST_GOOD).map((t) => ({ ...t, state: t.pass ? 'pass' : 'fail' })))
    onLog('API Monitor', `Ruptura de contrato Banxico SIE: ${issues.map((i) => i.field).join(', ')} — conector aislado en modo degradado`)
  }
  const runTests = () => {
    setPhase('testing')
    const results = runRegression(inference.config, PAYLOAD_V3, LAST_GOOD)
    results.forEach((r, i) => {
      timers.current.push(
        window.setTimeout(() => {
          setTests((prev) => prev.map((t, k) => (k === i ? { ...r, state: r.pass ? 'pass' : 'fail' } : t)))
          if (i === results.length - 1) setPhase(results.every((x) => x.pass) ? 'ready' : 'broken')
        }, STEP_MS * (i + 1)),
      )
    })
  }
  const approve = () => {
    setAdapter(inference.config)
    setPhase('restored')
    onLog('Humano (Ingeniería)', `Auto-PR aprobado: adapters/banxico-sie.${inference.config.version}.ts — conector restaurado`)
  }
  const reset = () => {
    setAdapter(ADAPTER_V2)
    setPhase('green')
    setTests([])
  }

  const statusOf = (id: string): 'ok' | 'warn' | 'alert' => (id !== 'banxico' ? 'ok' : phase === 'broken' ? 'alert' : phase === 'testing' || phase === 'ready' ? 'warn' : 'ok')
  const statusText = (id: string) => (id !== 'banxico' ? 'contrato OK' : { green: 'contrato OK', broken: 'degradado · aislado', testing: 'auto-reparación', ready: 'parche listo', restored: `restaurado ${adapter.version}` }[phase])
  const live = buildAdapter(phase === 'restored' ? adapter : ADAPTER_V2)(payload)
  const spotShown = phase === 'green' || phase === 'restored' ? live.spot : LAST_GOOD
  const pad = density === 'compact' ? 'p-2' : 'p-3'

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {CONNECTORS.map((c) => (
          <div key={c.id} className={`rounded border border-slate-200 dark:border-ink-800 ${pad}`}>
            <div className="flex items-center justify-between text-[12px] font-medium">
              <span>{c.name}</span>
              <Dot state={statusOf(c.id)} />
            </div>
            <div className="num mt-1 text-[10.5px] text-slate-500">
              {c.contract} · {c.id === 'banxico' && phase === 'restored' ? 'v3.0.0' : c.version} · {c.latencyMs} ms
            </div>
            <div className={`mt-1 text-[11px] ${statusOf(c.id) === 'alert' ? 'text-risk' : 'text-slate-600 dark:text-slate-300'}`}>{statusText(c.id)}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="num text-[11.5px] text-slate-600 dark:text-slate-300">
          Motor de riesgo: <span className="text-emerald-700 dark:text-emerald-400">operativo · 0% downtime</span> · spot en uso {fmt4(spotShown)}
          <Tag p={phase === 'green' || phase === 'restored' ? 'Verificado' : 'Estimado'} />
          {phase !== 'green' && phase !== 'restored' && <span className="text-slate-500"> (último válido) · {ticks} valuaciones atendidas en modo degradado</span>}
        </div>
        <div className="flex gap-2">
          {phase === 'green' && <Button variant="danger" onClick={breakApi}>Simular Breaking Change en API Externa</Button>}
          {phase === 'broken' && <Button variant="primary" onClick={runTests}>Generar adaptador y correr regresión</Button>}
          {phase === 'ready' && <Button variant="primary" onClick={approve}>Aprobar Auto-PR</Button>}
          {phase === 'restored' && <Button onClick={reset}>Reiniciar simulación</Button>}
        </div>
      </div>
      {phase !== 'green' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Payload recibido (contrato roto)</div>
            <pre className="num overflow-x-auto rounded border border-slate-200 bg-slate-50 p-2 text-[11px] dark:border-ink-800 dark:bg-ink-950">{JSON.stringify(PAYLOAD_V3, null, 2)}</pre>
            <ul className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
              {inference.evidence.map((e) => (
                <li key={e}>· {e}</li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Diff del adaptador auto-generado · Auto-PR</div>
            <pre className="num overflow-x-auto rounded border border-slate-200 text-[11px] leading-5 dark:border-ink-800">
              {diff.map((l, i) => (
                <div key={i} className={l.kind === '-' ? 'bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400' : l.kind === '+' ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}>
                  <span className="inline-block w-4 select-none pl-1">{l.kind}</span>
                  {l.text}
                </div>
              ))}
            </pre>
            <div className="space-y-1">
              {tests.map((t) => (
                <div key={t.name} className="flex items-start justify-between gap-3 text-[11.5px]">
                  <span className="flex items-center gap-1.5">
                    <Dot state={t.state === 'pass' ? 'ok' : 'alert'} />
                    <span className="font-medium">{t.name}</span>
                  </span>
                  <span className={`num text-right text-[10.5px] ${t.state === 'pass' ? 'text-emerald-700 dark:text-emerald-400' : 'text-risk'}`}>{t.detail}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

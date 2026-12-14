import { useState } from 'react'
import type { UiSpec, PresetId } from '../ui/spec'
import { interpret, presetSpec } from '../ui/spec'
import { Button } from './Primitives'

interface Msg {
  role: 'user' | 'system'
  text: string
}

interface Props {
  spec: UiSpec
  onSpec: (s: UiSpec, cause: string) => void
}

const PRESETS: { id: PresetId; label: string }[] = [
  { id: 'committee', label: 'Comité de Riesgo' },
  { id: 'quant', label: 'Quant Deep-Dive' },
  { id: 'cfo', label: 'CFO / Tesorería' },
  { id: 'base', label: 'Restaurar Base' },
]

const EXAMPLES = ['muéstrame solo CVaR y matriz de estrés compacto', 'oculta agentes y deja vista CFO', 'agrega el grafo y las variables exógenas', 'resetea']

export function ChatPanel({ spec, onSpec }: Props) {
  const [input, setInput] = useState('')
  const [log, setLog] = useState<Msg[]>([{ role: 'system', text: 'Intérprete local determinístico (ES/EN). Muta el JSON UI Spec sin recalcular ni perder estado.' }])
  const [showSpec, setShowSpec] = useState(false)

  const submit = (text: string) => {
    const t = text.trim()
    if (!t) return
    const r = interpret(t, spec)
    const reply = r.understood ? `spec ← ${r.ops.join(' · ')}` : 'Sin intención reconocida; spec intacto. Pruebe: "solo CVaR", "oculta API", "vista quant", "histograma", "modo oscuro".'
    setLog((l) => [...l.slice(-12), { role: 'user', text: t }, { role: 'system', text: reply }])
    if (r.understood) onSpec(r.spec, t)
    setInput('')
  }
  const applyPreset = (id: PresetId, label: string) => {
    onSpec(presetSpec(id, spec.theme), `preset ${label}`)
    setLog((l) => [...l.slice(-12), { role: 'system', text: `preset → ${id}` }])
  }

  return (
    <aside aria-label="Dynamic Software Interface" className="flex h-full flex-col rounded-md border border-slate-200 bg-white dark:border-ink-800 dark:bg-ink-900">
      <header className="border-b border-slate-200 px-4 py-3 dark:border-ink-800">
        <h2 className="text-[13px] font-semibold">Interfaz dinámica · HITL</h2>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Presets ejecutivos de 1 clic o texto libre</p>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id, p.label)}
              className={`rounded border px-2 py-1.5 text-left text-[11.5px] font-medium transition-colors ${spec.preset === p.id ? 'border-accent bg-blue-50 text-accent dark:bg-blue-950/30' : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-ink-800 dark:text-slate-200 dark:hover:bg-ink-800'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </header>
      <div className="min-h-[160px] flex-1 space-y-2 overflow-y-auto px-4 py-3 text-[12px]" aria-live="polite">
        {log.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'text-slate-900 dark:text-slate-100' : 'num text-[11px] text-slate-500 dark:text-slate-400'}>
            {m.role === 'user' ? '› ' : ''}
            {m.text}
          </div>
        ))}
      </div>
      <div className="border-t border-slate-200 p-3 dark:border-ink-800">
        <div className="mb-2 flex flex-wrap gap-1">
          {EXAMPLES.map((e) => (
            <button key={e} type="button" onClick={() => submit(e)} className="rounded border border-slate-200 px-1.5 py-0.5 text-[10.5px] text-slate-500 hover:text-slate-900 dark:border-ink-800 dark:hover:text-slate-100">
              {e}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit(input)
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, 280))}
            placeholder="p. ej. oculta API y muestra histograma"
            aria-label="Instrucción de interfaz"
            className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-1.5 text-[12px] outline-none focus:border-accent dark:border-ink-800 dark:bg-ink-950"
          />
          <Button variant="primary" onClick={() => submit(input)}>
            Aplicar
          </Button>
        </form>
        <button type="button" onClick={() => setShowSpec((s) => !s)} className="mt-2 text-[10.5px] text-slate-400 underline-offset-2 hover:text-accent hover:underline">
          {showSpec ? 'Ocultar JSON UI Spec' : 'Ver JSON UI Spec'}
        </button>
        {showSpec && <pre className="num mt-2 max-h-64 overflow-auto rounded border border-slate-200 bg-slate-50 p-2 text-[10.5px] leading-4 dark:border-ink-800 dark:bg-ink-950">{JSON.stringify(spec, null, 2)}</pre>}
      </div>
    </aside>
  )
}

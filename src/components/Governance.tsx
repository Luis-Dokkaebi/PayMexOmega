import { useState } from 'react'
import type { LedgerEntry } from '../ui/ledger'
import { sha256, verifyChain } from '../ui/ledger'
import type { StrategyRow } from '../engine/strategies'
import type { Quote } from '../engine/strategies'
import type { Density } from '../ui/spec'
import { fmt4, fmtUsd } from '../ui/format'
import { AGENTS } from '../engine/agents'
import { Button, Dot } from './Primitives'

interface Props {
  entries: LedgerEntry[]
  tamperedCopy: () => LedgerEntry[]
  rec: StrategyRow
  quote: Quote
  notional: number
  snapshot: string
  density: Density
  onLog: (actor: string, action: string) => void
}

type SignState = 'pending' | 'signed'

export function Governance({ entries, tamperedCopy, rec, quote, notional, snapshot, density, onLog }: Props) {
  const [approvers, setApprovers] = useState({ treasury: false, risk: false })
  const [sign, setSign] = useState<SignState>('pending')
  const [backup, setBackup] = useState<{ hash: string; verified: boolean | null } | null>(null)
  const [chain, setChain] = useState<string>('sin verificar')
  const gap = density === 'compact' ? 'gap-4' : 'gap-6'
  const order = `${rec.name} · ${fmtUsd(notional)} · ref. ${rec.id === 'forward' ? `F=${fmt4(quote.forward)}` : `K=${fmt4(quote.strikeProtect)}`}`

  const doSign = () => {
    setSign('signed')
    onLog('Humano (Tesorería + Riesgo)', `FIRMA 4-ojos: ${order} — enviada a contraparte habilitada para confirmación`)
  }
  const makeBackup = async () => {
    const hash = await sha256(snapshot)
    setBackup({ hash, verified: null })
    onLog('Sistema', `Respaldo de estado sellado SHA-256 ${hash.slice(0, 16)}…`)
  }
  const verifyBackup = async () => {
    if (!backup) return
    const ok = (await sha256(snapshot)) === backup.hash
    setBackup({ ...backup, verified: ok })
  }
  const verify = async (list: LedgerEntry[], label: string) => {
    const r = await verifyChain(list)
    setChain(r.ok ? `${label}: íntegra (${list.length} eslabones)` : `${label}: RUPTURA en eslabón #${r.brokenAt}`)
  }

  return (
    <div className={`grid lg:grid-cols-3 ${gap}`}>
      <div className="space-y-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Capa 1 · Firma humana obligatoria</h3>
        <div className="rounded border border-slate-200 p-3 text-[12px] dark:border-ink-800">
          <div className="text-slate-500">Instrucción preparada por FX-06</div>
          <div className="num mt-1 font-medium">{order}</div>
          <div className="mt-3 space-y-1.5">
            {(['treasury', 'risk'] as const).map((k) => (
              <label key={k} className="flex items-center gap-2 text-[12px]">
                <input type="checkbox" disabled={sign === 'signed'} checked={approvers[k]} onChange={(e) => setApprovers({ ...approvers, [k]: e.target.checked })} />
                {k === 'treasury' ? 'Tesorero(a) aprueba' : 'Director(a) de Riesgo aprueba'}
              </label>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px]">
              <Dot state={sign === 'signed' ? 'ok' : 'warn'} />
              {sign === 'signed' ? 'Firmada · sin movimiento de fondos por agentes' : 'Pendiente de firma'}
            </span>
            <Button variant="primary" disabled={!approvers.treasury || !approvers.risk || sign === 'signed'} onClick={doSign}>
              Firmar
            </Button>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">Ningún agente tiene el privilegio move:funds. La ejecución la confirma la contraparte bancaria habilitada.</p>
      </div>
      <div className="space-y-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Capa 2 · Privilegios mínimos + respaldo</h3>
        <ul className="num space-y-1 rounded border border-slate-200 p-3 text-[11px] dark:border-ink-800">
          {AGENTS.map((a) => (
            <li key={a.id} className="flex justify-between gap-2">
              <span>{a.id}</span>
              <span className="text-slate-500">{a.scopes.join(', ')}</span>
            </li>
          ))}
          <li className="flex justify-between gap-2 border-t border-slate-100 pt-1 dark:border-ink-800">
            <span>move:funds</span>
            <span className="text-risk">denegado a todos los agentes</span>
          </li>
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={makeBackup}>Sellar respaldo</Button>
          <Button disabled={!backup} onClick={verifyBackup}>Verificar SHA-256</Button>
        </div>
        {backup && (
          <div className="num break-all text-[10.5px] text-slate-500">
            {backup.hash}
            {backup.verified !== null && (
              <div className={backup.verified ? 'text-emerald-700 dark:text-emerald-400' : 'text-risk'}>
                {backup.verified ? 'Respaldo íntegro: hash coincide con el estado actual' : 'El estado cambió desde el sellado: hash distinto'}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="space-y-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Capa 3 · Bitácora inmutable</h3>
        <ol className="num max-h-44 space-y-1 overflow-y-auto rounded border border-slate-200 p-2 text-[10.5px] dark:border-ink-800">
          {entries.length === 0 && <li className="text-slate-400">sin eventos</li>}
          {[...entries].reverse().map((e) => (
            <li key={e.seq} className="border-b border-slate-100 pb-1 last:border-0 dark:border-ink-800/70">
              <div className="flex justify-between text-slate-400">
                <span>#{e.seq} · {e.ts.slice(11, 19)}Z · {e.actor}</span>
                <span>{e.hash.slice(0, 10)}</span>
              </div>
              <div className="font-sans text-slate-700 dark:text-slate-300">{e.action}</div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => verify(entries, 'Cadena real')}>Verificar cadena</Button>
          <Button variant="danger" disabled={entries.length < 2} onClick={() => verify(tamperedCopy(), 'Copia manipulada')}>
            Probar manipulación
          </Button>
        </div>
        <div className={`text-[11px] ${chain.includes('RUPTURA') ? 'text-risk' : 'text-slate-500 dark:text-slate-400'}`}>{chain}</div>
      </div>
    </div>
  )
}

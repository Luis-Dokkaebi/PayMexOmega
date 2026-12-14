/**
 * Bitácora inmutable: cadena de hashes SHA-256 (WebCrypto). Cada entrada sella
 * h_k = SHA256(h_{k−1} ‖ ts ‖ actor ‖ acción). La verificación recalcula la cadena.
 */
import { useCallback, useRef, useState } from 'react'

export interface LedgerEntry {
  seq: number
  ts: string
  actor: string
  action: string
  prev: string
  hash: string
}

export const GENESIS = '0'.repeat(64)

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

const payload = (e: Omit<LedgerEntry, 'hash'>) => `${e.prev}|${e.seq}|${e.ts}|${e.actor}|${e.action}`

export async function verifyChain(entries: LedgerEntry[]): Promise<{ ok: boolean; brokenAt: number | null }> {
  let prev = GENESIS
  for (const e of entries) {
    const h = await sha256(payload({ ...e, prev }))
    if (e.prev !== prev || h !== e.hash) return { ok: false, brokenAt: e.seq }
    prev = e.hash
  }
  return { ok: true, brokenAt: null }
}

export function useLedger() {
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  // Serializa escrituras para que el encadenamiento sea determinista.
  const queue = useRef<Promise<LedgerEntry[]>>(Promise.resolve([]))
  const append = useCallback((actor: string, action: string) => {
    queue.current = queue.current.then(async (list) => {
      const prev = list.length ? list[list.length - 1].hash : GENESIS
      const base = { seq: list.length + 1, ts: new Date().toISOString(), actor, action, prev }
      const next = [...list, { ...base, hash: await sha256(payload(base)) }]
      setEntries(next)
      return next
    })
  }, [])
  /** Prueba de manipulación: altera una copia y la devuelve (no muta la bitácora real). */
  const tamperedCopy = useCallback((): LedgerEntry[] => entries.map((e, i) => (i === Math.floor(entries.length / 2) ? { ...e, action: `${e.action} [editado]` } : e)), [entries])
  return { entries, append, tamperedCopy }
}

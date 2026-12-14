/**
 * Self-Maintaining APIs: detección de ruptura de contrato, aislamiento en modo
 * degradado (último valor válido), inferencia de adaptador, diff y pruebas de regresión.
 * El adaptador se genera desde una configuración inferida; el código mostrado y la
 * función ejecutada provienen de la misma configuración (sin eval).
 */

export type ConnectorStatus = 'ok' | 'degraded' | 'healing'

export interface Connector {
  id: string
  name: string
  contract: string
  latencyMs: number
  status: ConnectorStatus
  version: string
}

export const CONNECTORS: Connector[] = [
  { id: 'banxico', name: 'Banxico SIE (Spot/TIIE)', contract: 'sie.v2 · SF43718', latencyMs: 142, status: 'ok', version: 'v2.4.1' },
  { id: 'cme', name: 'CME FX Futures Feed', contract: 'cme.mdp3 · 6M', latencyMs: 38, status: 'ok', version: 'v1.9.0' },
  { id: 'geo', name: 'Feed Geopolítico / Aranceles', contract: 'geo.events.v1', latencyMs: 410, status: 'ok', version: 'v1.2.3' },
  { id: 'bank', name: 'API de Cotización Bancaria', contract: 'rfq.fx.v4', latencyMs: 96, status: 'ok', version: 'v4.0.2' },
]

export type Payload = Record<string, unknown>

export const PAYLOAD_V2: Payload = { series: 'SF43718', usd_mxn_spot: 19.0012, tiie_28: 7.25, date: '2026-12-14T14:00:00Z' }
export const PAYLOAD_V3: Payload = { series: 'SF43718', fx_rate_mid_v3: 19.0031, tiie_28: 7.25, date: '14/12/2026 14:00' }

export interface Normalized {
  spot: number
  tiie: number
  asOf: Date
}

export type DateFormat = 'iso' | 'dmy_hm'

export interface AdapterConfig {
  version: string
  spotKey: string
  dateFormat: DateFormat
}

export const ADAPTER_V2: AdapterConfig = { version: 'v2', spotKey: 'usd_mxn_spot', dateFormat: 'iso' }

function parseDate(raw: unknown, fmt: DateFormat): Date {
  const s = String(raw)
  if (fmt === 'iso') return new Date(s)
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/)
  if (!m) return new Date(NaN)
  return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4]), Number(m[5])))
}

export function buildAdapter(cfg: AdapterConfig): (p: Payload) => Normalized {
  return (p) => ({ spot: Number(p[cfg.spotKey]), tiie: Number(p.tiie_28) / 100, asOf: parseDate(p.date, cfg.dateFormat) })
}

export function adapterSource(cfg: AdapterConfig): string[] {
  const dateLines =
    cfg.dateFormat === 'iso'
      ? ['  const asOf = new Date(p.date) // ISO-8601']
      : [
          '  // dd/mm/yyyy HH:mm  →  UTC',
          '  const [, d, mo, y, h, mi] = /^(\\d{2})\\/(\\d{2})\\/(\\d{4}) (\\d{2}):(\\d{2})$/.exec(p.date)',
          '  const asOf = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi))',
        ]
  return [
    `// adapters/banxico-sie.${cfg.version}.ts`,
    'export function normalize(p: SiePayload): Normalized {',
    `  const spot = Number(p.${cfg.spotKey})`,
    '  const tiie = Number(p.tiie_28) / 100',
    ...dateLines,
    '  return { spot, tiie, asOf }',
    '}',
  ]
}

export interface DiffLine {
  kind: ' ' | '-' | '+'
  text: string
}

/** Diff de líneas por LCS (programación dinámica). */
export function lineDiff(a: string[], b: string[]): DiffLine[] {
  const n = a.length
  const m = b.length
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: ' ', text: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ kind: '-', text: a[i++] })
    else out.push({ kind: '+', text: b[j++] })
  }
  while (i < n) out.push({ kind: '-', text: a[i++] })
  while (j < m) out.push({ kind: '+', text: b[j++] })
  return out
}

export interface SchemaIssue {
  field: string
  message: string
}

/** Validación de contrato del objeto normalizado. */
export function validate(x: Normalized): SchemaIssue[] {
  const issues: SchemaIssue[] = []
  if (!Number.isFinite(x.spot) || x.spot < 10 || x.spot > 40) issues.push({ field: 'spot', message: `valor inválido: ${x.spot}` })
  if (!Number.isFinite(x.tiie) || x.tiie <= 0 || x.tiie > 0.5) issues.push({ field: 'tiie', message: `valor inválido: ${x.tiie}` })
  if (Number.isNaN(x.asOf.getTime())) issues.push({ field: 'asOf', message: 'fecha no parseable' })
  return issues
}

export interface Inference {
  config: AdapterConfig
  evidence: string[]
}

/** Infere el nuevo mapeo: campo numérico nuevo con paridad < 2% vs último valor válido + formato de fecha. */
export function inferAdapter(prev: AdapterConfig, payload: Payload, lastGoodSpot: number): Inference {
  const evidence: string[] = []
  let spotKey = prev.spotKey
  if (!(prev.spotKey in payload)) {
    evidence.push(`campo '${prev.spotKey}' ausente en payload`)
    const cand = Object.entries(payload).filter(([k, v]) => typeof v === 'number' && k !== 'tiie_28' && Math.abs((v as number) / lastGoodSpot - 1) < 0.02)
    if (cand.length === 1) {
      spotKey = cand[0][0]
      evidence.push(`candidato '${spotKey}' = ${cand[0][1]} (paridad ${(((cand[0][1] as number) / lastGoodSpot - 1) * 1e4).toFixed(1)} pb vs último válido)`)
    }
  }
  const raw = String(payload.date)
  let dateFormat: DateFormat = prev.dateFormat
  if (Number.isNaN(new Date(raw).getTime()) || !/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    if (/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(raw)) {
      dateFormat = 'dmy_hm'
      evidence.push(`fecha '${raw}' no es ISO-8601 → formato dd/mm/yyyy HH:mm detectado`)
    }
  }
  const major = Number(prev.version.replace('v', '')) + 1
  return { config: { version: `v${major}`, spotKey, dateFormat }, evidence }
}

export interface TestResult {
  name: 'Schema Check' | 'Parity Check' | 'Latency Check'
  pass: boolean
  detail: string
}

export function runRegression(cfg: AdapterConfig, payload: Payload, lastGoodSpot: number): TestResult[] {
  const adapter = buildAdapter(cfg)
  const out = adapter(payload)
  const issues = validate(out)
  const parity = Math.abs(out.spot / lastGoodSpot - 1)
  const ITER = 5000
  const t0 = performance.now()
  for (let k = 0; k < ITER; k++) adapter(payload)
  const usPerCall = ((performance.now() - t0) * 1000) / ITER
  return [
    { name: 'Schema Check', pass: issues.length === 0, detail: issues.length ? issues.map((i) => `${i.field}: ${i.message}`).join('; ') : 'spot, tiie, asOf válidos' },
    { name: 'Parity Check', pass: Number.isFinite(parity) && parity < 0.02, detail: Number.isFinite(parity) ? `|Δ| = ${(parity * 1e4).toFixed(1)} pb (umbral 200 pb)` : 'spot = NaN' },
    { name: 'Latency Check', pass: usPerCall < 50, detail: `${usPerCall.toFixed(2)} µs/llamada (umbral 50 µs, n=${ITER})` },
  ]
}

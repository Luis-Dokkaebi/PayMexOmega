/**
 * Capa Kiilonova · MASS (Recursive Self-Improvement through Multi-Agent
 * Self-Supervision). Tríada Ejecutor → Evaluador → Optimizador con métricas
 * fuera de muestra reales (ΔCVaR, Brier score) y actualización de pesos de atención.
 */
import { gaussian, mulberry32, sigmoid, tailStats } from './math'

export type AgentId = 'FX-01' | 'FX-04' | 'FX-05' | 'FX-06' | 'FX-08'

export interface AgentDef {
  id: AgentId
  name: string
  role: string
  metric: 'Exactitud' | 'ΔCVaR' | 'Brier'
  scopes: string[] // privilegios mínimos
}

export const AGENTS: AgentDef[] = [
  { id: 'FX-01', name: 'Ingesta de facturas', role: 'Extrae y valida campos de la factura', metric: 'Exactitud', scopes: ['read:invoices'] },
  { id: 'FX-04', name: 'Volatilidad / Monte Carlo', role: 'Rough Bergomi + HMM, VaR/CVaR', metric: 'ΔCVaR', scopes: ['read:market', 'compute:mc'] },
  { id: 'FX-05', name: 'Sensor Geopolítico', role: 'Cuantifica x_exo(t) y régimen', metric: 'Brier', scopes: ['read:feeds'] },
  { id: 'FX-06', name: 'Estructurador de Coberturas', role: 'GK, collar, deep hedging', metric: 'ΔCVaR', scopes: ['read:quotes', 'propose:orders'] },
  { id: 'FX-08', name: 'Riesgo de Contraparte', role: 'PD/LGD del comprador', metric: 'Brier', scopes: ['read:ledger'] },
]

export const INVOICE_TEXT = `FACTURA DE EXPORTACIÓN No. EX-2026-89
Exportador: Manufacturas del Bajío S.A. de C.V. (RFC MBA0912037H2)
Importador: Shenzhen Precision Components Co., Ltd.
Corredor: MX-CN | Incoterm: FOB Manzanillo
Importe: USD 250,000.00
Tipo de cambio pactado: 19.0000 MXN/USD
Fecha emisión: 2026-12-14 | Vencimiento: 60 días`

export interface ParsedInvoice {
  folio: string | null
  amountUsd: number | null
  rate: number | null
  days: number | null
  corridor: string | null
  checks: { field: string; ok: boolean }[]
  accuracy: number
}

/** FX-01: parser determinístico con validación de esquema. */
export function parseInvoice(text: string): ParsedInvoice {
  const folio = text.match(/No\.\s*([A-Z]{2}-\d{4}-\d+)/)?.[1] ?? null
  const amt = text.match(/USD\s*([\d,]+(?:\.\d+)?)/)?.[1]
  const amountUsd = amt ? Number(amt.replace(/,/g, '')) : null
  const rateStr = text.match(/([\d.]+)\s*MXN\/USD/)?.[1]
  const rate = rateStr ? Number(rateStr) : null
  const daysStr = text.match(/Vencimiento:\s*(\d+)\s*d/)?.[1]
  const days = daysStr ? Number(daysStr) : null
  const corridor = text.match(/Corredor:\s*([A-Z]{2}-[A-Z]{2})/)?.[1] ?? null
  const checks = [
    { field: 'folio', ok: folio !== null && /^EX-\d{4}-\d+$/.test(folio) },
    { field: 'monto_usd', ok: amountUsd !== null && amountUsd > 0 },
    { field: 'tc_pactado', ok: rate !== null && rate > 10 && rate < 40 },
    { field: 'plazo_dias', ok: days !== null && [30, 60, 90].includes(days) },
    { field: 'corredor', ok: corridor === 'MX-CN' },
  ]
  return { folio, amountUsd, rate, days, corridor, checks, accuracy: checks.filter((c) => c.ok).length / checks.length }
}

/** FX-04: error fuera de muestra = |CVaR_A − CVaR_B| / CVaR_B entre mitades independientes. */
export function splitHalfDeltaCvar(losses: Float64Array): number {
  const half = Math.floor(losses.length / 2)
  const a = tailStats(losses.subarray(0, half)).cvar99
  const b = tailStats(losses.subarray(half)).cvar99
  return Math.abs(a - b) / Math.max(Math.abs(b), 1)
}

export interface RegimeModel {
  bias: number
  weights: number[]
}

/** FX-05: Brier score del clasificador de régimen p_t = σ(b + Σ w_i x_i(t)). */
export function regimeBrier(model: RegimeModel, xs: number[][], labels: boolean[]): number {
  let s = 0
  for (let t = 0; t < xs.length; t++) {
    const z = model.bias + xs[t].reduce((a, x, i) => a + model.weights[i] * x, 0)
    const p = sigmoid(z)
    s += (p - (labels[t] ? 1 : 0)) ** 2
  }
  return s / xs.length
}

/** Optimizador: descenso de gradiente sobre el Brier (gradiente analítico). Inmutable. */
export function optimizeRegime(model: RegimeModel, xs: number[][], labels: boolean[], steps: number, lr: number): { model: RegimeModel; trace: number[] } {
  let m: RegimeModel = { bias: model.bias, weights: [...model.weights] }
  const trace: number[] = [regimeBrier(m, xs, labels)]
  for (let k = 0; k < steps; k++) {
    let gb = 0
    const gw = m.weights.map(() => 0)
    for (let t = 0; t < xs.length; t++) {
      const z = m.bias + xs[t].reduce((a, x, i) => a + m.weights[i] * x, 0)
      const p = sigmoid(z)
      const g = (2 * (p - (labels[t] ? 1 : 0)) * p * (1 - p)) / xs.length
      gb += g
      xs[t].forEach((x, i) => (gw[i] += g * x))
    }
    m = { bias: m.bias - lr * gb, weights: m.weights.map((w, i) => w - lr * gw[i]) }
    trace.push(regimeBrier(m, xs, labels))
  }
  return { model: m, trace }
}

/** Convierte pesos del clasificador en logits de atención: softmax(ln|w|) = |w| / Σ|w|. */
export function weightsToLogits(weights: number[]): number[] {
  return weights.map((w) => Math.log(Math.abs(w) + 1e-3))
}

/** FX-08: Brier de PD sobre un libro sintético de 300 compradores (Simulado, semilla). */
export function counterpartyBrier(seed: number, pdShift: number): { brier: number; pd: number } {
  const g = gaussian(mulberry32(seed ^ 0xc0ffee))
  const r = mulberry32(seed ^ 0xbeef)
  let s = 0
  let pdSum = 0
  const N = 300
  for (let k = 0; k < N; k++) {
    const late = Math.abs(g()) * 12
    const country = 0.4 + 0.2 * g()
    const truePd = sigmoid(-4.2 + 0.09 * late + 1.1 * country + pdShift)
    const modelPd = sigmoid(-4.0 + 0.08 * late + 1.0 * country + pdShift)
    const y = r() < truePd ? 1 : 0
    s += (modelPd - y) ** 2
    pdSum += modelPd
  }
  return { brier: s / N, pd: pdSum / N }
}

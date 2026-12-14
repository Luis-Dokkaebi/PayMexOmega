/**
 * Vector exógeno x_exo(t) cuantificado por agentes (FX-05 Sensor Geopolítico).
 * Cada señal x_i ∈ [-1, +1] (positivo = presión adversa sobre el MXN) con peso de
 * atención β_i (softmax de logits) y decaimiento temporal exp(-ln2 · edad / vida media).
 */
import { clamp, sigmoid } from './math'

export interface ExoVariable {
  id: string
  label: string
  source: string
  value: number // x_i ∈ [-1, 1]
  logit: number // logit de atención; β = softmax(logits)
  ageDays: number
  halfLifeDays: number
}

export const DEFAULT_EXO: ExoVariable[] = [
  { id: 'tariff', label: 'Fricción arancelaria EE.UU.–China–México', source: 'Feed Aranceles · FX-05', value: 0.35, logit: 0.6, ageDays: 3, halfLifeDays: 20 },
  { id: 'usmca', label: 'Prob. revisión adversa T-MEC', source: 'Monex (2026) · FX-05', value: 0.3, logit: 0.5, ageDays: 6, halfLifeDays: 45 },
  { id: 'ports', label: 'Congestión portuaria Manzanillo / Shenzhen', source: 'AIS port feed · FX-05', value: 0.15, logit: -0.2, ageDays: 2, halfLifeDays: 10 },
  { id: 'cb_tone', label: 'Tono semántico minutas Banxico / FOMC', source: 'NLP minutas · FX-05', value: -0.1, logit: 0.2, ageDays: 9, halfLifeDays: 30 },
  { id: 'freight', label: 'Shock de flete marítimo (SCFI)', source: 'Índice flete · FX-05', value: 0.1, logit: -0.4, ageDays: 4, halfLifeDays: 15 },
]

export interface ExoEffect {
  betas: number[]
  decay: number[]
  contributions: number[] // β_i · x_i · decay_i
  score: number // Σ contribuciones ∈ [-1, 1]
  driftAdj: number // ajuste anual a la deriva de ln S
  volMult: number // multiplicador de volatilidad
  pStress: number // probabilidad inicial del régimen de estrés (HMM)
}

/** Sensibilidades de la cabeza exógena (calibración ilustrativa, etiqueta Estimado). */
export const EXO_SENS = { drift: 0.09, vol: 0.55, stressBias: -2.2, stressSlope: 4.0 }

export function softmax(logits: number[]): number[] {
  const m = Math.max(...logits)
  const e = logits.map((l) => Math.exp(l - m))
  const s = e.reduce((a, b) => a + b, 0)
  return e.map((x) => x / s)
}

export function exoEffect(vars: ExoVariable[]): ExoEffect {
  const betas = softmax(vars.map((v) => v.logit))
  const decay = vars.map((v) => Math.exp((-Math.LN2 * v.ageDays) / Math.max(v.halfLifeDays, 1)))
  const contributions = vars.map((v, i) => betas[i] * clamp(v.value, -1, 1) * decay[i])
  const score = contributions.reduce((a, b) => a + b, 0)
  const absScore = vars.reduce((a, v, i) => a + betas[i] * Math.abs(v.value) * decay[i], 0)
  return {
    betas,
    decay,
    contributions,
    score,
    driftAdj: EXO_SENS.drift * score,
    volMult: Math.exp(EXO_SENS.vol * absScore * (score > 0 ? 1 : 0.5)),
    pStress: sigmoid(EXO_SENS.stressBias + EXO_SENS.stressSlope * score),
  }
}

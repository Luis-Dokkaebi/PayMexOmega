/**
 * JSON UI Spec declarativo (Dynamic Software Interfaces) y motor de intención
 * semántica local, determinístico y zero-breakage: toda mutación produce un spec
 * nuevo validado; los cálculos viven fuera del spec y no se pierden.
 */

export type PanelId =
  | 'kpis'
  | 'controls'
  | 'strategies'
  | 'stress'
  | 'montecarlo'
  | 'forecast'
  | 'exo'
  | 'frontier'
  | 'agents'
  | 'api'
  | 'governance'
  | 'cfo'
  | 'annex'

export type Density = 'compact' | 'comfortable'
export type ChartMode = 'fan' | 'histogram' | 'paths'
export type Audience = 'base' | 'committee' | 'quant' | 'cfo'
export type PresetId = 'committee' | 'quant' | 'cfo' | 'base'

export interface PanelSpec {
  id: PanelId
  visible: boolean
}

export interface UiSpec {
  schema: 'kiilonova.ui/1.0'
  preset: PresetId | 'custom'
  audience: Audience
  density: Density
  chartMode: ChartMode
  theme: 'light' | 'dark'
  panels: PanelSpec[]
}

export const PANEL_LABELS: Record<PanelId, string> = {
  kpis: 'KPIs de riesgo',
  controls: 'Parámetros',
  strategies: 'Comparativa de 5 estrategias',
  stress: 'Matriz de estrés',
  montecarlo: 'Monte Carlo rugoso',
  forecast: 'Pronóstico TimeXer + ACI',
  exo: 'Variables exógenas',
  frontier: 'Deep Hedging · frontera',
  agents: 'Agentes MASS · hipergrafo',
  api: 'API Self-Healing',
  governance: 'Gobernanza y ciberdefensa',
  cfo: 'Vista Tesorería',
  annex: 'Anexo matemático',
}

const ALL: PanelId[] = ['kpis', 'controls', 'strategies', 'montecarlo', 'stress', 'forecast', 'exo', 'frontier', 'agents', 'api', 'governance', 'cfo', 'annex']

function layout(order: PanelId[]): PanelSpec[] {
  const rest = ALL.filter((id) => !order.includes(id))
  return [...order.map((id) => ({ id, visible: true })), ...rest.map((id) => ({ id, visible: false }))]
}

export function presetSpec(preset: PresetId, theme: 'light' | 'dark'): UiSpec {
  const common = { schema: 'kiilonova.ui/1.0' as const, preset, theme }
  switch (preset) {
    case 'committee':
      return { ...common, audience: 'committee', density: 'comfortable', chartMode: 'histogram', panels: layout(['kpis', 'strategies', 'stress', 'montecarlo', 'frontier', 'governance']) }
    case 'quant':
      return { ...common, audience: 'quant', density: 'compact', chartMode: 'fan', panels: layout(['kpis', 'montecarlo', 'forecast', 'exo', 'controls', 'frontier', 'agents', 'annex']) }
    case 'cfo':
      return { ...common, audience: 'cfo', density: 'comfortable', chartMode: 'histogram', panels: layout(['cfo', 'kpis']) }
    case 'base':
      return { ...common, audience: 'base', density: 'comfortable', chartMode: 'fan', panels: layout(['kpis', 'controls', 'strategies', 'montecarlo', 'frontier', 'stress', 'forecast', 'exo', 'agents', 'api', 'governance']) }
  }
}

/** Valida y repara un spec (zero-breakage): ids únicos, todos presentes, enums válidos. */
export function validateSpec(s: UiSpec): UiSpec {
  const seen = new Set<PanelId>()
  const panels = s.panels.filter((p) => {
    if (!ALL.includes(p.id) || seen.has(p.id)) return false
    seen.add(p.id)
    return true
  })
  const missing = ALL.filter((id) => !seen.has(id)).map((id) => ({ id, visible: false }))
  return {
    ...s,
    schema: 'kiilonova.ui/1.0',
    density: s.density === 'compact' ? 'compact' : 'comfortable',
    chartMode: (['fan', 'histogram', 'paths'] as const).includes(s.chartMode) ? s.chartMode : 'fan',
    panels: [...panels, ...missing],
  }
}

const SYN: [PanelId, RegExp][] = [
  ['kpis', /\b(c?var|kpis?|metricas?|indicadores|expected shortfall|riesgo de cola)\b/],
  ['strategies', /\b(estrategias?|tabla|comparativa|strateg(y|ies)|table)\b/],
  ['stress', /\b(matriz|stress|escenarios?)\b/],
  ['montecarlo', /\b(monte ?carlo|trayectorias|simulacion|distribucion|hurst|paths)\b/],
  ['forecast', /\b(pronostico|forecast|aci|conformal|bandas|timexer)\b/],
  ['exo', /\b(exogenas?|exogenous|senales|x_?exo)\b/],
  ['frontier', /\b(frontera|deep hedging|hedging|rl|frontier)\b/],
  ['agents', /\b(agentes?|agents?|mass|rsi|grafo|hipergrafo|graph)\b/],
  ['api', /\b(api|apis|conectores|self.?healing|contratos?)\b/],
  ['governance', /\b(gobernanza|ciberdefensa|seguridad|bitacora|sha|governance)\b/],
  ['controls', /\b(parametros|controles|sliders|inputs|controls)\b/],
  ['annex', /\b(anexo|formulas|matematico|annex|math)\b/],
  ['cfo', /\b(flujo neto|perdida evitada|costo de cobertura)\b/],
]

const SHOW = /\b(muestra(me)?|mostrar|agrega|anade|pon|show|add|display|incluye|deja|ver|abre)\b/
const HIDE = /\b(oculta(r)?|quita(r)?|esconde|remove|hide|elimina|cierra)\b/
const ONLY = /\b(solo|solamente|unicamente|only|just)\b/
const FIRST = /\b(primero|arriba|al inicio|top|first)\b/

export interface IntentResult {
  spec: UiSpec
  ops: string[]
  understood: boolean
}

export function normalizeText(t: string): string {
  return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()
}

function detectPreset(c: string): PresetId | null {
  if (/\b(resetea(r)?|reset|restaura(r)?|por defecto|default)\b/.test(c)) return 'base'
  if (/\b(comite|committee)\b/.test(c)) return 'committee'
  if (/\b(quant|deep.?dive)\b/.test(c)) return 'quant'
  if (/\b(cfo|tesoreria|treasury)\b/.test(c)) return 'cfo'
  return null
}

function setVisible(s: UiSpec, ids: PanelId[], visible: boolean, toFront: boolean): UiSpec {
  const updated = s.panels.map((p) => (ids.includes(p.id) ? { ...p, visible } : p))
  const panels = toFront ? [...updated.filter((p) => ids.includes(p.id)), ...updated.filter((p) => !ids.includes(p.id))] : updated
  return { ...s, preset: 'custom', panels }
}

function applyStyleIntents(text: string, input: UiSpec, ops: string[]): UiSpec {
  let spec = input
  if (/\b(compact[oa]?|denso|dense)\b/.test(text)) {
    spec = { ...spec, density: 'compact' }
    ops.push('densidad → compact')
  } else if (/\b(comodo|amplio|comfortable|espaciado|expandido)\b/.test(text)) {
    spec = { ...spec, density: 'comfortable' }
    ops.push('densidad → comfortable')
  }
  const modes: [ChartMode, RegExp][] = [['histogram', /\bhistograma?\b/], ['paths', /\b(trayectorias|paths|caminos)\b/], ['fan', /\b(abanico|fan|percentiles)\b/]]
  const mode = modes.find(([, re]) => re.test(text))
  if (mode) {
    spec = { ...spec, chartMode: mode[0] }
    ops.push(`modo gráfica → ${mode[0]}`)
  }
  if (/\b(oscuro|dark)\b/.test(text)) {
    spec = { ...spec, theme: 'dark' }
    ops.push('tema → dark')
  } else if (/\b(claro|light)\b/.test(text)) {
    spec = { ...spec, theme: 'light' }
    ops.push('tema → light')
  }
  return spec
}

export function interpret(input: string, current: UiSpec): IntentResult {
  const text = normalizeText(input)
  const ops: string[] = []
  let spec = current
  const clauses = text.split(/,|;|\by\b|\band\b|\bluego\b|\bthen\b|\bademas\b/).map((c) => c.trim()).filter(Boolean)
  let verb: 'show' | 'hide' = 'show'
  const shown: PanelId[] = []
  for (const c of clauses) {
    if (HIDE.test(c)) verb = 'hide'
    else if (SHOW.test(c)) verb = 'show'
    const ids = SYN.filter(([, re]) => re.test(c)).map(([id]) => id)
    const preset = detectPreset(c)
    if (preset && (ids.length === 0 || /\bvista\b/.test(c) || preset === 'base')) {
      spec = presetSpec(preset, spec.theme)
      ops.push(`preset → ${preset}`)
      continue
    }
    if (ids.length === 0) continue
    spec = setVisible(spec, ids, verb === 'show', verb === 'show' && FIRST.test(c))
    if (verb === 'show') shown.push(...ids)
    ops.push(`${verb === 'show' ? 'mostrar' : 'ocultar'} → ${ids.join(', ')}`)
  }
  if (ONLY.test(text) && shown.length) {
    const order = [...new Set(shown)]
    const others = spec.panels.filter((p) => !order.includes(p.id)).map((p) => ({ ...p, visible: false }))
    spec = { ...spec, preset: 'custom', panels: [...order.map((id) => ({ id, visible: true })), ...others] }
    ops.push(`solo → ${order.join(', ')}`)
  }
  spec = applyStyleIntents(text, spec, ops)
  return { spec: validateSpec(spec), ops, understood: ops.length > 0 }
}

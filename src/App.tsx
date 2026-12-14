import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { DEFAULT_EXO } from './engine/exo'
import type { ExoVariable } from './engine/exo'
import { optimizeRegime, regimeBrier, weightsToLogits } from './engine/agents'
import type { RegimeModel } from './engine/agents'
import { BASE_DEAL, BASE_MODEL, BASE_PRICING, SHOCK } from './engine/scenario'
import type { ModelParams } from './engine/scenario'
import type { DealParams, PricingParams, StrategyId } from './engine/strategies'
import { STRATEGY_NAMES } from './engine/strategies'
import { INITIAL_REGIME, useRisk } from './ui/useRisk'
import { useLedger } from './ui/ledger'
import { PANEL_LABELS, presetSpec } from './ui/spec'
import type { PanelId, UiSpec } from './ui/spec'
import { fmt2, fmtMxn, fmtPct } from './ui/format'
import { Panel, Segmented, Tag, Button } from './components/Primitives'
import { KpiStrip, StrategyTable, StressMatrix } from './components/RiskPanels'
import { Controls } from './components/Controls'
import { ExoPanel } from './components/ExoPanel'
import { AgentsPanel } from './components/AgentsPanel'
import { Governance } from './components/Governance'
import { ApiMonitor } from './components/ApiMonitor'
import { ChatPanel } from './components/ChatPanel'
import { MathAnnex } from './components/MathAnnex'
import { CfoPanel } from './components/CfoPanel'
import { McChart } from './charts/McChart'
import { ForecastChart } from './charts/ForecastChart'
import { FrontierChart } from './charts/FrontierChart'

interface ShockSnapshot {
  pricing: PricingParams
  model: ModelParams
  exoVars: ExoVariable[]
}

const HALF: PanelId[] = ['montecarlo', 'frontier']

/** Panel a media anchura solo si su vecino visible también lo es (evita huecos al reordenar). */
function spans(ids: PanelId[]): Record<string, boolean> {
  const half: Record<string, boolean> = {}
  for (let i = 0; i < ids.length; i++) {
    if (HALF.includes(ids[i]) && i + 1 < ids.length && HALF.includes(ids[i + 1])) {
      half[ids[i]] = true
      half[ids[i + 1]] = true
      i++
    }
  }
  return half
}

export default function App() {
  const [deal, setDeal] = useState<DealParams>(BASE_DEAL)
  const [pricing, setPricing] = useState<PricingParams>(BASE_PRICING)
  const [model, setModel] = useState<ModelParams>(BASE_MODEL)
  const [exoVars, setExoVars] = useState<ExoVariable[]>(DEFAULT_EXO)
  const [regime, setRegime] = useState<RegimeModel>(INITIAL_REGIME)
  const [brierTrace, setBrierTrace] = useState<number[]>([])
  const [spec, setSpec] = useState<UiSpec>(() => presetSpec('base', 'light'))
  const [annexOpen, setAnnexOpen] = useState(false)
  const snapshot = useRef<ShockSnapshot | null>(null)
  const { entries, append, tamperedCopy } = useLedger()

  const risk = useRisk({ deal, pricing, model, exoVars, regime })
  const { ev, mc, hedge, hedgePending, fc, exo } = risk

  useEffect(() => {
    document.documentElement.classList.toggle('dark', spec.theme === 'dark')
  }, [spec.theme])

  const lastRec = useRef<StrategyId | null>(null)
  useEffect(() => {
    if (lastRec.current === ev.recommended) return
    const row = ev.rows.find((r) => r.id === ev.recommended)
    if (row) append('FX-06', `Estrategia recomendada → ${row.name} (CVaR99 ${fmtMxn(row.cvar99)})`)
    lastRec.current = ev.recommended
  }, [ev, append])

  const toggleShock = useCallback(() => {
    if (!model.shock) {
      snapshot.current = { pricing, model, exoVars }
      setPricing({ ...pricing, sigmaImp: pricing.sigmaImp + SHOCK.sigmaAdd, rr25: pricing.rr25 + SHOCK.rrAdd })
      setModel({ ...model, hurst: SHOCK.hurst, shock: true })
      setExoVars(exoVars.map((v) => (v.id === 'tariff' ? { ...v, value: SHOCK.tariff, ageDays: 0 } : v.id === 'usmca' ? { ...v, value: SHOCK.usmca, ageDays: 0 } : v)))
      append('FX-05', `CHOQUE geopolítico/arancelario: H ${fmt2(model.hurst)}→${fmt2(SHOCK.hurst)}, σ_imp ${fmtPct(pricing.sigmaImp)}→${fmtPct(pricing.sigmaImp + SHOCK.sigmaAdd)}, HMM→Estrés; arista FX-05→FX-06 abierta`)
      return
    }
    const s = snapshot.current
    if (s) {
      setPricing(s.pricing)
      setModel({ ...s.model, shock: false })
      setExoVars(s.exoVars)
    } else {
      setModel({ ...model, shock: false })
    }
    append('FX-05', 'Choque revertido: parámetros restaurados al snapshot previo')
  }, [model, pricing, exoVars, append])

  const rsiCycle = useCallback(() => {
    const labels = risk.agents.labels
    const before = regimeBrier(regime, fc.exoHistory, labels)
    const r = optimizeRegime(regime, fc.exoHistory, labels, 40, 3)
    const after = r.trace[r.trace.length - 1]
    const logits = weightsToLogits(r.model.weights)
    setRegime(r.model)
    setExoVars((vs) => vs.map((v, i) => ({ ...v, logit: Number(logits[i].toFixed(4)) })))
    setBrierTrace((t) => (t.length ? [...t, after] : [before, after]))
    append('Optimizador', `Ciclo RSI: Brier FX-05 ${before.toFixed(4)}→${after.toFixed(4)}; pesos [${r.model.weights.map((w) => w.toFixed(2)).join(', ')}]`)
  }, [regime, fc.exoHistory, risk.agents.labels, append])

  const onSpec = useCallback(
    (s: UiSpec, cause: string) => {
      setSpec(s)
      append('HITL', `UI Spec mutado: "${cause.slice(0, 80)}" → ${s.panels.filter((p) => p.visible).length} paneles, ${s.density}`)
    },
    [append],
  )

  const stateSnapshot = useMemo(() => JSON.stringify({ deal, pricing, model, exoVars, spec }), [deal, pricing, model, exoVars, spec])
  const rec = ev.rows.find((r) => r.id === ev.recommended) ?? ev.rows[1]
  const d = spec.density
  const names = { ...STRATEGY_NAMES, option: deal.exposure === 'import' ? 'Opción Call' : 'Opción Put' }
  const budget = (deal.exposure === 'export' ? 1 : -1) * deal.notional * deal.s0

  const render: Record<PanelId, () => ReactNode> = {
    kpis: () => <KpiStrip risk={risk} audience={spec.audience} density={d} />,
    controls: () => (
      <Panel title="Variables endógenas y del modelo" subtitle="Cada control recalcula IRP, Garman-Kohlhagen, Monte Carlo y deep hedging en el cliente" density={d}>
        <Controls deal={deal} pricing={pricing} model={model} density={d} onDeal={setDeal} onPricing={setPricing} onModel={setModel} elapsedMs={mc.elapsedMs} />
      </Panel>
    ),
    strategies: () => (
      <Panel title="Comparativa de 5 estrategias" subtitle="Cobertura real vs exposición abierta · recalculada en vivo" density={d} right={<span className="text-[11px] text-slate-500">Recomendada: <b className="text-accent">{rec.name}</b></span>}>
        <StrategyTable rows={ev.rows} recommended={ev.recommended} audience={spec.audience} density={d} />
      </Panel>
    ),
    stress: () => (
      <Panel title="Matriz de estrés 16.50 – 21.50" subtitle="P&L vs presupuesto por estrategia y tipo de cambio al vencimiento" density={d}>
        <StressMatrix deal={risk.dealEff} pricing={pricing} quote={ev.quote} names={names} density={d} />
      </Panel>
    ),
    montecarlo: () => (
      <Panel
        title="Monte Carlo · volatilidad rugosa"
        subtitle={`rough Bergomi H=${fmt2(model.hurst)} + HMM + saltos · N=${mc.terminal.length} · ${mc.elapsedMs.toFixed(0)} ms`}
        density={d}
        right={<Segmented label="Modo de gráfica" value={spec.chartMode} onChange={(m) => setSpec({ ...spec, chartMode: m, preset: 'custom' })} options={[{ value: 'fan', label: 'Abanico' }, { value: 'paths', label: 'Trayectorias' }, { value: 'histogram', label: 'Histograma' }]} />}
      >
        <McChart mc={mc} mode={spec.chartMode} exporter={deal.exposure === 'export'} height={d === 'compact' ? 240 : 290} />
        <div className="num mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            curtosis exceso rough {mc.kurtRough.toFixed(2)} vs GBM {mc.kurtGbm.toFixed(2)}
            <Tag p="Simulado" />
          </span>
          <span>vol realizada {fmtPct(mc.realizedVol)}</span>
          <span>ρ spot-vol {mc.rho.toFixed(3)}</span>
        </div>
      </Panel>
    ),
    frontier: () => (
      <Panel title="Deep Hedging Delta-Vega · frontera eficiente" subtitle="Política CEM entrenada en 50% de trayectorias, evaluada fuera de muestra" density={d} right={hedgePending ? <span className="text-[11px] text-slate-400">entrenando…</span> : undefined}>
        {hedge ? (
          <>
            <FrontierChart points={hedge.frontier} height={d === 'compact' ? 230 : 270} />
            <div className="num mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 sm:grid-cols-4">
              <span>CVaR99 train {fmtMxn(hedge.train.cvar99)}</span>
              <span>CVaR99 test {fmtMxn(hedge.test.cvar99)}</span>
              <span>h̄ = {hedge.avgHedgeRatio.toFixed(2)}</span>
              <span>
                costos {fmtMxn(hedge.test.costs)}
                <Tag p="Simulado" />
              </span>
            </div>
          </>
        ) : (
          <div className="py-16 text-center text-[12px] text-slate-400">Entrenando política…</div>
        )}
      </Panel>
    ),
    forecast: () => (
      <Panel title="Pronóstico TimeXer + Adaptive Conformal Inference" subtitle="Bandas 95% libres de distribución; α_t se adapta al cambio de régimen (puntos rojos = fallos de cobertura)" density={d}>
        <ForecastChart f={fc} height={d === 'compact' ? 220 : 260} />
      </Panel>
    ),
    exo: () => (
      <Panel title="Variables exógenas cuantificadas por agentes (Nivel 4)" subtitle="x_exo,i(t) ∈ [−1, +1] con atención β_i y decaimiento temporal" density={d}>
        <ExoPanel vars={exoVars} effect={exo} fc={fc} density={d} onChange={setExoVars} seed={model.seed} />
      </Panel>
    ),
    agents: () => (
      <Panel title="Kiilonova · Agentes autoevolutivos MASS" subtitle="Tríada RSI Ejecutor → Evaluador → Optimizador sobre hipergrafo dirigido G(t)" density={d}>
        <AgentsPanel risk={risk} shock={model.shock} hurst={model.hurst} density={d} brierTrace={brierTrace} onShock={toggleShock} onRsiCycle={rsiCycle} />
      </Panel>
    ),
    api: () => (
      <Panel title="API Self-Healing & Contract Monitor" subtitle="Self-Maintaining APIs · detección, aislamiento, adaptador, regresión, Auto-PR" density={d}>
        <ApiMonitor density={d} onLog={append} />
      </Panel>
    ),
    governance: () => (
      <Panel title="Gobernanza y ciberdefensa · 3 capas" subtitle="Ningún agente mueve fondos sin firma humana" density={d}>
        <Governance entries={entries} tamperedCopy={tamperedCopy} rec={rec} quote={ev.quote} notional={deal.notional} snapshot={stateSnapshot} density={d} onLog={append} />
      </Panel>
    ),
    cfo: () => (
      <Panel title="Tesorería · costo de proteger vs pérdida evitada" subtitle="Lectura ejecutiva sin jerga técnica" density={d}>
        <CfoPanel rows={ev.rows} recommended={ev.recommended} budget={budget} density={d} />
      </Panel>
    ),
    annex: () => (
      <Panel title="Anexo matemático auditable" subtitle="Ecuaciones ejecutadas en el cliente con valores vigentes" density={d}>
        <MathAnnex risk={risk} deal={deal} pricing={pricing} model={model} />
      </Panel>
    ),
  }

  const visible = spec.panels.filter((p) => p.visible).map((p) => p.id)
  const half = spans(visible)

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50/90 backdrop-blur dark:border-ink-800 dark:bg-ink-950/90">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex items-center gap-3">
            <img src="/brand/paymex-btc-wordmark.webp" alt="PAYMEX BTC" width={142} height={20} className="h-5 w-auto dark:invert" />
            <span className="h-4 w-px bg-slate-300 dark:bg-ink-800" aria-hidden />
            <h1 className="text-[15px] font-semibold tracking-tight">Pay Mex Risk</h1>
            <span className="hidden text-[11px] uppercase tracking-[0.16em] text-slate-400 sm:inline">impulsado por Kiilonova</span>
          </div>
          <div className="num flex flex-wrap items-center gap-x-5 gap-y-1 text-[11.5px] text-slate-600 dark:text-slate-300">
            <span>
              Factura #EX-2026-89
              <Tag p="Verificado" />
            </span>
            <span>
              MX–CN · USD {deal.notional.toLocaleString('es-MX')} · {deal.days}d · S₀ {deal.s0.toFixed(2)}
            </span>
            {model.shock && <span className="font-medium text-risk">Estrés geopolítico activo</span>}
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => setAnnexOpen(true)}>Anexo Matemático</Button>
            <Segmented label="Tema" value={spec.theme} onChange={(t) => setSpec({ ...spec, theme: t })} options={[{ value: 'light', label: 'Claro' }, { value: 'dark', label: 'Oscuro' }]} />
          </div>
        </div>
      </header>
      <main className="mx-auto grid max-w-[1600px] gap-5 px-5 py-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className={`grid grid-cols-1 content-start lg:grid-cols-2 ${d === 'compact' ? 'gap-3' : 'gap-5'}`}>
          {visible.length === 0 && <div className="rounded-md border border-dashed border-slate-300 p-10 text-center text-[12px] text-slate-500 lg:col-span-2">Sin paneles visibles. Use un preset o escriba “resetea”.</div>}
          {visible.map((id) => (
            <div key={id} className={half[id] ? 'min-w-0' : 'min-w-0 lg:col-span-2'} data-panel={id} aria-label={PANEL_LABELS[id]}>
              {render[id]()}
            </div>
          ))}
          <footer className="flex items-start gap-3 text-[10.5px] leading-relaxed text-slate-400 lg:col-span-2">
            <img src="/brand/paymex-icon.webp" alt="" aria-hidden width={14} height={19} className="mt-0.5 h-[19px] w-auto opacity-60 dark:invert" />
            <span>
            Demostración cuantitativa. Etiquetas de origen: <b>Verificado</b> = dato contractual de la factura; <b>Estimado</b> = insumo de mercado editable, no conectado a un feed en vivo; <b>Simulado</b> = salida del modelo con semilla {model.seed}. No constituye recomendación de inversión. Las coberturas se ejecutan solo con contrapartes habilitadas y firma humana.
            </span>
          </footer>
        </div>
        <div className="xl:sticky xl:top-[68px] xl:h-[calc(100vh-88px)]">
          <ChatPanel spec={spec} onSpec={onSpec} />
        </div>
      </main>
      {annexOpen && (
        <div className="fixed inset-0 z-30 flex justify-end bg-slate-900/20" onClick={() => setAnnexOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Anexo matemático" className="h-full w-full max-w-[760px] overflow-y-auto border-l border-slate-200 bg-white p-6 dark:border-ink-800 dark:bg-ink-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Anexo Matemático Auditable</h2>
              <Button onClick={() => setAnnexOpen(false)}>Cerrar</Button>
            </div>
            <MathAnnex risk={risk} deal={deal} pricing={pricing} model={model} />
          </div>
        </div>
      )}
    </div>
  )
}

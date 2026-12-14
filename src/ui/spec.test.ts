import { describe, expect, test } from 'vitest'
import { interpret, presetSpec } from './spec'

const visible = (s: ReturnType<typeof presetSpec>) => s.panels.filter((p) => p.visible).map((p) => p.id)

describe('semantic intent engine', () => {
  const base = presetSpec('base', 'light')

  test('"solo CVaR y matriz de estrés compacto" keeps only kpis + stress, compact', () => {
    const r = interpret('muéstrame solo CVaR y matriz de estrés compacto', base)
    expect(visible(r.spec)).toEqual(['kpis', 'stress'])
    expect(r.spec.density).toBe('compact')
  })

  test('"oculta agentes y deja vista CFO" applies CFO preset', () => {
    const r = interpret('oculta agentes y deja vista CFO', base)
    expect(r.spec.audience).toBe('cfo')
    expect(visible(r.spec)).not.toContain('agents')
  })

  test('"agrega el grafo y las variables exógenas" shows agents and exo', () => {
    const cfo = presetSpec('cfo', 'light')
    const r = interpret('agrega el grafo y las variables exógenas', cfo)
    expect(visible(r.spec)).toEqual(expect.arrayContaining(['cfo', 'agents', 'exo']))
  })

  test('"resetea" restores base preset', () => {
    const r = interpret('resetea', presetSpec('cfo', 'dark'))
    expect(r.spec.preset).toBe('base')
    expect(r.spec.theme).toBe('dark')
  })

  test('english: "hide the api and show histogram"', () => {
    const r = interpret('hide the api and show histogram', base)
    expect(visible(r.spec)).not.toContain('api')
    expect(r.spec.chartMode).toBe('histogram')
  })

  test('unknown text leaves spec intact', () => {
    const r = interpret('hola qué tal', base)
    expect(r.understood).toBe(false)
    expect(r.spec.panels).toEqual(base.panels)
  })
})

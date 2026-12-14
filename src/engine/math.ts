/**
 * Núcleo numérico: RNG reproducible, normal acumulada, paridad cubierta de
 * tasas, Garman-Kohlhagen y estadísticos de cola (VaR / CVaR).
 */

export const DAY_COUNT = 360

/** PRNG mulberry32: determinista y reproducible por semilla. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Generador normal estándar (Box-Muller) sobre un PRNG uniforme. */
export function gaussian(rand: () => number): () => number {
  let spare: number | null = null
  return () => {
    if (spare !== null) {
      const s = spare
      spare = null
      return s
    }
    let u = 0
    while (u <= Number.EPSILON) u = rand()
    const v = rand()
    const r = Math.sqrt(-2 * Math.log(u))
    spare = r * Math.sin(2 * Math.PI * v)
    return r * Math.cos(2 * Math.PI * v)
  }
}

/** Φ(x): aproximación de Abramowitz-Stegun 26.2.17 (error < 7.5e-8). */
export function normCdf(x: number): number {
  if (x < -8) return 0
  if (x > 8) return 1
  const k = 1 / (1 + 0.2316419 * Math.abs(x))
  const poly =
    k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))))
  const pdf = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI)
  const tail = pdf * poly
  return x >= 0 ? 1 - tail : tail
}

export function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI)
}

/** Forward por Paridad Cubierta de Tasas (convención money-market ACT/360). */
export function coveredInterestForward(s0: number, rMxn: number, rUsd: number, days: number): number {
  const tau = days / DAY_COUNT
  return (s0 * (1 + rMxn * tau)) / (1 + rUsd * tau)
}

export interface GkInput {
  spot: number
  strike: number
  rDom: number // r_MXN (doméstica)
  rFor: number // r_USD (extranjera)
  sigma: number
  days: number
}

export interface GkResult {
  call: number
  put: number
  d1: number
  d2: number
  deltaCall: number
  deltaPut: number
  vega: number // MXN por USD por 1.00 de volatilidad
}

/** Garman-Kohlhagen (1983): Black-Scholes para divisas, capitalización continua. */
export function garmanKohlhagen({ spot, strike, rDom, rFor, sigma, days }: GkInput): GkResult {
  const t = Math.max(days, 1e-6) / 365
  const vol = Math.max(sigma, 1e-6)
  const sqrtT = Math.sqrt(t)
  const d1 = (Math.log(spot / strike) + (rDom - rFor + 0.5 * vol * vol) * t) / (vol * sqrtT)
  const d2 = d1 - vol * sqrtT
  const dfDom = Math.exp(-rDom * t)
  const dfFor = Math.exp(-rFor * t)
  const call = spot * dfFor * normCdf(d1) - strike * dfDom * normCdf(d2)
  const put = strike * dfDom * normCdf(-d2) - spot * dfFor * normCdf(-d1)
  return {
    call,
    put,
    d1,
    d2,
    deltaCall: dfFor * normCdf(d1),
    deltaPut: dfFor * (normCdf(d1) - 1),
    vega: spot * dfFor * normPdf(d1) * sqrtT,
  }
}

/** Bisección genérica sobre una función continua con cambio de signo en [lo, hi]. */
export function bisect(f: (x: number) => number, lo: number, hi: number, iters = 80): number {
  let a = lo
  let b = hi
  let fa = f(a)
  for (let i = 0; i < iters; i++) {
    const m = 0.5 * (a + b)
    const fm = f(m)
    if (fa * fm <= 0) {
      b = m
    } else {
      a = m
      fa = fm
    }
  }
  return 0.5 * (a + b)
}

/** Cuantil empírico con interpolación lineal (tipo 7). */
export function quantile(sorted: ArrayLike<number>, p: number): number {
  const n = sorted.length
  if (n === 0) return NaN
  const h = (n - 1) * p
  const lo = Math.floor(h)
  const hi = Math.min(lo + 1, n - 1)
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo])
}

export interface TailStats {
  mean: number
  var95: number
  var99: number
  cvar99: number
}

/** VaR y CVaR (Expected Shortfall) empíricos sobre pérdidas (positivo = pérdida). */
export function tailStats(losses: ArrayLike<number>): TailStats {
  const sorted = Float64Array.from(losses).sort()
  const n = sorted.length
  let sum = 0
  for (let i = 0; i < n; i++) sum += sorted[i]
  const start = Math.floor(0.99 * n)
  let tail = 0
  for (let i = start; i < n; i++) tail += sorted[i]
  return {
    mean: sum / n,
    var95: quantile(sorted, 0.95),
    var99: quantile(sorted, 0.99),
    cvar99: tail / Math.max(n - start, 1),
  }
}

export function mean(xs: ArrayLike<number>): number {
  let s = 0
  for (let i = 0; i < xs.length; i++) s += xs[i]
  return s / xs.length
}

/** Curtosis en exceso (momento 4 estandarizado − 3). */
export function excessKurtosis(xs: ArrayLike<number>): number {
  const m = mean(xs)
  let m2 = 0
  let m4 = 0
  for (let i = 0; i < xs.length; i++) {
    const d = xs[i] - m
    m2 += d * d
    m4 += d * d * d * d
  }
  m2 /= xs.length
  m4 /= xs.length
  return m4 / (m2 * m2) - 3
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))

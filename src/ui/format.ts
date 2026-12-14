/** Formateadores numéricos (es-MX, tabular). */
const mxn0 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 })
const num2 = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num4 = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 4, maximumFractionDigits: 4 })

export const fmtMxn = (x: number): string => `${x < 0 ? '−' : ''}$${mxn0.format(Math.abs(x))}`
export const fmtSignedMxn = (x: number): string => `${x > 0 ? '+' : x < 0 ? '−' : ''}$${mxn0.format(Math.abs(x))}`
export const fmtUsd = (x: number): string => `USD ${mxn0.format(x)}`
export const fmt2 = (x: number): string => num2.format(x)
export const fmt4 = (x: number): string => num4.format(x)
export const fmtPct = (x: number, d = 2): string => `${(x * 100).toFixed(d)}%`
export const fmtK = (x: number): string => {
  const a = Math.abs(x)
  const s = x < 0 ? '−' : ''
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(2)}M`
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(0)}k`
  return `${s}${a.toFixed(0)}`
}

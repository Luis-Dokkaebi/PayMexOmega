# PayMexOmega · Pay Mex Risk (impulsado por Kiilonova)

Demo interactiva de riesgo cambiario para la factura `#EX-2026-89` (corredor México–China, USD 250,000, 60 días, S₀ = 19.00 MXN/USD).
React + Tailwind, autocontenida; todos los cálculos corren en el navegador.

## Motor cuantitativo (`src/engine`)

| Módulo | Contenido |
|---|---|
| `math.ts` | PRNG con semilla, Φ(x), forward por paridad cubierta de tasas, Garman-Kohlhagen, VaR/CVaR empíricos |
| `montecarlo.ts` | rough Bergomi (kernel de Volterra, Hurst H) + HMM calma/estrés + saltos; benchmark GBM |
| `strategies.ts` | 5 estrategias (sin cobertura, forward, opción, collar costo cero, factoraje), escenarios 16.50 / 21.50 |
| `hedging.ts` | Deep hedging Delta-Vega por búsqueda de política CEM, frontera media-CVaR fuera de muestra |
| `forecast.ts` | Pronóstico con exógenas (cabeza TimeXer) + Adaptive Conformal Inference |
| `exo.ts` | Vector exógeno x_exo ∈ [−1, 1], atención softmax, decaimiento |
| `agents.ts` | Tríada MASS: parser de factura, ΔCVaR, Brier, optimizador por gradiente |
| `apiheal.ts` | Self-healing de contrato API: inferencia de adaptador, diff LCS, regresión |

Interfaz (`src/ui`, `src/components`): JSON UI Spec declarativo con intérprete de intención ES/EN, 4 presets, bitácora con cadena SHA-256.

Etiquetas de origen: **Verificado** (contractual), **Estimado** (insumo de mercado editable, sin feed en vivo), **Simulado** (salida del modelo).

## Desarrollo

```bash
npm install
npm run dev      # servidor local
npm test         # pruebas unitarias (vitest)
npm run build    # build de producción en dist/
```

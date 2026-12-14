import katex from 'katex'
import 'katex/dist/katex.min.css'
import type { Risk } from '../ui/useRisk'
import type { DealParams, PricingParams } from '../engine/strategies'
import type { ModelParams } from '../engine/scenario'
import { GAMMA, ALPHA } from '../engine/forecast'

/**
 * Las cadenas TeX son constantes del código o números formateados por nosotros:
 * nunca texto del usuario. KaTeX las escapa al renderizar (trust: false).
 */
function Tex({ tex, block = false }: { tex: string; block?: boolean }) {
  const html = katex.renderToString(tex, { displayMode: block, throwOnError: false, trust: false, output: 'html' })
  return <span className={block ? 'block overflow-x-auto py-1' : ''} dangerouslySetInnerHTML={{ __html: html }} />
}

const n = (x: number, d = 4) => x.toFixed(d)

interface Props {
  risk: Risk
  deal: DealParams
  pricing: PricingParams
  model: ModelParams
}

export function MathAnnex({ risk, deal, pricing, model }: Props) {
  const q = risk.ev.quote
  const tau = deal.days / 360
  const sections: { title: string; body: JSX.Element }[] = [
    {
      title: '1 · Forward por Paridad Cubierta de Tasas',
      body: (
        <>
          <Tex block tex={String.raw`F_{0,T}=S_0\,\frac{1+r_{\text{MXN}}\,T/360}{1+r_{\text{USD}}\,T/360}=${n(deal.s0)}\cdot\frac{1+${n(pricing.rMxn)}\cdot${n(tau)}}{1+${n(pricing.rUsd)}\cdot${n(tau)}}=\mathbf{${n(q.forward)}}`} />
        </>
      ),
    },
    {
      title: '2 · Garman-Kohlhagen (opción FX) y collar costo cero',
      body: (
        <>
          <Tex block tex={String.raw`P=K e^{-r_d T}\Phi(-d_2)-S_0 e^{-r_f T}\Phi(-d_1),\quad C=S_0 e^{-r_f T}\Phi(d_1)-K e^{-r_d T}\Phi(d_2)`} />
          <Tex block tex={String.raw`d_{1,2}=\frac{\ln(S_0/K)+(r_d-r_f\pm\tfrac12\sigma^2)T}{\sigma\sqrt T},\qquad \sigma(K)=\sigma_{\text{ATM}}+\tfrac12\,RR_{25}\,\operatorname{clip}\!\Big(\tfrac{\ln(K/F)}{0.674\,\sigma\sqrt T},\pm1.5\Big)`} />
          <Tex block tex={String.raw`K_p=${n(q.strikeProtect)},\ \sigma(K_p)=${n(q.sigmaProtect * 100, 2)}\%\Rightarrow \text{prima}=${n(q.premiumProtect)}\ \text{MXN/USD};\quad K_c:\ C(K_c)=P(K_p)\Rightarrow K_c=${n(q.strikeCap)}`} />
        </>
      ),
    },
    {
      title: '3 · Volatilidad rugosa (rough Bergomi) + HMM + saltos',
      body: (
        <>
          <Tex block tex={String.raw`v_t=\xi_0\,m(Z_t)\exp\!\Big(\eta W^H_t-\tfrac12\eta^2\operatorname{Var}[W^H_t]\Big),\quad W^H_t=\sqrt{2H}\!\int_0^t (t-s)^{H-\frac12}dW_s`} />
          <Tex block tex={String.raw`d\ln S_t=\big(\mu-\tfrac12 v_t-\lambda_{Z}\kappa_{Z}\big)dt+\sqrt{v_t}\big(\rho\,dW_t+\sqrt{1-\rho^2}\,dW^\perp_t\big)+J\,dN_t,\quad \rho=\tanh(RR_{25}/2.2)=${n(risk.mc.rho, 3)}`} />
          <Tex block tex={String.raw`H=${n(model.hurst, 2)},\ \eta=${n(model.eta, 2)},\ N=${risk.mc.terminal.length},\ \text{curtosis exceso: rough}=${n(risk.mc.kurtRough, 2)}\ \text{vs GBM}=${n(risk.mc.kurtGbm, 2)}`} />
          <p className="text-[11px] text-slate-500">Kernel de Volterra integrado por intervalo (esquema de Riemann ponderado, cf. esquema híbrido de Bennedsen-Lunde-Pakkanen); compensador con la varianza exacta del esquema discreto.</p>
        </>
      ),
    },
    {
      title: '4 · VaR y CVaR empíricos',
      body: <Tex block tex={String.raw`\text{VaR}_{95}=\hat q_{0.95}(L),\qquad \text{CVaR}_{99}=\frac{1}{\lceil 0.01N\rceil}\sum_{L_{(i)}\ge \hat q_{0.99}} L_{(i)},\qquad L=\text{presupuesto}-V_T`} />,
    },
    {
      title: '5 · Deep Hedging Delta-Vega (CEM)',
      body: (
        <>
          <Tex block tex={String.raw`h_t=\operatorname{clip}\big(\theta_0+\theta_1 a_t+\theta_2 u_t+\theta_3 t/T,\,0,1\big),\ a_t=-\operatorname{sgn}\frac{\ln(F_t/F_0)}{\sigma\sqrt T},\ u_t=\sqrt{v_t/v_0}-1`} />
          <Tex block tex={String.raw`\min_\theta\ \mathbb E[L_\theta]+\lambda\,\text{CVaR}_{99}(L_\theta),\quad L_\theta \text{ neto de } \sum |\Delta h|\,N S_t\,\kappa_0(1+2u_t^+)`} />
          {risk.hedge && <Tex block tex={String.raw`\theta^*=(${risk.hedge.theta.map((t) => n(t, 3)).join(',')}),\ \Delta\text{CVaR}_{\text{OOS}}=${n(risk.hedge.deltaCvar * 100, 2)}\%`} />}
        </>
      ),
    },
    {
      title: '6 · TimeXer (exógenas) + Adaptive Conformal Inference',
      body: (
        <>
          <Tex block tex={String.raw`\hat y_t=\phi\,y_{t-1}+\kappa\sum_i\beta_i x_i(t),\quad \beta=\operatorname{softmax}(\ell),\quad x_i^{\text{eff}}=x_i\,e^{-\ln 2\cdot \text{edad}/t_{1/2}}`} />
          <Tex block tex={String.raw`\alpha_{t+1}=\alpha_t+\gamma(\alpha-\mathbb 1\{s_t>q_t\}),\ \gamma=${GAMMA},\ \alpha=${ALPHA},\ \text{cobertura ACI}=${n(risk.fc.coverageAci * 100, 1)}\%`} />
        </>
      ),
    },
    {
      title: '7 · MASS: Optimizador sobre Brier',
      body: <Tex block tex={String.raw`\text{BS}=\frac1T\sum_t (p_t-y_t)^2,\ p_t=\sigma(b+w^\top x_t),\ w\leftarrow w-\eta\nabla_w \text{BS},\ \ell_i=\ln|w_i|\Rightarrow\beta_i=|w_i|/\textstyle\sum|w_j|`} />,
    },
  ]
  return (
    <div className="space-y-5 text-[12px] text-slate-700 dark:text-slate-300">
      {sections.map((s) => (
        <section key={s.title}>
          <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">{s.title}</h3>
          {s.body}
        </section>
      ))}
      <section>
        <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Referencias</h3>
        <ol className="list-decimal space-y-1 pl-5 text-[11.5px] text-slate-600 dark:text-slate-400">
          <li>arXiv:2611.32790v1 (2026). Delta-Vega Hedging with Deep Reinforcement Learning (incl. Cohen, Reisinger &amp; Wang, Hedging Option Books Using Neural-SDEs).</li>
          <li>Wang, Y. et al. (2024). TimeXer: Empowering Transformers for Time Series Forecasting with Exogenous Variables. NeurIPS.</li>
          <li>arXiv:2612.01737 (2026). One Forecast, One World: Adaptive Evidence Reasoning for Context-Aware Time Series Forecasting.</li>
          <li>Gibbs, I. &amp; Candès, E. (2021/2024). Adaptive Conformal Inference Under Distribution Shift.</li>
          <li>Lee, H. et al. (2026). Recursive Self-Improvement through Multi-Agent Self-Supervision (MASS). Sakana AI / arXiv:2610.12176.</li>
          <li>International Monetary Fund (2024). Mexico: 2024 Article IV Consultation.</li>
          <li>Monex Grupo Financiero (2026). USMCA Review and Electoral Factor in the U.S. — Economic Note (USD/MXN Scenarios).</li>
          <li>Garman, M. &amp; Kohlhagen, S. (1983). Foreign Currency Option Values. JIMF. · Bayer, Friz &amp; Gatheral (2016). Pricing under rough volatility. Quant. Finance.</li>
        </ol>
        <p className="mt-2 text-[10.5px] text-slate-400">Las referencias 1, 3 y 5 se citan tal como fueron provistas en el brief del caso; verificar identificadores antes de uso externo.</p>
      </section>
    </div>
  )
}

import { useState } from 'react'
import { ALPHA_MAX, ALPHA_MIN, FORECAST_MAX_RATIO, FORECAST_MIN_RATIO, availableProducts, resetAdaptation, setAlpha } from '../engine/engine'
import type { GameState } from '../engine/types'
import { act } from '../store'
import { num, pname } from './format'

export function AdaptationTab({ game, storeId }: { game: GameState; storeId: string }) {
  const a = game.adaptation
  const [confirm, setConfirm] = useState(false)
  const [focus, setFocus] = useState('water')
  const products = availableProducts(game)
  const cells = products.map((p) => ({ p, c: a.forecast[storeId][p.id] }))
  const hist = a.history.filter((h) => h.storeId === storeId && h.productId === focus).slice(-40)
  const recent = a.history.filter((h) => h.storeId === storeId).slice(-12).reverse()

  return (
    <div className="tab-body">
      <p className="lead">
        Система прогнозирует спрос на каждый товар в каждой точке. Сначала она знает только оценку из справочника поставщика, а настоящий спрос в точке
        другой: место, выходные, мода на товар и ваши цены. Каждый вечер прогноз сдвигается к тому, сколько штук <b>спросили</b> за день (продано +
        не хватило). Прогноз влияет на будущие автозаказы и подсказки в «Товарах», но проведённые операции не меняет.
      </p>

      <div className="adapt-controls card">
        <label className="alpha">
          <span>
            Скорость обучения α = <b>{num(a.alpha, 2)}</b>
          </span>
          <input type="range" min={ALPHA_MIN} max={ALPHA_MAX} step={0.05} value={a.alpha} onChange={(e) => act((g) => setAlpha(g, Number(e.target.value)), { quiet: true })} />
          <span className="muted small">
            новый прогноз = старый + α × (спрос дня − старый). Больше α — быстрее реагирует, но сильнее дёргается от случайных дней.
          </span>
        </label>
        <div className="reset-box">
          <div className="small muted">
            Сбросов: {a.resets}
            {a.lastResetDay ? `, последний в день ${a.lastResetDay}` : ''}. Хранится в IndexedDB вместе с игрой.
          </div>
          {confirm ? (
            <div className="row-actions">
              <span className="small">Вернуть все прогнозы к справочным и α = 0,3?</span>
              <button
                className="btn danger"
                onClick={() => {
                  act((g) => resetAdaptation(g))
                  setConfirm(false)
                }}
              >
                Да, сбросить
              </button>
              <button className="btn ghost" onClick={() => setConfirm(false)}>
                Нет
              </button>
            </div>
          ) : (
            <button className="btn" onClick={() => setConfirm(true)}>
              Сбросить адаптацию
            </button>
          )}
        </div>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Товар</th>
              <th className="r">По справочнику</th>
              <th className="r">Сейчас</th>
              <th>Сдвиг</th>
              <th className="r">Дней данных</th>
              <th className="r">Последний спрос</th>
            </tr>
          </thead>
          <tbody>
            {cells.map(({ p, c }) => {
              const ratio = c.value / c.initial
              return (
                <tr key={p.id} className={`clickable ${focus === p.id ? 'selected' : ''}`} onClick={() => setFocus(p.id)}>
                  <td data-label="Товар">
                    <span className="swatch" style={{ background: p.color }} />
                    {p.name}
                  </td>
                  <td data-label="По справочнику" className="r">{num(c.initial)}</td>
                  <td data-label="Сейчас" className="r">
                    <b>{num(c.value)}</b>
                  </td>
                  <td data-label="Сдвиг">
                    <span className="shift">
                      <span className={`shift-bar ${ratio >= 1 ? 'up' : 'down'}`} style={{ width: `${Math.min(100, Math.abs(ratio - 1) * 100)}%` }} />
                    </span>
                    <span className={ratio >= 1 ? 'pos' : 'neg'}>
                      {ratio >= 1 ? '+' : '−'}
                      {Math.round(Math.abs(ratio - 1) * 100)}%
                    </span>
                  </td>
                  <td data-label="Дней данных" className="r">{c.samples}</td>
                  <td data-label="Последний спрос" className="r">{c.lastObserved ?? '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <section className="card">
        <h3>{pname(focus)}: спрос по дням и прогноз</h3>
        <ForecastChart points={hist} initial={a.forecast[storeId][focus]?.initial ?? 0} />
      </section>

      <section className="card">
        <h3>Последние изменения</h3>
        {recent.length === 0 ? (
          <p className="muted">Изменений пока нет — прогноз обновится при закрытии дня.</p>
        ) : (
          <ul className="changes">
            {recent.map((h, i) => (
              <li key={i}>
                день {h.day} · {pname(h.productId)}: спросили {h.observed} шт. → прогноз {num(h.before)} → <b>{num(h.after)}</b>
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">
          Ограничения: прогноз держится в пределах от {FORECAST_MIN_RATIO * 100}% до {FORECAST_MAX_RATIO * 100}% справочной оценки, чтобы один странный
          день не обнулил закупки. При переезде ларька в магазин прогноз масштабируется на новый поток покупателей, накопленный сдвиг сохраняется.
        </p>
      </section>
    </div>
  )
}

function ForecastChart({ points, initial }: { points: { day: number; observed: number; after: number }[]; initial: number }) {
  if (points.length < 2) return <p className="muted small">Нужно хотя бы два закрытых дня.</p>
  const W = 1100
  const H = 230
  const pad = 30
  const max = Math.max(1, initial, ...points.map((p) => Math.max(p.observed, p.after)))
  const x = (i: number) => pad + (i / (points.length - 1)) * (W - pad * 2)
  const y = (v: number) => H - pad - (v / max) * (H - pad * 1.6)
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Спрос и прогноз по дням">
        <line x1={pad} x2={W - pad} y1={y(initial)} y2={y(initial)} stroke="#b9ae98" strokeDasharray="5 4" />
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.observed)} r="3.5" fill="#c99a2e">
            <title>{`День ${p.day}: спросили ${p.observed}, прогноз стал ${p.after}`}</title>
          </circle>
        ))}
        <polyline fill="none" stroke="#2e6b4a" strokeWidth="2.5" points={points.map((p, i) => `${x(i)},${y(p.after)}`).join(' ')} />
        <text x={pad} y={H - 8} className="chart-label">
          день {points[0].day}
        </text>
        <text x={W - pad} y={H - 8} textAnchor="end" className="chart-label">
          день {points[points.length - 1].day}
        </text>
        <text x={W - pad} y={y(initial) - 5} textAnchor="end" className="chart-label">
          справочник {num(initial)}
        </text>
      </svg>
      <figcaption>
        <span className="legend dot" /> спрос за день <span className="legend line" /> прогноз после обновления <span className="legend dash" /> оценка
        справочника
      </figcaption>
    </figure>
  )
}

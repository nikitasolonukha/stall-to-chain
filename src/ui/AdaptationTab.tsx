import { useState } from 'react'
import { ALPHA_MAX, ALPHA_MIN, FORECAST_MAX_RATIO, FORECAST_MIN_RATIO, availableProducts, resetAdaptation, setAlpha } from '../engine/engine'
import type { GameState } from '../engine/types'
import { ProductIcon, UiIcon } from '../game/icons'
import { act } from '../store'
import { num, pname } from './format'
import { Advisor } from './kit'

export function AdaptationTab({ game, storeId }: { game: GameState; storeId: string }) {
  const a = game.adaptation
  const [confirm, setConfirm] = useState(false)
  const [focus, setFocus] = useState('water')
  const products = availableProducts(game)
  const hist = a.history.filter((h) => h.storeId === storeId && h.productId === focus).slice(-40)
  const recent = a.history.filter((h) => h.storeId === storeId).slice(-12).reverse()
  const learned = products.filter((p) => a.forecast[storeId][p.id].samples > 0).length

  return (
    <div className="tab-body">
      <Advisor id="adapt" title="Помощник учится на ваших продажах">
        Сначала помощник знает только оценку поставщика: «воды берут штук 26 в день». А у вашей точки спрос свой: место, выходные, мода, ваши цены.
        Каждый вечер он смотрит, сколько штук спросили (продано + не хватило), и сдвигает прогноз. По прогнозу работают роботы «Умный» и кнопка
        «Заполнить под прогноз».
      </Advisor>

      <div className="brain-bar">
        <div className="brain-level">
          <UiIcon name="brain" size={44} />
          <div>
            <b>
              Изучено товаров: {learned} из {products.length}
            </b>
            <span className="small muted">
              сбросов {a.resets}
              {a.lastResetDay ? `, последний в день ${a.lastResetDay}` : ''} · хранится вместе с игрой
            </span>
          </div>
        </div>
        <label className="alpha">
          <span>
            Скорость обучения α = <b>{num(a.alpha, 2)}</b>
          </span>
          <span className="alpha-track">
            <span className="small">плавно</span>
            <input type="range" min={ALPHA_MIN} max={ALPHA_MAX} step={0.05} value={a.alpha} onChange={(e) => act((g) => setAlpha(g, Number(e.target.value)), { quiet: true })} aria-label="Скорость обучения" />
            <span className="small">резко</span>
          </span>
          <span className="small muted">новый прогноз = старый + α × (спрос дня − старый)</span>
        </label>
        <div className="reset-box">
          {confirm ? (
            <div className="row-actions">
              <span className="small">Забыть всё выученное и вернуть α = 0,3?</span>
              <button
                className="gbtn red"
                onClick={() => {
                  act((g) => resetAdaptation(g))
                  setConfirm(false)
                }}
              >
                Да, сбросить
              </button>
              <button className="gbtn" onClick={() => setConfirm(false)}>
                Нет
              </button>
            </div>
          ) : (
            <button className="gbtn" onClick={() => setConfirm(true)}>
              <UiIcon name="restart" size={20} /> Сбросить адаптацию
            </button>
          )}
        </div>
      </div>

      <div className="fcards">
        {products.map((p) => {
          const c = a.forecast[storeId][p.id]
          const ratio = c.value / c.initial
          const pct = Math.round((ratio - 1) * 100)
          const pts = a.history.filter((h) => h.storeId === storeId && h.productId === p.id).slice(-14)
          return (
            <button key={p.id} className={`fcard ${focus === p.id ? 'on' : ''}`} onClick={() => setFocus(p.id)} aria-pressed={focus === p.id}>
              <span className="fcard-top">
                <ProductIcon id={p.id} size={40} />
                <span className="fcard-name">
                  <b>{p.name}</b>
                  <span className="small muted">{c.samples ? `${c.samples} дн. данных` : 'ещё не торговали'}</span>
                </span>
                <span className={`shift-badge ${pct > 0 ? 'up' : pct < 0 ? 'down' : ''}`}>
                  {pct !== 0 && <UiIcon name={pct > 0 ? 'up' : 'down'} size={16} />}
                  {pct > 0 ? '+' : ''}
                  {pct}%
                </span>
              </span>
              <span className="fcard-nums">
                <span>
                  <span className="small muted">поставщик</span>
                  <b>{num(c.initial)}</b>
                </span>
                <span className="arrow">→</span>
                <span>
                  <span className="small muted">помощник, шт./день</span>
                  <b className="big">{num(c.value)}</b>
                </span>
              </span>
              <Spark points={pts} />
            </button>
          )
        })}
      </div>

      <section className="card">
        <h3 className="with-icon">
          <ProductIcon id={focus} size={28} /> {pname(focus)}: спрос по дням и прогноз
        </h3>
        <ForecastChart points={hist} initial={a.forecast[storeId][focus]?.initial ?? 0} />
      </section>

      <section>
        <h3 className="sec-title">Чему научился за последние дни</h3>
        {recent.length === 0 ? (
          <p className="empty">Пока нечему — прогноз обновится, когда закончится день.</p>
        ) : (
          <div className="feed">
            {recent.map((h, i) => (
              <div key={i} className="feed-item">
                <span className="feed-icon">
                  <UiIcon name={h.after >= h.before ? 'up' : 'down'} size={22} />
                </span>
                <ProductIcon id={h.productId} size={28} />
                <div className="feed-text">
                  <b>
                    {pname(h.productId)}: {num(h.before)} → {num(h.after)}
                  </b>
                  <span className="small muted">
                    день {h.day} · спросили {h.observed} шт.
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="muted small">
          Ограничения: прогноз держится в пределах от {FORECAST_MIN_RATIO * 100}% до {FORECAST_MAX_RATIO * 100}% оценки поставщика, чтобы один странный
          день не обнулил закупки. Когда ларёк становится магазином, прогноз умножается на новый поток покупателей, выученный сдвиг сохраняется.
        </p>
      </section>
    </div>
  )
}

function Spark({ points }: { points: { observed: number; after: number }[] }) {
  if (points.length < 2) return <span className="spark empty small muted">график после двух дней</span>
  const W = 160
  const H = 36
  const max = Math.max(1, ...points.map((p) => Math.max(p.observed, p.after)))
  const x = (i: number) => 3 + (i / (points.length - 1)) * (W - 6)
  const y = (v: number) => H - 3 - (v / max) * (H - 6)
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} aria-hidden>
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.observed)} r="2.2" fill="#c99a2e" />
      ))}
      <polyline fill="none" stroke="#23773d" strokeWidth="2.5" strokeLinejoin="round" points={points.map((p, i) => `${x(i)},${y(p.after)}`).join(' ')} />
    </svg>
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
          <circle key={i} cx={x(i)} cy={y(p.observed)} r="5" fill="#f5c430" stroke="#3b2a1a" strokeWidth="1.5">
            <title>{`День ${p.day}: спросили ${p.observed}, прогноз стал ${p.after}`}</title>
          </circle>
        ))}
        <polyline fill="none" stroke="#23773d" strokeWidth="3" strokeLinejoin="round" points={points.map((p, i) => `${x(i)},${y(p.after)}`).join(' ')} />
        <text x={pad} y={H - 8} className="chart-label">
          день {points[0].day}
        </text>
        <text x={W - pad} y={H - 8} textAnchor="end" className="chart-label">
          день {points[points.length - 1].day}
        </text>
        <text x={W - pad} y={y(initial) - 5} textAnchor="end" className="chart-label">
          поставщик {num(initial)}
        </text>
      </svg>
      <figcaption>
        <span className="legend dot" /> спрос за день <span className="legend line" /> прогноз помощника <span className="legend dash" /> оценка поставщика
      </figcaption>
    </figure>
  )
}

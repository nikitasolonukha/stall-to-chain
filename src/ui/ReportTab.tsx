import { useMemo, useState } from 'react'
import { dailySeries, reconcile, summarize } from '../engine/reports'
import type { GameState } from '../engine/types'
import { UiIcon } from '../game/icons'
import { rub } from './format'
import { Advisor, Chips, Tile } from './kit'

type Range = 'all' | '7' | 'today' | 'custom'

export function ReportTab({ game, rev }: { game: GameState; rev: number }) {
  const [storeId, setStoreId] = useState('all')
  const [range, setRange] = useState<Range>('all')
  const [from, setFrom] = useState(1)
  const [to, setTo] = useState(game.day)

  const period = useMemo(() => {
    if (range === 'today') return { fromDay: game.day, toDay: game.day }
    if (range === '7') return { fromDay: Math.max(1, game.day - 7), toDay: game.day - 1 }
    // перевёрнутый период («с 500 по 3») меняем местами, а не показываем нули
    if (range === 'custom') return { fromDay: Math.min(from, to), toDay: Math.max(from, to) }
    return { fromDay: 1, toDay: game.day }
  }, [range, from, to, game.day])

  const s = useMemo(() => summarize(game.ops, { ...period, storeId }, game.archive), [rev, period, storeId]) // eslint-disable-line react-hooks/exhaustive-deps
  const checks = useMemo(() => reconcile(game), [rev]) // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => dailySeries(game, storeId).filter((p) => p.day >= period.fromDay && p.day <= period.toDay), [rev, storeId, period]) // eslint-disable-line react-hooks/exhaustive-deps
  const perStore = useMemo(
    () => game.stores.map((st) => ({ st, s: summarize(game.ops, { ...period, storeId: st.id }, game.archive) })),
    [rev, period], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const allChecks = [
    ...checks,
    // проверка не по формуле, а по разным источникам: результат из журнала против кассы и кошелька из состояния игры
    ...(period.fromDay <= 1 && period.toDay >= game.day && storeId === 'all'
      ? [
          {
            label: 'Результат за всё время = касса − стартовые деньги + забрал владелец − вложил − долг',
            expected: rub(game.cash - game.initialCash + s.withdrawals - s.deposits - game.loan),
            actual: rub(s.result),
            ok: Math.abs(game.cash - game.initialCash + s.withdrawals - s.deposits - game.loan - s.result) < 1e-6,
          },
        ]
      : [
          {
            label: 'Результат за период = движение денег + вывод владельцу − вложения из кармана − кредит',
            expected: rub(s.netCash + s.withdrawals - s.deposits - s.loanNet),
            actual: rub(s.result),
            ok: s.netCash + s.withdrawals - s.deposits - s.loanNet === s.result,
          },
        ]),
  ]
  const allOk = allChecks.every((c) => c.ok)

  const income = s.revenue
  const spent = s.purchases + s.opex + s.investments
  const scale = Math.max(1, income, spent)

  return (
    <div className="tab-body">
      <Advisor id="report" title="Сколько заработали">
        Сверху итог за выбранный период: сколько пришло, сколько ушло и что осталось. Ниже — сверка: игра заново пересчитывает кассу и полки по журналу
        записей и ставит печать «сходится», если ни одна копейка не потерялась.
      </Advisor>

      <div className="filter-bar">
        <Chips
          label="Период"
          value={range}
          onChange={setRange}
          options={[
            { value: 'all', label: 'Всё время' },
            { value: '7', label: '7 дней' },
            { value: 'today', label: 'Сегодня' },
            { value: 'custom', label: 'Свой период' },
          ]}
        />
        {range === 'custom' && (
          <label className="day-range">
            дни с
            <input type="number" min={1} value={from} onChange={(e) => setFrom(Number(e.target.value) || 1)} aria-label="С дня" />
            по
            <input type="number" min={1} value={to} onChange={(e) => setTo(Number(e.target.value) || 1)} aria-label="По день" />
          </label>
        )}
        {game.stores.length > 1 && (
          <Chips label="Магазин" value={storeId} onChange={setStoreId} options={[{ value: 'all', label: 'Вся компания' }, ...game.stores.map((st) => ({ value: st.id, label: st.name }))]} />
        )}
        <span className="small muted">
          дни {period.fromDay}–{period.toDay} · записей {s.opsCount.toLocaleString('ru-RU')}
        </span>
      </div>

      <div className="scoreboard">
        <div className={`score-hero ${s.result >= 0 ? 'pos' : 'neg'}`}>
          <UiIcon name={s.result >= 0 ? 'star' : 'sad'} size={46} />
          <div>
            <span>Результат периода</span>
            <b>
              {s.result >= 0 ? '+' : ''}
              {rub(s.result)}
            </b>
            <span className="small">выручка − закупки − расходы − вложения</span>
          </div>
        </div>
        <div className="flow">
          <div className="flow-row">
            <span className="flow-label">
              <UiIcon name="up" size={20} /> Пришло
            </span>
            <span className="flow-bar">
              <span className="in" style={{ width: `${(income / scale) * 100}%` }} />
            </span>
            <b className="pos">{rub(income)}</b>
          </div>
          <div className="flow-row">
            <span className="flow-label">
              <UiIcon name="down" size={20} /> Ушло
            </span>
            <span className="flow-bar">
              <span className="buy" style={{ width: `${(s.purchases / scale) * 100}%` }} title={`закупки ${rub(s.purchases)}`} />
              <span className="opex" style={{ width: `${(s.opex / scale) * 100}%` }} title={`расходы ${rub(s.opex)}`} />
              <span className="inv" style={{ width: `${(s.investments / scale) * 100}%` }} title={`вложения ${rub(s.investments)}`} />
            </span>
            <b className="neg">{rub(spent)}</b>
          </div>
          <div className="flow-legend small">
            <span>
              <i className="buy" /> закупки
            </span>
            <span>
              <i className="opex" /> аренда, зарплата, доставка
            </span>
            <span>
              <i className="inv" /> вложения в рост
            </span>
          </div>
        </div>
      </div>

      <div className="tiles">
        <Tile icon={<UiIcon name="bag" size={32} />} label="Выручка" value={rub(s.revenue)} hint={`${s.salesCount} продаж, ${s.unitsSold} шт.`} />
        <Tile icon={<UiIcon name="truck" size={32} />} label="Закупки" value={rub(s.purchases)} hint={`пришло ${s.unitsReceived} шт.`} />
        <Tile icon={<UiIcon name="store" size={32} />} label="Операционные расходы" value={rub(s.opex)} hint={`аренда ${rub(s.expenses.rent)}, зарплата ${rub(s.expenses.salary)}, доставка ${rub(s.expenses.delivery)}`} />
        <Tile icon={<UiIcon name="flag" size={32} />} label="Вложения в рост" value={rub(s.investments)} hint={`ремонт ${rub(s.expenses.upgrade)}, точки ${rub(s.expenses.open_store)}`} />
        <Tile icon={<UiIcon name="chart" size={32} />} label="Валовая прибыль" value={rub(s.gross)} tone={s.gross >= 0 ? 'pos' : 'neg'} hint={s.revenue ? `себестоимость ${rub(s.cogs)}, маржа ${Math.round((s.gross / s.revenue) * 100)}%` : `себестоимость ${rub(s.cogs)}`} />
        <Tile icon={<UiIcon name="piggy" size={32} />} label="Забрал владелец" value={rub(s.withdrawals)} hint="не расход бизнеса, учтено отдельно" />
        {s.deposits > 0 && <Tile icon={<UiIcon name="piggy" size={32} />} label="Вложил из кармана" value={rub(s.deposits)} hint="не выручка: деньги владельца вернулись в кассу" />}
        {(s.loanNet !== 0 || game.loan > 0) && (
          <Tile icon={<UiIcon name="coin" size={32} />} label="Кредит за период" value={rub(s.loanNet)} hint={`взято минус погашено, не выручка; проценты ${rub(s.expenses.interest)} в расходах; долг сейчас ${rub(game.loan)}`} />
        )}
        <Tile icon={<UiIcon name="sad" size={32} />} label="Упущено" value={`${s.unitsMissed} шт.`} tone={s.unitsMissed ? 'neg' : undefined} hint={`${s.missedCount} покупателей ушли ни с чем`} />
      </div>

      <Chart series={series} />

      <section>
        <h3 className="sec-title">
          Сверка с журналом {allOk ? <span className="pill good">всё сходится</span> : <span className="pill bad">есть расхождения</span>}
        </h3>
        <div className="stamps">
          {allChecks.map((c) => (
            <div key={c.label} className={`stamp-card ${c.ok ? 'ok' : 'bad'}`}>
              <UiIcon name={c.ok ? 'check' : 'cross'} size={34} />
              <div className="stamp-text">
                <b>{c.label}</b>
                <span className="small muted">
                  по журналу {c.expected} · в игре {c.actual}
                </span>
              </div>
              <span className="stamp">{c.ok ? 'сходится' : 'расхождение'}</span>
            </div>
          ))}
        </div>
      </section>

      <details className="explain">
        <summary>Как считается результат</summary>
        <p>
          <b>Результат периода</b> считается денежным методом: всё, что пришло от продаж, минус всё, что ушло на закупки, аренду, зарплату, доставку и
          расширение, а также проценты по кредиту. Деньги, которые игрок забрал себе или вложил из кармана, и само тело кредита сюда не входят — это не
          доход и не трата бизнеса. Поэтому за всё время верно: касса − стартовые 5 000 ₽ + забрал владелец − вложил из кармана − долг по кредиту = результат.
        </p>
        <p>
          <b>Валовая прибыль</b> — выручка минус себестоимость именно проданного товара (по средней цене закупки на момент продажи). Она не зависит
          от того, сколько товара лежит на складе, и годится для оценки наценки.
        </p>
      </details>

      {game.stores.length > 1 && (
        <section>
          <h3 className="sec-title">Сравнение точек</h3>
          <div className="podium">
            {[...perStore]
              .sort((a, b) => b.s.result - a.s.result)
              .map(({ st, s: x }, i) => {
                const max = Math.max(1, ...perStore.map((p) => Math.abs(p.s.revenue)))
                return (
                  <div key={st.id} className="podium-row">
                    <span className={`place p${i + 1}`}>{i + 1}</span>
                    <span className="podium-name">
                      <b>{st.name}</b>
                      <span className="small muted">
                        выручка {rub(x.revenue)} · валовая {rub(x.gross)} · расходы {rub(x.opex + x.investments)} · упущено {x.unitsMissed} шт.
                      </span>
                    </span>
                    <span className="flow-bar">
                      <span className="in" style={{ width: `${(x.revenue / max) * 100}%` }} />
                    </span>
                    <b className={x.result >= 0 ? 'pos' : 'neg'}>{rub(x.result)}</b>
                  </div>
                )
              })}
          </div>
          <p className="muted small">Открытие новой точки и вывод денег владельцу не привязаны к магазину и видны только в отчёте по всей компании.</p>
        </section>
      )}
    </div>
  )
}

function Chart({ series }: { series: { day: number; revenue: number; result: number }[] }) {
  if (series.length < 2) return <div className="chart-empty muted small">График появится, когда пройдёт хотя бы два дня.</div>
  const W = 1100
  const H = 220
  const pad = 28
  const max = Math.max(1, ...series.map((p) => Math.max(p.revenue, p.result)))
  const min = Math.min(0, ...series.map((p) => p.result))
  const y = (v: number) => H - pad - ((v - min) / (max - min)) * (H - pad * 1.6)
  const bw = (W - pad * 2) / series.length
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Выручка и результат по дням">
        <line x1={pad} x2={W - pad} y1={y(0)} y2={y(0)} stroke="#b9ae98" />
        {series.map((p, i) => (
          <g key={p.day}>
            <title>{`День ${p.day}: выручка ${rub(p.revenue)}, результат ${rub(p.result)}`}</title>
            <rect x={pad + i * bw + 1} y={y(p.revenue)} width={Math.max(1, bw - 2)} height={Math.max(0, y(0) - y(p.revenue))} rx="2" fill="#f5c430" stroke="#3b2a1a" strokeWidth={bw > 8 ? 1.5 : 0} />
          </g>
        ))}
        <polyline fill="none" stroke="#23773d" strokeWidth="3" strokeLinejoin="round" points={series.map((p, i) => `${pad + i * bw + bw / 2},${y(p.result)}`).join(' ')} />
        <text x={pad} y={14} className="chart-label">
          {rub(max)}
        </text>
        <text x={pad} y={H - 6} className="chart-label">
          день {series[0].day}
        </text>
        <text x={W - pad} y={H - 6} textAnchor="end" className="chart-label">
          день {series[series.length - 1].day}
        </text>
      </svg>
      <figcaption>
        <span className="legend bar" /> выручка за день <span className="legend line" /> результат дня
      </figcaption>
    </figure>
  )
}

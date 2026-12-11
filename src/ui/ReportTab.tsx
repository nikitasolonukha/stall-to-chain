import { useMemo, useState } from 'react'
import { dailySeries, reconcile, summarize } from '../engine/reports'
import type { GameState } from '../engine/types'
import { CATEGORY_LABEL, rub } from './format'

export function ReportTab({ game, rev }: { game: GameState; rev: number }) {
  const [storeId, setStoreId] = useState('all')
  const [range, setRange] = useState<'all' | '7' | 'today' | 'custom'>('all')
  const [from, setFrom] = useState(1)
  const [to, setTo] = useState(game.day)

  const period = useMemo(() => {
    if (range === 'today') return { fromDay: game.day, toDay: game.day }
    if (range === '7') return { fromDay: Math.max(1, game.day - 7), toDay: game.day - 1 }
    if (range === 'custom') return { fromDay: from, toDay: to }
    return { fromDay: 1, toDay: game.day }
  }, [range, from, to, game.day])

  const s = useMemo(() => summarize(game.ops, { ...period, storeId }), [rev, period, storeId]) // eslint-disable-line react-hooks/exhaustive-deps
  const checks = useMemo(() => reconcile(game), [rev]) // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => dailySeries(game, storeId).filter((p) => p.day >= period.fromDay && p.day <= period.toDay), [rev, storeId, period]) // eslint-disable-line react-hooks/exhaustive-deps
  const perStore = useMemo(
    () => game.stores.map((st) => ({ st, s: summarize(game.ops, { ...period, storeId: st.id }) })),
    [rev, period], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return (
    <div className="tab-body">
      <div className="filters">
        <select value={range} onChange={(e) => setRange(e.target.value as typeof range)} aria-label="Период">
          <option value="all">Всё время</option>
          <option value="7">Последние 7 закрытых дней</option>
          <option value="today">Сегодня</option>
          <option value="custom">Свой период</option>
        </select>
        {range === 'custom' && (
          <label className="day-range">
            дни
            <input type="number" min={1} value={from} onChange={(e) => setFrom(Number(e.target.value) || 1)} aria-label="С дня" />–
            <input type="number" min={1} value={to} onChange={(e) => setTo(Number(e.target.value) || 1)} aria-label="По день" />
          </label>
        )}
        <select value={storeId} onChange={(e) => setStoreId(e.target.value)} aria-label="Магазин">
          <option value="all">Вся компания</option>
          {game.stores.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
        <span className="muted small">
          Дни {period.fromDay}–{period.toDay}, операций: {s.opsCount.toLocaleString('ru-RU')}
        </span>
      </div>

      <div className="kpis">
        <Kpi label="Выручка" value={rub(s.revenue)} hint={`${s.salesCount} продаж, ${s.unitsSold} шт.`} />
        <Kpi label="Себестоимость проданного" value={rub(s.cogs)} hint="по средней цене закупки" />
        <Kpi label="Валовая прибыль" value={rub(s.gross)} tone={s.gross >= 0 ? 'pos' : 'neg'} hint={s.revenue ? `маржа ${Math.round((s.gross / s.revenue) * 100)}%` : ''} />
        <Kpi label="Закупки" value={rub(s.purchases)} hint={`пришло ${s.unitsReceived} шт.`} />
        <Kpi label="Операционные расходы" value={rub(s.opex)} hint={`аренда ${rub(s.expenses.rent)}, зарплата ${rub(s.expenses.salary)}, доставка ${rub(s.expenses.delivery)}`} />
        <Kpi label="Вложения в рост" value={rub(s.investments)} hint={`${CATEGORY_LABEL.upgrade.toLowerCase()} ${rub(s.expenses.upgrade)}, точки ${rub(s.expenses.open_store)}`} />
        <Kpi label="Результат периода" value={rub(s.result)} tone={s.result >= 0 ? 'pos' : 'neg'} hint="выручка − закупки − расходы − вложения" strong />
        <Kpi label="Забрал владелец" value={rub(s.withdrawals)} hint="не расход бизнеса, учтено отдельно" />
        <Kpi label="Упущено" value={`${s.unitsMissed} шт.`} tone={s.unitsMissed ? 'neg' : undefined} hint={`${s.missedCount} покупателей ушли ни с чем`} />
      </div>

      <details className="explain">
        <summary>Как считается результат</summary>
        <p>
          <b>Результат периода</b> считается денежным методом: всё, что пришло от продаж, минус всё, что ушло на закупки, аренду, зарплату, доставку и
          расширение. Деньги, которые игрок забрал себе, сюда не входят — они не трата бизнеса, а распределение прибыли. Поэтому за всё время верно:
          касса − стартовые 5 000 ₽ + забрал владелец = результат.
        </p>
        <p>
          <b>Валовая прибыль</b> — выручка минус себестоимость именно проданного товара (по средней цене закупки на момент продажи). Она не зависит
          от того, сколько товара лежит на складе, и годится для оценки наценки.
        </p>
      </details>

      <Chart series={series} />

      <h3>Сверка с журналом</h3>
      <div className="table-wrap">
        <table className="table">
          <tbody>
            {checks.map((c) => (
              <tr key={c.label}>
                <td>{c.label}</td>
                <td className="r">{c.expected}</td>
                <td className="r">{c.actual}</td>
                <td className={c.ok ? 'pos' : 'neg'}>{c.ok ? 'сходится' : 'расхождение'}</td>
              </tr>
            ))}
            <tr>
              <td>Результат за период = движение денег + вывод владельцу</td>
              <td className="r">{rub(s.netCash + s.withdrawals)}</td>
              <td className="r">{rub(s.result)}</td>
              <td className={s.netCash + s.withdrawals === s.result ? 'pos' : 'neg'}>{s.netCash + s.withdrawals === s.result ? 'сходится' : 'расхождение'}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {game.stores.length > 1 && (
        <>
          <h3>Сравнение точек</h3>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Точка</th>
                  <th className="r">Выручка</th>
                  <th className="r">Валовая прибыль</th>
                  <th className="r">Расходы</th>
                  <th className="r">Результат</th>
                  <th className="r">Упущено, шт.</th>
                </tr>
              </thead>
              <tbody>
                {perStore.map(({ st, s: x }) => (
                  <tr key={st.id}>
                    <td>{st.name}</td>
                    <td className="r">{rub(x.revenue)}</td>
                    <td className="r">{rub(x.gross)}</td>
                    <td className="r">{rub(x.opex + x.investments)}</td>
                    <td className={`r ${x.result >= 0 ? 'pos' : 'neg'}`}>{rub(x.result)}</td>
                    <td className="r">{x.unitsMissed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">Открытие новой точки и вывод денег владельцу не привязаны к магазину и видны только в отчёте по всей компании.</p>
        </>
      )}
    </div>
  )
}

function Kpi({ label, value, hint, tone, strong }: { label: string; value: string; hint?: string; tone?: 'pos' | 'neg'; strong?: boolean }) {
  return (
    <div className={`kpi ${strong ? 'strong' : ''}`}>
      <div className="kpi-label">{label}</div>
      <div className={`kpi-value ${tone ?? ''}`}>{value}</div>
      {hint && <div className="kpi-hint">{hint}</div>}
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
            <rect x={pad + i * bw + 1} y={y(p.revenue)} width={Math.max(1, bw - 2)} height={Math.max(0, y(0) - y(p.revenue))} fill="#cdbf9f" />
          </g>
        ))}
        <polyline fill="none" stroke="#2e6b4a" strokeWidth="2" points={series.map((p, i) => `${pad + i * bw + bw / 2},${y(p.result)}`).join(' ')} />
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
        <span className="legend bar" /> выручка за день <span className="legend line" /> результат дня (выручка − закупки − расходы − вложения)
      </figcaption>
    </figure>
  )
}

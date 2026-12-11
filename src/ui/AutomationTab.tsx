import { useState } from 'react'
import { RULE_LIMIT } from '../engine/catalog'
import { addRule, availableProducts, deleteRule, updateRule } from '../engine/engine'
import type { GameState, Rule, RuleAction, RuleTrigger } from '../engine/types'
import { act } from '../store'
import { num, pname, rub } from './format'

export function describeRule(r: Rule, game: GameState): string {
  const where = r.storeId === '*' ? 'во всех точках' : (game.stores.find((s) => s.id === r.storeId)?.name ?? r.storeId)
  const what = r.productId === '*' ? 'любой товар' : pname(r.productId)
  const when = r.trigger.kind === 'stock_below' ? `остаток (с учётом пути) меньше ${r.trigger.units} шт.` : `запаса меньше чем на ${num(r.trigger.days)} дн. по прогнозу`
  const then = r.action.kind === 'fixed' ? `заказать ${r.action.qty} шт.` : r.action.kind === 'up_to' ? `дозаказать до ${r.action.level} шт.` : `заказать под прогноз на ${num(r.action.days)} дн.`
  return `${what}, ${where}: если ${when} — ${then}`
}

export function AutomationTab({ game, storeId }: { game: GameState; storeId: string }) {
  const [name, setName] = useState('Пополнение под прогноз')
  const [target, setTarget] = useState(storeId)
  const [productId, setProductId] = useState('*')
  const [triggerKind, setTriggerKind] = useState<RuleTrigger['kind']>('cover_below')
  const [triggerValue, setTriggerValue] = useState('1,5')
  const [actionKind, setActionKind] = useState<RuleAction['kind']>('cover')
  const [actionValue, setActionValue] = useState('2,5')
  const [logFilter, setLogFilter] = useState<'all' | 'ordered' | 'skipped'>('all')

  const limit = RULE_LIMIT[game.stage]
  const create = () => {
    const tv = Number(triggerValue.replace(',', '.'))
    const av = Number(actionValue.replace(',', '.'))
    const trigger: RuleTrigger = triggerKind === 'stock_below' ? { kind: 'stock_below', units: tv } : { kind: 'cover_below', days: tv }
    const action: RuleAction = actionKind === 'fixed' ? { kind: 'fixed', qty: av } : actionKind === 'up_to' ? { kind: 'up_to', level: av } : { kind: 'cover', days: av }
    act((g) => addRule(g, { name, enabled: true, storeId: target, productId, trigger, action }))
  }

  const log = game.autoLog.filter((e) => logFilter === 'all' || e.result === logFilter).slice(-150).reverse()
  const storeName = (id: string) => game.stores.find((s) => s.id === id)?.name ?? id

  return (
    <div className="tab-body">
      <p className="lead">
        Правила проверяются в конце каждого дня, после подсчёта продаж. Если условие выполнено, создаётся заказ поставщику с доставкой на следующее
        утро; такие поставки принимаются автоматически. Деньги проверяются заранее: не хватает — правило закажет, сколько может, или пропустит ход и
        запишет причину.
      </p>

      <section className="card">
        <h3>
          Правила <span className="muted">({game.rules.length} из {limit} на этом этапе)</span>
        </h3>
        {game.rules.length === 0 && <p className="muted">Правил пока нет. Создайте первое ниже.</p>}
        {game.rules.map((r) => {
          const fired = game.autoLog.filter((e) => e.ruleId === r.id && e.result === 'ordered')
          return (
            <div key={r.id} className={`rule ${r.enabled ? '' : 'off'}`}>
              <label className="switch">
                <input type="checkbox" checked={r.enabled} onChange={(e) => act((g) => updateRule(g, r.id, { enabled: e.target.checked }), { quiet: true })} />
                <span>{r.enabled ? 'вкл' : 'выкл'}</span>
              </label>
              <div className="rule-text">
                <strong>{r.name}</strong>
                <div className="small">{describeRule(r, game)}</div>
                <div className="muted small">
                  Сработало {fired.length} раз, заказано {fired.reduce((s, e) => s + e.qty, 0)} шт. на {rub(fired.reduce((s, e) => s + e.cost, 0))}
                </div>
              </div>
              <button className="btn ghost" onClick={() => act((g) => deleteRule(g, r.id), { quiet: true })}>
                Удалить
              </button>
            </div>
          )
        })}
      </section>

      <section className="card">
        <h3>Новое правило</h3>
        <div className="rule-form">
          <label>
            Название
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Где
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {game.stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="*" disabled={game.stage !== 'chain'}>
                Вся сеть{game.stage !== 'chain' ? ' (после второй точки)' : ''}
              </option>
            </select>
          </label>
          <label>
            Товар
            <select value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="*">Любой товар</option>
              {availableProducts(game).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Когда
            <select value={triggerKind} onChange={(e) => setTriggerKind(e.target.value as RuleTrigger['kind'])}>
              <option value="stock_below">остаток меньше, шт.</option>
              <option value="cover_below">запаса меньше, дней по прогнозу</option>
            </select>
          </label>
          <label>
            Порог
            <input inputMode="decimal" value={triggerValue} onChange={(e) => setTriggerValue(e.target.value)} />
          </label>
          <label>
            Что сделать
            <select value={actionKind} onChange={(e) => setActionKind(e.target.value as RuleAction['kind'])}>
              <option value="fixed">заказать N шт.</option>
              <option value="up_to">дозаказать до N шт.</option>
              <option value="cover">заказать под прогноз на N дней</option>
            </select>
          </label>
          <label>
            N
            <input inputMode="decimal" value={actionValue} onChange={(e) => setActionValue(e.target.value)} />
          </label>
          <button className="btn primary" onClick={create} disabled={game.rules.length >= limit}>
            Добавить правило
          </button>
        </div>
        <p className="muted small">
          Правила «по прогнозу» используют адаптивный прогноз спроса (вкладка «Адаптация»): чем больше накоплено продаж, тем точнее объём заказа.
        </p>
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Журнал срабатываний</h3>
          <select value={logFilter} onChange={(e) => setLogFilter(e.target.value as typeof logFilter)} aria-label="Фильтр журнала">
            <option value="all">Все</option>
            <option value="ordered">Заказы</option>
            <option value="skipped">Пропуски</option>
          </select>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>День</th>
                <th>Правило</th>
                <th>Точка</th>
                <th>Товар</th>
                <th className="r">Было</th>
                <th className="r">Прогноз</th>
                <th>Итог</th>
                <th>Почему</th>
              </tr>
            </thead>
            <tbody>
              {log.map((e, i) => (
                <tr key={i}>
                  <td data-label="День">{e.day}</td>
                  <td data-label="Правило">{e.ruleName}</td>
                  <td data-label="Точка">{storeName(e.storeId)}</td>
                  <td data-label="Товар">{pname(e.productId)}</td>
                  <td data-label="Было" className="r">{e.stockBefore}</td>
                  <td data-label="Прогноз" className="r">{num(e.forecast)}</td>
                  <td data-label="Итог" className={e.result === 'ordered' ? 'pos' : 'muted'}>
                    {e.result === 'ordered' ? `заказ ${e.qty} шт., ${rub(e.cost)}` : 'пропуск'}
                  </td>
                  <td data-label="Почему" className="small">{e.reason}</td>
                </tr>
              ))}
              {log.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty">
                    Правила ещё не срабатывали. Они проверяются при закрытии дня.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

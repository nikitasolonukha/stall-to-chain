import { useState } from 'react'
import { RULE_LIMIT, STAGE_INFO } from '../engine/catalog'
import { addRule, availableProducts, deleteRule, updateRule } from '../engine/engine'
import type { GameState, Rule, RuleAction, RuleTrigger } from '../engine/types'
import { ProductIcon, UiIcon } from '../game/icons'
import { act } from '../store'
import { num, plural, pname, rub } from './format'
import { Advisor, Chips, Stepper, ViewSwitch } from './kit'

export function describeRule(r: Rule, game: GameState): string {
  const where = r.storeId === '*' ? 'во всех точках' : (game.stores.find((s) => s.id === r.storeId)?.name ?? r.storeId)
  const what = r.productId === '*' ? 'любой товар' : pname(r.productId)
  const when = r.trigger.kind === 'stock_below' ? `остаток (с учётом пути) меньше ${r.trigger.units} шт.` : `запаса меньше чем на ${num(r.trigger.days)} дн. по прогнозу`
  const then = r.action.kind === 'fixed' ? `заказать ${r.action.qty} шт.` : r.action.kind === 'up_to' ? `дозаказать до ${r.action.level} шт.` : `заказать под прогноз на ${num(r.action.days)} дн.`
  return `${what}, ${where}: если ${when} — ${then}`
}

type Recipe = 'smart' | 'threshold' | 'level'
const RECIPES: { id: Recipe; title: string; text: string; trigger: RuleTrigger['kind']; action: RuleAction['kind']; tv: number; av: number }[] = [
  { id: 'smart', title: 'Умный', text: 'Смотрит на прогноз спроса и заказывает столько, сколько раскупят', trigger: 'cover_below', action: 'cover', tv: 1.5, av: 2.5 },
  { id: 'threshold', title: 'Порог', text: 'Осталось мало штук — заказать одну и ту же партию', trigger: 'stock_below', action: 'fixed', tv: 10, av: 30 },
  { id: 'level', title: 'Держать уровень', text: 'Всегда дозаказывать до нужного количества на полке', trigger: 'stock_below', action: 'up_to', tv: 15, av: 50 },
]

export function AutomationTab({ game, storeId }: { game: GameState; storeId: string }) {
  const [recipe, setRecipe] = useState<Recipe>('smart')
  const [target, setTarget] = useState(game.stage === 'chain' ? '*' : storeId)
  const [productId, setProductId] = useState('*')
  const [tv, setTv] = useState(1.5)
  const [av, setAv] = useState(2.5)
  const [logFilter, setLogFilter] = useState<'all' | 'ordered' | 'skipped'>('all')
  const [view, setView] = useState<'feed' | 'table'>('feed')
  const [shown, setShown] = useState(20)

  const limit = RULE_LIMIT[game.stage]
  const r = RECIPES.find((x) => x.id === recipe)!
  const pick = (id: Recipe) => {
    const x = RECIPES.find((y) => y.id === id)!
    setRecipe(id)
    setTv(x.tv)
    setAv(x.av)
  }
  const create = () => {
    const trigger: RuleTrigger = r.trigger === 'stock_below' ? { kind: 'stock_below', units: tv } : { kind: 'cover_below', days: tv }
    const action: RuleAction = r.action === 'fixed' ? { kind: 'fixed', qty: av } : r.action === 'up_to' ? { kind: 'up_to', level: av } : { kind: 'cover', days: av }
    const name = r.id === 'smart' ? 'Пополнение под прогноз' : `${r.title}${productId === '*' ? '' : `: ${pname(productId)}`}`
    act((g) => addRule(g, { name, enabled: true, storeId: target, productId, trigger, action }))
  }

  const allLog = game.autoLog.filter((e) => logFilter === 'all' || e.result === logFilter)
  const log = allLog.slice(-shown).reverse()
  const storeName = (id: string) => (id === '*' ? 'вся сеть' : (game.stores.find((s) => s.id === id)?.name ?? id))
  const free = limit - game.rules.length
  const nextStage = game.stage === 'stall' ? 'shop' : game.stage === 'shop' ? 'chain' : null

  return (
    <div className="tab-body">
      <Advisor id="auto" title="Роботы-помощники">
        Робот каждый вечер проверяет полки и сам заказывает товар у поставщика. Привезут утром, примут без вас. Если денег не хватает, робот закажет,
        сколько может, или пропустит ход и запишет почему.
      </Advisor>

      <section>
        <h3 className="sec-title">
          Ваши роботы <span className="pill">{game.rules.length} из {limit}</span>
        </h3>
        <div className="robots">
          {game.rules.map((rule) => {
            const fired = game.autoLog.filter((e) => e.ruleId === rule.id && e.result === 'ordered')
            return (
              <article key={rule.id} className={`robot ${rule.enabled ? 'on' : 'off'}`}>
                <div className="robot-head">
                  <span className="robot-face">
                    <UiIcon name="robot" size={42} />
                  </span>
                  <div className="robot-name">
                    <strong>{rule.name}</strong>
                    <span className="small muted">{storeName(rule.storeId)}</span>
                  </div>
                  {rule.productId !== '*' && <ProductIcon id={rule.productId} size={34} />}
                </div>
                <p className="robot-rule">{describeRule(rule, game)}</p>
                <div className="robot-stats">
                  <span className="pill">
                    <UiIcon name="truck" size={18} /> {fired.length} {plural(fired.length, 'заказ', 'заказа', 'заказов')}
                  </span>
                  <span className="pill">{fired.reduce((s, e) => s + e.qty, 0)} шт.</span>
                  <span className="pill">{rub(fired.reduce((s, e) => s + e.cost, 0))}</span>
                </div>
                <div className="robot-actions">
                  <button className={`gbtn ${rule.enabled ? 'green' : ''}`} onClick={() => act((g) => updateRule(g, rule.id, { enabled: !rule.enabled }), { quiet: true })} aria-pressed={rule.enabled}>
                    {rule.enabled ? 'Работает' : 'Выключен'}
                  </button>
                  <button className="gbtn small" onClick={() => act((g) => deleteRule(g, rule.id), { quiet: true })} aria-label={`Удалить ${rule.name}`}>
                    <UiIcon name="trash" size={18} /> Удалить
                  </button>
                </div>
              </article>
            )
          })}
          {free > 0 && (
            <div className="robot slot">
              <UiIcon name="robot" size={40} />
              <span>
                Свободных слотов: {free}. Соберите робота ниже
              </span>
            </div>
          )}
          {free <= 0 && nextStage && (
            <div className="robot slot locked">
              <UiIcon name="lock" size={36} />
              <span>
                Все слоты заняты. На этапе «{STAGE_INFO[nextStage].title}» их будет {RULE_LIMIT[nextStage]}
              </span>
            </div>
          )}
        </div>
      </section>

      <section className="builder">
        <h3 className="sec-title">Собрать робота</h3>
        <div className="recipes" role="radiogroup" aria-label="Тип робота">
          {RECIPES.map((x) => (
            <button key={x.id} role="radio" aria-checked={recipe === x.id} className={`recipe ${recipe === x.id ? 'on' : ''}`} onClick={() => pick(x.id)}>
              <UiIcon name={x.id === 'smart' ? 'brain' : x.id === 'threshold' ? 'box' : 'scales'} size={34} />
              <b>{x.title}</b>
              <span>{x.text}</span>
            </button>
          ))}
        </div>

        <div className="sentence">
          <div className="sent-row">
            <span className="sent-word">Товар</span>
            <Chips
              label="Товар"
              value={productId}
              onChange={setProductId}
              options={[{ value: '*', label: 'Любой' }, ...availableProducts(game).map((p) => ({ value: p.id, label: p.name, icon: <ProductIcon id={p.id} size={22} /> }))]}
            />
          </div>
          <div className="sent-row">
            <span className="sent-word">Где</span>
            <Chips
              label="Где"
              value={target}
              onChange={setTarget}
              options={[
                ...game.stores.map((s) => ({ value: s.id, label: s.name })),
                {
                  value: '*',
                  label: 'Вся сеть',
                  disabled: game.stage !== 'chain',
                  title: game.stage !== 'chain' ? 'Откроется, когда у вас будет вторая точка' : undefined,
                  icon: game.stage !== 'chain' ? <UiIcon name="lock" size={16} /> : undefined,
                },
              ]}
            />
          </div>
          <div className="sent-row">
            <span className="sent-word">Если</span>
            {r.trigger === 'cover_below' ? (
              <span className="sent-text">
                запаса осталось меньше чем на <Stepper label="Порог, дней" value={tv} onChange={setTv} step={0.5} min={0.5} max={14} digits={1} /> дн. по прогнозу
              </span>
            ) : (
              <span className="sent-text">
                на полке и в пути меньше <Stepper label="Порог, шт." value={tv} onChange={setTv} step={5} min={1} max={500} /> шт.
              </span>
            )}
          </div>
          <div className="sent-row">
            <span className="sent-word">То</span>
            {r.action === 'cover' && (
              <span className="sent-text">
                заказать столько, чтобы хватило на <Stepper label="Объём, дней" value={av} onChange={setAv} step={0.5} min={0.5} max={14} digits={1} /> дн.
              </span>
            )}
            {r.action === 'fixed' && (
              <span className="sent-text">
                заказать <Stepper label="Партия, шт." value={av} onChange={setAv} step={10} min={1} max={500} /> шт.
              </span>
            )}
            {r.action === 'up_to' && (
              <span className="sent-text">
                дозаказать до <Stepper label="Уровень, шт." value={av} onChange={setAv} step={10} min={1} max={500} /> шт.
              </span>
            )}
          </div>
        </div>
        <div className="builder-go">
          <button className="gbtn green big" onClick={create} disabled={game.rules.length >= limit} data-tut="add-rule">
            Добавить правило
          </button>
          <span className="small muted">Роботы «Умный» берут прогноз из окна «Прогноз»: чем дольше вы торгуете, тем точнее заказ.</span>
        </div>
      </section>

      <section>
        <div className="sec-head">
          <h3 className="sec-title">Что делали роботы</h3>
          <Chips
            label="Фильтр журнала"
            value={logFilter}
            onChange={setLogFilter}
            options={[
              { value: 'all', label: 'Все' },
              { value: 'ordered', label: 'Заказы', icon: <UiIcon name="truck" size={18} /> },
              { value: 'skipped', label: 'Пропуски', icon: <UiIcon name="pause" size={18} /> },
            ]}
          />
          <ViewSwitch value={view} onChange={setView} options={[{ value: 'feed', label: 'Лента' }, { value: 'table', label: 'Таблица' }]} />
        </div>
        {log.length === 0 && <p className="empty">Роботы ещё не работали. Они проверяют полки в конце каждого дня.</p>}
        {log.length > 0 && view === 'feed' && (
          <div className="feed">
            {log.map((e, i) => (
              <div key={i} className={`feed-item ${e.result}`}>
                <span className="feed-icon">
                  <UiIcon name={e.result === 'ordered' ? 'truck' : 'pause'} size={26} />
                </span>
                <ProductIcon id={e.productId} size={30} />
                <div className="feed-text">
                  <b>
                    {e.result === 'ordered' ? `Заказал ${e.qty} шт.` : 'Пропустил'} · {pname(e.productId)}
                  </b>
                  <span className="small muted">
                    день {e.day} · {storeName(e.storeId)} · было {e.stockBefore} шт., прогноз {num(e.forecast)}/день · {e.reason}
                  </span>
                </div>
                {e.result === 'ordered' && <b className="feed-amount neg">−{rub(e.cost)}</b>}
              </div>
            ))}
          </div>
        )}
        {log.length > 0 && view === 'table' && (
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
                    <td data-label="Было" className="r">
                      {e.stockBefore}
                    </td>
                    <td data-label="Прогноз" className="r">
                      {num(e.forecast)}
                    </td>
                    <td data-label="Итог" className={e.result === 'ordered' ? 'pos' : 'muted'}>
                      {e.result === 'ordered' ? `заказ ${e.qty} шт., ${rub(e.cost)}` : 'пропуск'}
                    </td>
                    <td data-label="Почему" className="small">
                      {e.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {allLog.length > log.length && (
          <button className="gbtn more-btn" onClick={() => setShown(shown + 40)}>
            Показать ещё ({allLog.length - log.length})
          </button>
        )}
      </section>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { PRODUCT_BY_ID, STAGE_INFO } from './engine/catalog'
import { MAX_SIM_DAYS, WEEKDAYS, acceptDelivery, availableCash, endDay, reserved, serveCustomer, simulateDays, weekdayIndex, withdraw } from './engine/engine'
import { summarize } from './engine/reports'
import type { GameState } from './engine/types'
import { act, loadGame, newGame, toast, useGame } from './store'
import { AdaptationTab } from './ui/AdaptationTab'
import { AutomationTab } from './ui/AutomationTab'
import { describeOp, rub } from './ui/format'
import { GrowthTab } from './ui/GrowthTab'
import { OpsTab } from './ui/OpsTab'
import { ProductsTab } from './ui/ProductsTab'
import { ReportTab } from './ui/ReportTab'
import { Scene } from './ui/Scene'

type TabId = 'products' | 'ops' | 'report' | 'auto' | 'adapt' | 'growth'
const TABS: { id: TabId; label: string }[] = [
  { id: 'products', label: 'Товары и закупки' },
  { id: 'ops', label: 'Операции' },
  { id: 'report', label: 'Отчёт и сверка' },
  { id: 'auto', label: 'Автоматизация' },
  { id: 'adapt', label: 'Адаптация' },
  { id: 'growth', label: 'Развитие' },
]

export default function App() {
  const { game, rev, toasts, saveState, loaded } = useGame()
  const [storeId, setStoreId] = useState('s1')
  const [tab, setTab] = useState<TabId>(() => (new URLSearchParams(location.search).get('tab') as TabId) || 'products')
  const [simDays, setSimDays] = useState(30)
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  const [withdrawSum, setWithdrawSum] = useState('1000')
  const [confirmNew, setConfirmNew] = useState(false)

  useEffect(() => {
    loadGame()
  }, [])

  const store = game.stores.find((s) => s.id === storeId) ?? game.stores[0]
  const storeName = (id: string | null) => (id ? (game.stores.find((s) => s.id === id)?.name ?? id) : 'компания')
  const storeOps = game.ops.filter((o) => o.storeId === store.id || o.storeId === null).slice(-7).reverse()
  const lastOp = game.ops[game.ops.length - 1]
  const first = store.queue[0]
  const res = reserved(game)

  const closeDay = () => {
    const day = game.day
    act((g) => endDay(g, 'sim'), { quiet: true })
    const s = summarize(game.ops, { fromDay: day, toDay: day, storeId: 'all' })
    const auto = game.autoLog.filter((e) => e.day === day && e.result === 'ordered').length
    toast('info', `День ${day} закрыт: выручка ${rub(s.revenue)}, результат ${rub(s.result)}${s.unitsMissed ? `, упущено ${s.unitsMissed} шт.` : ''}${auto ? `, автозаказ: ${auto} поз.` : ''}`)
  }

  if (!loaded) return <div className="loading">Загружаем сохранение…</div>

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden>
            <svg viewBox="0 0 24 24" width="22" height="22">
              <path d="M3 9 L5 4 H19 L21 9 Z" fill="#b5523b" />
              <rect x="4" y="9" width="16" height="11" fill="#efe6d4" stroke="#22201c" strokeWidth="1.5" />
              <rect x="9" y="13" width="6" height="7" fill="#22201c" />
            </svg>
          </span>
          <div>
            <div className="brand-name">От ларька до сети</div>
            <div className="muted small">
              День {game.day}, {WEEKDAYS[weekdayIndex(game.day)]} · {STAGE_INFO[game.stage].title}
            </div>
          </div>
        </div>
        <div className="money">
          <Money label="Касса бизнеса" value={game.cash} tone={game.cash < 0 ? 'neg' : undefined} />
          <Money label="Свободно" value={availableCash(game)} hint={res ? `${rub(res)} ждут оплаты поставок` : 'ничего не зарезервировано'} />
          <Money label="Забрал владелец" value={game.ownerWallet} hint="отдельно от кассы" owner />
        </div>
        <div className="top-actions">
          <span className={`save ${saveState}`}>{saveState === 'saving' ? 'сохраняю…' : saveState === 'error' ? 'не сохранилось' : 'сохранено'}</span>
          {confirmNew ? (
            <span className="row-actions">
              <span className="small">Удалить прогресс?</span>
              <button
                className="btn danger"
                onClick={() => {
                  newGame()
                  setStoreId('s1')
                  setConfirmNew(false)
                }}
              >
                Да
              </button>
              <button className="btn ghost" onClick={() => setConfirmNew(false)}>
                Нет
              </button>
            </span>
          ) : (
            <button className="btn ghost" onClick={() => setConfirmNew(true)}>
              Новая игра
            </button>
          )}
        </div>
      </header>

      {game.stores.length > 1 && (
        <nav className="store-tabs" aria-label="Точки сети">
          {game.stores.map((s) => (
            <button key={s.id} className={s.id === store.id ? 'active' : ''} onClick={() => setStoreId(s.id)}>
              {s.name}
              <span className="muted small"> · очередь {s.queue.length}</span>
            </button>
          ))}
        </nav>
      )}

      <main className="stage-grid">
        <section className="panel scene-panel">
          <div className="panel-head">
            <h2>{store.name}</h2>
            <span className="muted small">
              в очереди {store.queue.length} · склад до {store.kind === 'shop' ? 200 : 60} шт. на товар
            </span>
          </div>
          <Scene
            game={game}
            store={store}
            lastOp={lastOp}
            onServe={(id) => act((g) => serveCustomer(g, store.id, id, 'player'))}
            onAccept={(d) => act((g) => acceptDelivery(g, d.id, 'player'))}
          />
          <div className="actions">
            <button className="btn primary" disabled={!first} onClick={() => act((g) => serveCustomer(g, store.id, undefined, 'player'))}>
              Обслужить покупателя
              {first && <span className="btn-sub">{first.items.map((i) => `${PRODUCT_BY_ID[i.productId].name} ×${i.qty}`).join(', ')}</span>}
            </button>
            <button className="btn" onClick={closeDay} title="Оставшихся покупателей обслужит продавец, спишется аренда, обновится прогноз, сработают правила">
              Закрыть день {game.day}
              <span className="btn-sub">остальных обслужит продавец</span>
            </button>
            <div className="sim">
              <select value={simDays} onChange={(e) => setSimDays(Number(e.target.value))} aria-label="Сколько дней симулировать">
                {[7, 30, 90, MAX_SIM_DAYS].map((d) => (
                  <option key={d} value={d}>
                    {d} дн.
                  </option>
                ))}
              </select>
              <button className="btn" onClick={() => act((g) => simulateDays(g, simDays))}>
                Симулировать
                <span className="btn-sub">большой поток операций</span>
              </button>
            </div>
            {withdrawOpen ? (
              <form
                className="withdraw"
                onSubmit={(e) => {
                  e.preventDefault()
                  const r = act((g) => withdraw(g, Number(withdrawSum)))
                  if (r?.ok) setWithdrawOpen(false)
                }}
              >
                <input type="number" min={1} value={withdrawSum} onChange={(e) => setWithdrawSum(e.target.value)} aria-label="Сумма" autoFocus />
                <button className="btn primary" type="submit">
                  Забрать
                </button>
                <button className="btn ghost" type="button" onClick={() => setWithdrawOpen(false)} aria-label="Закрыть">
                  Отмена
                </button>
              </form>
            ) : (
              <button className="btn ghost" onClick={() => setWithdrawOpen(true)}>
                Забрать деньги себе
              </button>
            )}
          </div>
        </section>

        <aside className="panel feed">
          <div className="panel-head">
            <h2>Что произошло</h2>
          </div>
          <Feed game={game} ops={storeOps} storeName={storeName} />
        </aside>
      </main>

      <section className="panel tabs-panel">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
              {t.label}
              {t.id === 'products' && game.deliveries.some((d) => d.status === 'arrived') && <span className="dot" aria-label="есть поставка" />}
            </button>
          ))}
        </div>
        {tab === 'products' && <ProductsTab game={game} store={store} />}
        {tab === 'ops' && <OpsTab game={game} rev={rev} />}
        {tab === 'report' && <ReportTab game={game} rev={rev} />}
        {tab === 'auto' && <AutomationTab key={store.id} game={game} storeId={store.id} />}
        {tab === 'adapt' && <AdaptationTab game={game} storeId={store.id} />}
        {tab === 'growth' && <GrowthTab game={game} onStoreOpened={setStoreId} />}
      </section>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}

function Money({ label, value, hint, tone, owner }: { label: string; value: number; hint?: string; tone?: 'neg'; owner?: boolean }) {
  return (
    <div className={`money-item ${owner ? 'owner' : ''}`}>
      <div className="money-label">{label}</div>
      <div className={`money-value ${tone ?? ''}`}>{rub(value)}</div>
      {hint && <div className="money-hint">{hint}</div>}
    </div>
  )
}

function Feed({ game, ops, storeName }: { game: GameState; ops: GameState['ops']; storeName: (id: string | null) => string }) {
  const msgs = game.messages.slice(-3).reverse()
  return (
    <div className="feed-body">
      {msgs.map((m) => (
        <div key={m.id} className={`msg ${m.kind}`}>
          <span className="msg-day">день {m.day}</span>
          {m.text}
        </div>
      ))}
      <ol className="feed-ops">
        {ops.map((op) => (
          <li key={op.id} className={`feed-op ${op.type}`}>
            <span className="muted small">
              №{op.id} · день {op.day}
            </span>
            <div>{describeOp(op, storeName)}</div>
          </li>
        ))}
        {ops.length === 0 && (
          <li className="muted">
            Здесь будет видно, как каждое действие меняет кассу и остатки. Начните с вкладки «Товары и закупки» ниже: закажите товар и примите поставку.
          </li>
        )}
      </ol>
    </div>
  )
}

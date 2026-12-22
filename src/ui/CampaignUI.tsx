// Интерфейс кампании: событие с выбором, завершение главы, экран возвращения, цель дня на сцене,
// раздел «Глава» и «Коллекция» в окне развития.

import { buildDC, CITY_CHAPTER, DC_COST, DC_DAILY, dcSavingsEstimate, setSupplier, SUPPLIERS } from '../engine/city'
import { q, buyLoyalty, buyoutCost, buyoutRival, dropLoyalty, LOYALTY_COST, LOYALTY_FEE, myIndex, setStorePriceLevel, WIN_SHARE, WIN_STREAK } from '../engine/rival'
import { ACHIEVEMENTS, CHAPTERS, LAST_CHAPTER, chapterDef, chapterTasks, goalProgress, nearestTask, resolveEvent, type Task } from '../engine/campaign'
import { availableCash, fmt } from '../engine/engine'
import type { GameEvent, GameState, Goal, SupplierId } from '../engine/types'
import { UiIcon } from '../game/icons'
import { act } from '../store'
import { rub } from './format'
import { useDialog } from './useDialog'

const pct = (cur: number, target: number) => Math.max(0, Math.min(100, Math.round((cur / Math.max(1, target)) * 100)))

export function taskText(t: Task): string {
  if (t.target === 1) return t.ok ? 'готово' : 'ещё нет'
  return `${fmt(t.current)}${t.unit ? ` ${t.unit}` : ''} / ${fmt(t.target)}${t.unit ? ` ${t.unit}` : ''}`
}

/** Прогресс главы для шапки: доля выполненных пунктов (каждый не больше 100%) */
export function chapterProgress(game: GameState): { n: number; title: string; pct: number; next: Task | null; done: boolean } {
  const c = game.campaign
  if (c.chapter > LAST_CHAPTER) return { n: c.chapter, title: 'Свободная игра', pct: 100, next: null, done: true }
  const tasks = chapterTasks(game)
  const p = tasks.length ? Math.round(tasks.reduce((s, t) => s + (t.ok ? 100 : pct(t.current, t.target)), 0) / tasks.length) : 0
  return { n: c.chapter, title: chapterDef(c.chapter)!.title, pct: p, next: tasks.find((t) => !t.ok) ?? null, done: false }
}

// ───────────────────────── событие ─────────────────────────

export function EventModal({ game, ev, onLater }: { game: GameState; ev: GameEvent; onLater: () => void }) {
  const ref = useDialog<HTMLDivElement>(onLater)
  const free = availableCash(game)
  return (
    <div className="overlay">
      <div className="gwin event-win" role="dialog" aria-modal="true" aria-labelledby="ev-title" ref={ref}>
        <header className="gwin-head">
          <UiIcon name={ev.kind === 'wholesale' ? 'truck' : ev.kind === 'ad' ? 'chart' : 'flag'} size={30} />
          <h2 id="ev-title">{ev.title}</h2>
          <span className="gwin-note">игра на паузе</span>
        </header>
        <div className="gwin-body">
          <p className="event-text">{ev.text}</p>
          <p className="small muted">Свободно {rub(free)}. Решить можно до конца дня, потом выберется «{ev.choices.find((c) => c.id === ev.fallback)?.label}».</p>
          <div className="event-choices">
            {ev.choices.map((c, i) => (
              <button key={c.id} className={`gbtn ${i === 0 ? 'green' : ''} event-choice`} onClick={() => act((g) => resolveEvent(g, ev.uid, c.id))} autoFocus={i === 0}>
                <b>{c.label}</b>
                <span>{c.hint}</span>
              </button>
            ))}
          </div>
          <button className="linkish" onClick={onLater}>
            решу позже (до конца дня)
          </button>
        </div>
      </div>
    </div>
  )
}

// ───────────────────────── глава пройдена ─────────────────────────

export function ChapterModal({ game, n, onClose }: { game: GameState; n: number; onClose: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose)
  const done = chapterDef(n)!
  const next = chapterDef(n + 1)
  return (
    <div className="overlay">
      <div className="gwin levelup chapter-win" role="dialog" aria-modal="true" aria-label={`Глава ${n} пройдена`} ref={ref}>
        <div className="levelup-burst">
          <UiIcon name="star" size={64} />
        </div>
        <h2>
          Глава {n} «{done.title}» пройдена!
        </h2>
        <p className="chapter-stars">+10 звёзд · всего {game.campaign.stars}</p>
        {next ? (
          <div className="chapter-next">
            <b>
              Глава {next.n}: {next.title}
            </b>
            <span>{next.goal}.</span>
            <span className="small muted">{next.news}</span>
          </div>
        ) : (
          <div className="chapter-next">
            <b>Сеть района собрана</b>
            <span>Следующие главы — конкурент, город и свой путь — в разработке. Сеть продолжает работать: цели дня и недели, события и коллекция остаются.</span>
          </div>
        )}
        <button className="gbtn green big" onClick={onClose} autoFocus>
          Дальше
        </button>
      </div>
    </div>
  )
}

// ───────────────────────── возвращение ─────────────────────────

export function WelcomeModal({ game, onClose, onGoals }: { game: GameState; onClose: () => void; onGoals: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose)
  const c = game.campaign
  const last = c.days.at(-1)
  const ch = chapterProgress(game)
  const near = nearestTask(game)
  const important: string[] = []
  if (game.cash < 0) important.push(`Касса в минусе: ${rub(game.cash)}. Пополните её через копилку.`)
  for (const ev of c.events) important.push(`Ждёт решения: «${ev.title}».`)
  const rv = c.rival
  if (rv && !rv.closed) {
    const near = game.stores.find((s) => s.id === rv.storeId)!
    important.push(
      game.day < rv.opens
        ? `«${rv.name}» откроется рядом с ${q(near.name)} в ${rv.opens}-й день.`
        : `«${rv.name}» забирает ${Math.round(rv.share * 100)}% покупателей у ${q(near.name)} — ответ в окне «Развитие».`,
    )
  }
  for (const e of c.effects) if (e.from > game.day && e.from <= game.day + 3) important.push(`Скоро: ${e.label.toLowerCase()} с ${e.from}-го дня — запаситесь.`)
  if (c.daily && c.daily.done === null) {
    const p = goalProgress(game, c.daily)
    important.push(`Цель дня: ${c.daily.title} (${fmt(p.current)} из ${fmt(p.target)}).`)
  }
  const arrived = game.deliveries.filter((d) => d.status === 'arrived').length
  if (arrived) important.push(`Поставщик приехал: ${arrived} ${arrived === 1 ? 'поставка ждёт' : 'поставки ждут'} приёмки.`)
  return (
    <div className="overlay">
      <div className="gwin welcome-win" role="dialog" aria-modal="true" aria-labelledby="welcome-title" ref={ref}>
        <header className="gwin-head">
          <UiIcon name="store" size={30} />
          <h2 id="welcome-title">С возвращением!</h2>
        </header>
        <div className="gwin-body">
          <div className="welcome-grid">
            <div className="sum-cell">
              <span>Сейчас</span>
              <b>
                День {game.day} · глава {ch.n}
              </b>
            </div>
            <div className="sum-cell">
              <span>Касса</span>
              <b className={game.cash < 0 ? 'neg' : ''}>{rub(game.cash)}</b>
            </div>
            {last && (
              <div className="sum-cell wide">
                <span>Вчера (день {last.day})</span>
                <b className={last.result >= 0 ? 'pos' : 'neg'}>
                  выручка {rub(last.revenue)}, итог {last.result >= 0 ? '+' : ''}
                  {rub(last.result)}
                </b>
              </div>
            )}
            <div className="sum-cell">
              <span>Звёзды</span>
              <b>★ {c.stars}</b>
            </div>
          </div>
          {important.length > 0 && (
            <>
              <h3 className="sec-title small-title">Что важно сейчас</h3>
              <ul className="welcome-list">
                {important.slice(0, 4).map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </>
          )}
          {near && (
            <div className="cond welcome-goal">
              <UiIcon name="flag" size={28} />
              <div className="cond-body">
                <div className="cond-head">
                  <b>Ближайшая цель главы: {near.label}</b>
                  <span className="small">{taskText(near)}</span>
                </div>
                <span className="cond-bar">
                  <span style={{ width: `${pct(near.current, near.target)}%` }} />
                </span>
              </div>
            </div>
          )}
          <div className="sum-actions">
            <button className="gbtn" onClick={onGoals}>
              Все цели
            </button>
            <button className="gbtn green big" onClick={onClose} autoFocus>
              Играть
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ───────────────────────── цель дня на сцене ─────────────────────────

export function GoalPill({ game, onOpen }: { game: GameState; onOpen: () => void }) {
  const g = game.campaign.daily
  if (!g) return null
  const p = goalProgress(game, g)
  const fail = g.kind === 'no_missed' && !!p.note
  return (
    <button className={`goal-pill ${p.ok ? 'ok' : ''} ${fail ? 'fail' : ''}`} onClick={onOpen} title="Цели и развитие">
      <UiIcon name={p.ok ? 'check' : 'star'} size={20} />
      <span className="goal-text">
        <small>Цель дня{p.ok ? ' — выполнено!' : fail ? ' — не вышло' : ''}</small>
        <b>{g.title}</b>
      </span>
      {!fail && g.kind !== 'no_missed' && (
        <span className="goal-num">
          {fmt(p.current)}/{fmt(p.target)}
        </span>
      )}
      {g.kind === 'no_missed' && <span className="goal-num">{p.note ?? `${p.current}/${p.target}`}</span>}
    </button>
  )
}

// ───────────────────────── раздел в окне «Развитие» ─────────────────────────

function GoalRow({ game, goal, label }: { game: GameState; goal: Goal; label: string }) {
  const p = goalProgress(game, goal)
  const isShare = goal.kind === 'week_missed'
  const ratio = isShare ? (p.current < goal.target ? 100 : 0) : pct(p.current, p.target)
  return (
    <div className={`cond ${goal.done ?? p.ok ? 'ok' : ''}`}>
      <UiIcon name={goal.done ?? p.ok ? 'check' : 'star'} size={28} />
      <div className="cond-body">
        <div className="cond-head">
          <b>
            {label}: {goal.title}
          </b>
          <span className="small">
            {isShare ? `сейчас ${p.current.toString().replace('.', ',')}%` : `${fmt(p.current)} / ${fmt(p.target)}`} · +{goal.stars}★
            {goal.from !== goal.to ? ` · до дня ${goal.to}` : ''}
          </span>
        </div>
        <span className="cond-bar">
          <span style={{ width: `${ratio}%` }} />
        </span>
      </div>
    </div>
  )
}

export function ChapterSection({ game }: { game: GameState }) {
  const c = game.campaign
  const ch = chapterProgress(game)
  const tasks = ch.done ? [] : chapterTasks(game)
  return (
    <section className="quest chapter-quest">
      <h3 className="sec-title">
        <UiIcon name="flag" size={26} /> {ch.done ? 'Все главы пройдены' : `Глава ${ch.n} из ${CHAPTERS.length}: ${ch.title}`}
        <span className="star-count" title="Звёзды за цели и главы">
          ★ {c.stars}
        </span>
      </h3>
      {!ch.done && <p className="small muted chapter-news">{chapterDef(ch.n)!.news}</p>}
      <div className="quest-list">
        {tasks.map((t) => (
          <div key={t.label} className={`cond ${t.ok ? 'ok' : ''}`}>
            <UiIcon name={t.ok ? 'check' : 'flag'} size={28} />
            <div className="cond-body">
              <div className="cond-head">
                <b>{t.label}</b>
                <span className="small">{taskText(t)}</span>
              </div>
              <span className="cond-bar">
                <span style={{ width: `${t.ok ? 100 : pct(t.current, t.target)}%` }} />
              </span>
            </div>
          </div>
        ))}
        {c.daily && <GoalRow game={game} goal={c.daily} label="Цель дня" />}
        {c.weekly && c.weekly.to >= game.day && <GoalRow game={game} goal={c.weekly} label="Цель недели" />}
      </div>
      {c.goalLog.length > 0 && (
        <p className="small muted">
          Последние цели: {c.goalLog.slice(-4).reverse().map((l) => `${l.done ? '✓' : '✗'} ${l.title}`).join(' · ')}
        </p>
      )}
    </section>
  )
}

/** Конкурент (глава 4): его доля, его цены и три ответа — цена, карта лояльности, выкуп */
export function RivalSection({ game }: { game: GameState }) {
  const r = game.campaign.rival
  if (!r) return null
  const store = game.stores.find((s) => s.id === r.storeId)!
  const open = game.day >= r.opens
  const mine = Math.round(myIndex(game, store) * 100)
  const level = (k: number) => act((g) => setStorePriceLevel(g, store.id, k))
  const buyout = buyoutCost(game)
  return (
    <section className="quest rival-quest">
      <h3 className="sec-title">
        <UiIcon name="store" size={26} /> Конкурент: {q(r.name)}
      </h3>
      {r.closed ? (
        <p className="small">Закрылся на {r.closed}-й день. {r.loyalty ? 'Карта лояльности продолжает работать — её можно отключить.' : ''}</p>
      ) : (
        <>
          <p className="small muted">
            {open ? `Рядом с ${q(store.name)} с ${r.opens}-го дня.` : `Откроется рядом с ${q(store.name)} в ${r.opens}-й день.`} Нет у него: сыр, яблоки, пицца, хозтовары. По воскресеньям он
            подстраивает цены под ваши; когда теряет покупателей — снижает сильнее и сам тратит на это деньги.
          </p>
          <div className="rival-stats">
            <div className="tile">
              <span className="small muted">его доля покупателей</span>
              <b className={r.share > WIN_SHARE ? 'bad' : 'good'}>{open ? `${Math.round(r.share * 100)}%` : '—'}</b>
              <span className="small muted">цель: не выше {WIN_SHARE * 100}% {WIN_STREAK} дней, сейчас {r.streak}</span>
            </div>
            <div className="tile">
              <span className="small muted">цены: ваши / его</span>
              <b>
                {mine}% / {Math.round(r.priceIdx * 100)}%
              </b>
              <span className="small muted">от рекомендованных</span>
            </div>
          </div>
          <div className="small-title">Цены в {q(store.name)} на все товары</div>
          <div className="rival-prices" role="group" aria-label="Уровень цен точки">
            {[0.8, 0.85, 0.9, 1, 1.1].map((k) => (
              <button key={k} className={`gbtn small ${Math.abs(mine / 100 - k) < 0.015 ? 'green' : ''}`} onClick={() => level(k)}>
                {Math.round(k * 100)}%
              </button>
            ))}
          </div>
          <div className="rival-actions">
            {r.loyalty ? (
              <button className="gbtn" onClick={() => act((g) => dropLoyalty(g))}>
                Отключить карту лояльности
              </button>
            ) : (
              <button className="gbtn green" disabled={!open} onClick={() => act((g) => buyLoyalty(g))}>
                Карта лояльности за {rub(LOYALTY_COST)}
              </button>
            )}
            <button className="gbtn" disabled={!open} onClick={() => act((g) => buyoutRival(g))}>
              Выкупить его точку за {rub(buyout)}
            </button>
          </div>
          <p className="small muted">
            Карта: доля его покупателей меньше на 30%, но каждый вечер {LOYALTY_FEE * 100}% выручки сети уходит на скидки. Выкуп: дорого, зато сразу, и поток вашей точки +10% навсегда.
          </p>
        </>
      )}
    </section>
  )
}

/** Глава 5: поставщик сети и распределительный центр */
export function CitySection({ game }: { game: GameState }) {
  const c = game.campaign
  if (c.chapter < CITY_CHAPTER) return null
  const est = dcSavingsEstimate(game)
  const net = est.savings - DC_DAILY
  return (
    <section className="quest city-quest">
      <h3 className="sec-title">
        <UiIcon name="truck" size={26} /> Закупка сети
      </h3>
      <div className="sites" role="radiogroup" aria-label="Поставщик сети">
        {(Object.keys(SUPPLIERS) as SupplierId[]).map((id) => (
          <button key={id} role="radio" aria-checked={c.supplier === id} className={`site ${c.supplier === id ? 'on' : ''}`} onClick={() => act((g) => setSupplier(g, id))}>
            <b className="site-title">{SUPPLIERS[id].title}</b>
            <span className="small">{SUPPLIERS[id].text}</span>
            {id === 'bulk' && c.dc && <span className="small up">С РЦ — без задержки</span>}
          </button>
        ))}
      </div>
      {c.dc ? (
        <p className="small">
          Распределительный центр работает с {c.dc.day}-го дня: доставка бесплатная, закупка на 4% дешевле. Содержание {rub(DC_DAILY)} в день.
        </p>
      ) : (
        <>
          <p className="small muted">
            Распределительный центр: {rub(DC_COST)} сразу и {rub(DC_DAILY)} в день. По прошлой неделе он экономил бы {rub(est.savings)} в день (доставка {rub(est.fees)} + 4% от закупки на{' '}
            {rub(est.cogs)} в день) — {net >= 0 ? <b className="up">выгода {rub(net)} в день</b> : <b className="down">пока убыток {rub(-net)} в день</b>}. Окупается на большой сети.
          </p>
          <button className="gbtn green" onClick={() => act((g) => buildDC(g))}>
            Построить РЦ за {rub(DC_COST)}
          </button>
        </>
      )}
    </section>
  )
}

export function CollectionSection({ game }: { game: GameState }) {
  const got = game.campaign.achievements
  const n = ACHIEVEMENTS.filter((a) => got[a.id]).length
  return (
    <section className="collection">
      <h3 className="sec-title">
        <UiIcon name="star" size={26} /> Коллекция: {n} из {ACHIEVEMENTS.length}
      </h3>
      <p className="small muted">Достижения со значком магазина открывают украшения улицы: их видно на сцене.</p>
      <ul className="achv-grid">
        {ACHIEVEMENTS.map((a) => (
          <li key={a.id} className={got[a.id] ? 'on' : ''} title={a.text}>
            <UiIcon name={got[a.id] ? 'star' : 'lock'} size={26} />
            <b>{a.title}</b>
            <span>{got[a.id] ? `день ${got[a.id]}` : a.text}</span>
            {a.decor && (
              <em className="achv-decor" title="Открывает украшение улицы">
                <UiIcon name="store" size={16} />
              </em>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Решения по событиям: короткая лента в окне развития */
export function DecisionsList({ game }: { game: GameState }) {
  const d = game.campaign.decisions.slice(-5).reverse()
  if (!d.length) return null
  return (
    <p className="small muted">
      Решения: {d.map((x) => `день ${x.day} — ${x.title}: ${x.choice === 'skip' ? 'отказ' : x.label.toLowerCase()}`).join(' · ')}
    </p>
  )
}

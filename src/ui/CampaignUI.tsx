import { useEffect, useState } from 'react'
import { play } from '../game/sfx'
// Интерфейс кампании: событие с выбором, завершение главы, экран возвращения, цель дня на сцене,
// раздел «Глава» и «Коллекция» в окне развития.

import { BRAND_COST, BRAND_DEMAND, BRAND_QUALITY_COST, choosePath, connectDelivery, COURIER_DAILY, DELIVERY_COST, launchBrand, PATH_CHAPTER, PATHS, PREMIUM_COST, premiumIndex, raiseQuality, renovate } from '../engine/path'
import { availableProducts } from '../engine/engine'
import { CITIES, CITY_ORDER, finaleStats, LEVEL_MULT, MANAGERS, type ManagerId, networkValue, openCity, REGION_CHAPTER, upgradeCity, upgradeCost, cityIncome } from '../engine/regions'
import { robotsCover, robotsExtraDay, buildDC, CITY_CHAPTER, CITY_STORE_COST, DC_COST, DC_DAILY, dcSavingsEstimate, setSupplier, SUPPLIERS } from '../engine/city'
import { q, buyLoyalty, buyoutCost, buyoutRival, dropLoyalty, LOYALTY_COST, LOYALTY_FEE, myIndex, RIVAL_OWNER, rivalNextMove, setStorePriceLevel, WIN_SHARE, WIN_STREAK } from '../engine/rival'
import { Face } from '../game/Face'
import { ACHIEVEMENTS, CHAPTERS, LAST_CHAPTER, chapterDef, chapterTasks, goalProgress, nearestTask, resolveEvent, type Task } from '../engine/campaign'
import { availableCash, fmt } from '../engine/engine'
import type { GameEvent, GameMods, GameState, Goal, PathId, SupplierId } from '../engine/types'
import { UiIcon } from '../game/icons'
import { act, newGame } from '../store'
import { legacyOf } from '../engine/album'
import { num, rub } from './format'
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
  // первые 0,4 с после открытия нажатия не считаются: второй Enter или двойной тап не выбирает вариант вслепую
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    setArmed(false)
    const t = setTimeout(() => setArmed(true), 400)
    return () => clearTimeout(t)
  }, [ev.uid])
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
              <button key={c.id} className={`gbtn ${i === 0 ? 'green' : ''} event-choice`} onClick={() => {
                if (!armed) return
                const r = act((g) => resolveEvent(g, ev.uid, c.id))
                if (r?.ok) play('pick')
              }}>
                <b>{c.label}</b>
                <span>{c.hint}</span>
              </button>
            ))}
          </div>
          <button className="linkish" onClick={onLater} autoFocus data-autofocus>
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
          <Finale game={game} />
        )}
        <button className="gbtn green big" onClick={onClose} autoFocus>
          Дальше
        </button>
      </div>
    </div>
  )
}

/** Финал кампании: итоги и что дальше в свободной игре */
function Finale({ game }: { game: GameState }) {
  const f = finaleStats(game)
  return (
    <div className="chapter-next finale">
      <b>От ларька до сети — за {f.days} дн.</b>
      <div className="finale-grid">
        <div className="tile">
          <span className="small muted">Стоимость сети</span>
          <b>{rub(f.value)}</b>
        </div>
        <div className="tile">
          <span className="small muted">Выручка за всё время</span>
          <b>{rub(f.revenue)}</b>
        </div>
        <div className="tile">
          <span className="small muted">Точки и города</span>
          <b>
            {f.stores} точек · {f.cities} города
          </b>
        </div>
        <div className="tile">
          <span className="small muted">Звёзды и достижения</span>
          <b>
            ★ {f.stars} · {f.achievements} из {ACHIEVEMENTS.length}
          </b>
        </div>
      </div>
      <span>
        Путь: {f.path ? PATHS[f.path].title : '—'}. Решений по событиям: {f.decisions}. Дальше — свободная игра: цели недели, события и рекорды остаются. Другой путь в главе 6 — повод начать
        заново.
      </span>
      <SecondRun game={game} />
    </div>
  )
}

export const MODS: { id: Exclude<keyof GameMods, 'plus'>; title: string; text: string }[] = [
  { id: 'rent', title: 'Дорогая аренда', text: 'аренда всех точек в полтора раза выше — каждая точка должна окупаться' },
  { id: 'oneSupplier', title: 'Один поставщик', text: 'ни оптовика, ни распределительного центра, ни оптовых предложений' },
  { id: 'noRobots', title: 'Без роботов', text: 'все заказы — руками, автозаказ не включить' },
]

/** Второе прохождение с одним условием на выбор */
function SecondRun({ game }: { game: GameState }) {
  const [pick, setPick] = useState<Exclude<keyof GameMods, 'plus'> | null>(null)
  const [sure, setSure] = useState(false)
  return (
    <div className="second-run">
      <b>Новая игра+</b>
      <span className="small">Альбом, достижения, цвета, наряды и прозвища остаются. Особенность — «Бабушкина тетрадь»: подсказка, что купят завтра, с первого дня.</span>
      {sure ? (
        <div className="row">
          <button className="gbtn red" onClick={() => void newGame(undefined, { plus: true }, legacyOf(game))}>
            Да, начать заново
          </button>
          <button className="gbtn" onClick={() => setSure(false)}>
            Остаться
          </button>
        </div>
      ) : (
        <button className="gbtn green" onClick={() => setSure(true)}>
          Новая игра+…
        </button>
      )}
      {sure && <span className="small">Деньги и точки этой игры закончатся. Сохранение перезапишется.</span>}
      <b>Второе прохождение с условием</b>
      <div className="second-run-list" role="radiogroup" aria-label="Условие второго прохождения">
        {MODS.map((m) => (
          <button key={m.id} role="radio" aria-checked={pick === m.id} className={`gbtn small ${pick === m.id ? 'green' : ''}`} onClick={() => setPick(m.id)}>
            {m.title}
          </button>
        ))}
      </div>
      {pick && (
        <>
          <span className="small">{MODS.find((m) => m.id === pick)!.text}. Текущая игра заменится новой.</span>
          <button className="gbtn red" onClick={() => void newGame(undefined, { [pick]: true }, legacyOf(game))}>
            Начать заново: {MODS.find((m) => m.id === pick)!.title.toLowerCase()}
          </button>
        </>
      )}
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
      {ch.done && <Finale game={game} />}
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
  const next = rivalNextMove(game)
  return (
    <section className="quest rival-quest">
      <h3 className="sec-title">
        <UiIcon name="store" size={26} /> Конкурент: {q(r.name)}
      </h3>
      {r.closed ? (
        <>
          <p className="small">Закрылся на {r.closed}-й день. {r.loyalty ? 'Карта лояльности продолжает работать: каждый вечер списывает процент с выручки.' : ''}</p>
          {r.loyalty && (
            <button className="gbtn" onClick={() => act((g) => dropLoyalty(g))}>
              Отключить карту лояльности
            </button>
          )}
        </>
      ) : (
        <>
          <div className="rival-who">
            <Face who="rival" mood={next?.mood ?? 'calm'} />
            <div>
              <b>{RIVAL_OWNER}</b>, хозяин дискаунтера. Громкий, обидчивый, ходит по воскресеньям и всегда предупреждает накануне.
              {next && (
                <div className="rival-next">
                  Его ход в {next.day === game.day ? 'это воскресенье' : `${next.day}-й день`}: цены {next.priceIdx === r.priceIdx ? `останутся ${Math.round(r.priceIdx * 100)}%` : `${next.priceIdx < r.priceIdx ? 'вниз' : 'вверх'} до ${Math.round(next.priceIdx * 100)}%`}
                  {next.mood === 'angry' ? ' — злится, что теряет покупателей' : next.mood === 'broke' ? ' — денег почти нет, может и сдаться' : ''}.
                </div>
              )}
            </div>
          </div>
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
            Карта: доля его покупателей меньше на 40%, но пока он рядом, каждый вечер {LOYALTY_FEE * 100}% выручки сети уходит на скидки. 10 дней его доли не выше 35% — он уходит. Ценовая война: когда его бюджет кончится, поток вашей точки +5% навсегда.
          </p>
          <p className="small rival-buyout-note">
            <b>Выкуп выгоден, когда вы и так собираетесь расти:</b> его помещение станет вашей точкой (открытие новой стоит {rub(CITY_STORE_COST)}), его покупатели перейдут к вам (+4%), и конкурент исчезнет сегодня, без недель войны. Сейчас его бюджет {rub(Math.max(0, r.budget))}: когда ваши цены ниже его, бюджет тает, и выкуп дешевеет.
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
      <p className="small muted">
        Запас роботов «под прогноз»: {robotsCover(game) != null ? num(robotsCover(game)!) : '—'} дн.{c.supplier === 'bulk' && !c.dc ? ' С оптовой базой поставка идёт на день дольше — запаса нужно на день больше.' : ''}
      </p>
      <button className="gbtn" onClick={() => act((g) => robotsExtraDay(g))}>
        Роботам запас +1 день
      </button>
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

/** Глава 6: развилка и её действия */
export function PathSection({ game }: { game: GameState }) {
  const c = game.campaign
  const [pick, setPick] = useState<PathId | null>(null)
  if (c.chapter < PATH_CHAPTER) return null
  const cats = [...new Set(availableProducts(game).map((p) => p.category))]
  return (
    <section className="quest path-quest">
      <h3 className="sec-title">
        <UiIcon name="flag" size={26} /> Свой путь{c.path ? `: ${PATHS[c.path].title}` : ''}
      </h3>
      {!c.path ? (
        <>
          <p className="small muted">Выбирается один раз за игру. Цель главы зависит от пути.</p>
          <div className="sites" role="radiogroup" aria-label="Путь сети">
            {(Object.keys(PATHS) as PathId[]).map((id) => (
              <button key={id} role="radio" aria-checked={pick === id} className={`site ${pick === id ? 'on' : ''}`} onClick={() => setPick(id)}>
                <b className="site-title">{PATHS[id].title}</b>
                <span className="small">{PATHS[id].text}</span>
                <span className="small muted">Цель: {PATHS[id].how.toLowerCase()}.</span>
              </button>
            ))}
          </div>
          <button className="gbtn green" disabled={!pick} onClick={() => pick && act((g) => choosePath(g, pick))}>
            {pick ? `Выбрать «${PATHS[pick].title}» навсегда` : 'Выберите путь'}
          </button>
        </>
      ) : c.path === 'brand' ? (
        <>
          <p className="small muted">
            Закупка товаров марки на 10% дешевле. Спрос на них сейчас {Math.round(BRAND_DEMAND[c.quality] * 100)}% от обычного (качество {c.quality} из 2).
          </p>
          <div className="path-grid">
            {cats.map((cat) => (
              <button key={cat} className={`gbtn ${c.brands.includes(cat) ? 'green' : ''}`} disabled={c.brands.includes(cat)} onClick={() => act((g) => launchBrand(g, cat))}>
                {c.brands.includes(cat) ? `✓ ${cat}` : `${cat} — ${rub(BRAND_COST)}`}
              </button>
            ))}
          </div>
          {c.quality < 2 && (
            <button className="gbtn" disabled={!c.brands.length} onClick={((qualityNext) => () => act((g) => raiseQuality(g, qualityNext)))(c.quality + 1)}>
              Поднять качество до {c.quality + 1} за {rub(BRAND_QUALITY_COST)}
            </button>
          )}
        </>
      ) : c.path === 'delivery' ? (
        <>
          <p className="small muted">
            Рейтинг {c.rating.toFixed(2).replace('.', ',')} из 5: растёт, когда в подключённых точках почти никто не уходит ни с чем, и падает, когда полки пустые. Курьеры — {rub(COURIER_DAILY)} в день на точку.
          </p>
          {c.rating < 4.5 && (
            <button className="gbtn" onClick={() => act((g) => robotsExtraDay(g))}>
              Роботам запас +1 день (сейчас {robotsCover(game) != null ? num(robotsCover(game)!) : '—'} дн.)
            </button>
          )}
          <div className="path-grid">
            {game.stores.map((st) => {
              const on = c.pathStores.includes(st.id)
              return (
                <button key={st.id} className={`gbtn ${on ? 'green' : ''}`} disabled={on} onClick={() => act((g) => connectDelivery(g, st.id))}>
                  {on ? `✓ ${st.name}` : `${st.name} — ${rub(DELIVERY_COST)}`}
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <>
          <p className="small muted">
            В точках с ремонтом цены почти не отпугивают покупателей. Средний уровень цен в них: {Math.round(premiumIndex(game) * 100)}% — поднимите в окне «Склад» или кнопками ниже.
          </p>
          <div className="path-grid">
            {game.stores.map((st) => (
              <div key={st.id} className="path-store">
                <b className="small">{st.name}</b>
                {st.premium ? (
                  <span className="rival-prices">
                    {[1.1, 1.2, 1.3].map((k) => (
                      <button key={k} className="gbtn" onClick={() => act((g) => setStorePriceLevel(g, st.id, k))}>
                        {Math.round(k * 100)}%
                      </button>
                    ))}
                  </span>
                ) : (
                  <button className="gbtn" onClick={() => act((g) => renovate(g, st.id))}>
                    Ремонт за {rub(PREMIUM_COST)}
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

/** Глава 7: филиалы в новых городах */
export function RegionSection({ game }: { game: GameState }) {
  const c = game.campaign
  const [manager, setManager] = useState<ManagerId>('local')
  if (c.chapter < REGION_CHAPTER) return null
  return (
    <section className="quest region-quest">
      <h3 className="sec-title">
        <UiIcon name="chain" size={26} /> Новые города
      </h3>
      <p className="small muted">
        Стоимость сети сейчас {rub(networkValue(game))}{c.records.week > 0 ? ` · рекорд недели ${rub(c.records.week)}` : ''}. Доход филиала приходит в кассу каждый вечер.
      </p>
      <div className="small-title">Кого ставить управляющим в новый филиал</div>
      <div className="sites" role="radiogroup" aria-label="Управляющий">
        {(Object.keys(MANAGERS) as ManagerId[]).map((id) => (
          <button key={id} role="radio" aria-checked={manager === id} className={`site ${manager === id ? 'on' : ''}`} onClick={() => setManager(id)}>
            <b className="site-title">{MANAGERS[id].title}</b>
            <span className="small">{MANAGERS[id].text}</span>
          </button>
        ))}
      </div>
      <div className="path-grid">
        {CITY_ORDER.map((id) => {
          const def = CITIES[id]
          const city = c.cities.find((x) => x.id === id)
          // уровень на момент отрисовки: второй клик по той же кнопке не купит следующий
          const cityNext = (city?.level ?? 0) + 1
          return (
            <div key={id} className="path-store city-card">
              <b>{def.title}</b>
              <span className="small muted">{def.text}</span>
              {city ? (
                <>
                  <span className="small">
                    Уровень {city.level} · {MANAGERS[city.manager].title.toLowerCase()} · сегодня около {rub(cityIncome(game, id))}
                  </span>
                  {city.level < LEVEL_MULT.length - 1 && (
                    <button className="gbtn" onClick={() => act((g) => upgradeCity(g, id, cityNext))}>
                      Расширить за {rub(upgradeCost(id))}
                    </button>
                  )}
                </>
              ) : (
                <button className="gbtn green" onClick={() => act((g) => openCity(g, id, manager))}>
                  Открыть за {rub(def.cost)}
                </button>
              )}
            </div>
          )
        })}
      </div>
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
      Решения: {d.map((x) => `день ${x.day} — ${x.title.replace(/[?!.]$/, '')}: ${x.choice === 'skip' ? 'отказ' : x.label.toLowerCase()}`).join(' · ')}
    </p>
  )
}

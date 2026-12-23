import type React from 'react'
import { useState } from 'react'
import { ALBUM_DECOR, ALBUM_EVENTS, ALBUM_PEOPLE, albumCount, albumOf, albumTotal } from '../engine/album'
import { PRODUCTS } from '../engine/catalog'
import { ENDINGS } from '../engine/story'
import { Face, type FaceId } from '../game/Face'
import { ACHIEVEMENTS, nearest, type AchievementDef } from '../engine/achievements'
import { GROWTH, growStore, nextGrowth, renameStore, setNick, setOutfit, setStoreColor } from '../engine/growth'
import { availableCash, availableProducts } from '../engine/engine'
import { BRANCHES, buyUpgrade, haggle, haggleReady, has, pointsLeft, PROMO_COST, respec, RESPEC_COST, startPromo, toggleNight, UPG_BY_ID, UPGRADES, type Branch } from '../engine/tree'
import { COLORS, levelInfo, MAX_LEVEL, NICKS, OUTFITS, ownedLooks, ownerNick, REWARDS, unlocked, xpFor, xpParts } from '../engine/progress'
import type { GameState, ProductId } from '../engine/types'
import { ProductIcon, UiIcon, type UiIconName } from '../game/icons'
import { act } from '../store'
import { StoryPanel } from './StoryUI'
import { num } from './format'

/** Полоса уровня на главном экране: уровень, прогресс и следующая награда — всегда видны */
export function OwnerStrip({ game, onOpen }: { game: GameState; onOpen: () => void }) {
  const li = levelInfo(game)
  const nick = ownerNick(game)
  const pct = Math.round((li.into / li.need) * 100)
  return (
    <button className="owner-strip" onClick={onOpen} aria-label={`Уровень владельца ${li.level}. ${li.next ? `Следующая награда: ${li.next.title}` : 'Все уровни пройдены'}`} data-tut="owner-level">
      <span className="os-level">
        <b>{li.level}</b>
        <small>ур.</small>
      </span>
      <span className="os-main">
        <span className="os-bar">
          <span style={{ width: `${pct}%` }} />
        </span>
        <span className="os-next">
          {nick && <em>{nick} · </em>}
          {li.next ? `дальше: ${li.next.title}` : 'все 30 уровней'}
        </span>
      </span>
    </button>
  )
}

export function AchBadge({ a, got, size = 40 }: { a: AchievementDef; got: boolean; size?: number }) {
  const hidden = a.secret && !got
  return (
    <span className="ach-badge" style={{ width: size, height: size, background: got ? a.icon.color : '#d9ccb0' }} aria-hidden="true">
      {hidden ? <b>?</b> : a.icon.product ? <ProductIcon id={a.icon.product} size={size * 0.62} /> : <UiIcon name={(a.icon.ui ?? 'star') as UiIconName} size={size * 0.62} />}
    </span>
  )
}

type Tab = 'level' | 'ach' | 'story' | 'album' | 'look'

/** Окно «Прогресс»: уровень и награды, достижения, внешний вид */
export function ProgressTab({ game }: { game: GameState }) {
  const [tab, setTab] = useState<Tab>('level')
  return (
    <div className="tab-body progress-tab">
      <div className="ptabs" role="tablist">
        {(
          [
            ['level', 'Уровень'],
            ['ach', 'Достижения'],
            ['story', 'История'],
            ['album', 'Альбом'],
            ['look', 'Свой стиль'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`gbtn small ${tab === id ? 'green' : ''}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'level' && <LevelPanel game={game} />}
      {tab === 'ach' && <AchPanel game={game} />}
      {tab === 'story' && <StoryPanel game={game} />}
      {tab === 'album' && <AlbumPanel game={game} />}
      {tab === 'look' && <LookPanel game={game} />}
    </div>
  )
}

function LevelPanel({ game }: { game: GameState }) {
  const li = levelInfo(game)
  return (
    <>
      <section className="quest">
        <h3 className="sec-title">
          Уровень {li.level} из {MAX_LEVEL}
        </h3>
        <div className="os-bar big">
          <span style={{ width: `${Math.round((li.into / li.need) * 100)}%` }} />
        </div>
        <p className="small">
          Опыт {num(li.xp)}
          {li.next ? ` · до ${li.level + 1}-го уровня ещё ${num(xpFor(li.level + 1) - li.xp)}` : ''}. Опыт дают дела: цели, решения, новые точки, главы, достижения. Перемотка и касания опыта не дают, а на деньги уровень не влияет.
        </p>
        <ul className="xp-parts">
          {xpParts(game)
            .filter((p) => p.xp > 0)
            .map((p) => (
              <li key={p.label}>
                <span>{p.label}</span>
                <b>{num(p.xp)}</b>
              </li>
            ))}
        </ul>
      </section>
      <ol className="reward-list">
        {Array.from({ length: MAX_LEVEL - 1 }, (_, i) => i + 2).map((l) => {
          const r = REWARDS[l]
          const got = l <= li.level
          return (
            <li key={l} className={got ? 'on' : l === li.level + 1 ? 'next' : ''}>
              <span className="rl-n">{l}</span>
              <span className="rl-text">
                <b>{r.title}</b>
                <small>{r.text}</small>
              </span>
              <UiIcon name={got ? 'check' : 'lock'} size={20} />
            </li>
          )
        })}
      </ol>
    </>
  )
}

function AchPanel({ game }: { game: GameState }) {
  const now = game.campaign.achievements
  const got: Record<string, number> = { ...(game.legacy?.achievements ?? {}), ...now }
  const n = ACHIEVEMENTS.filter((a) => got[a.id]).length
  const near = nearest(game)
  return (
    <>
      <section className="quest">
        <h3 className="sec-title">
          Достижения: {n} из {ACHIEVEMENTS.length}
        </h3>
        <div className="os-bar big">
          <span style={{ width: `${Math.round((n / ACHIEVEMENTS.length) * 100)}%` }} />
        </div>
        {near.length > 0 && (
          <>
            <div className="small-title">Ближе всего</div>
            <ul className="ach-near">
              {near.map(({ a, cur, target }) => (
                <li key={a.id}>
                  <AchBadge a={a} got={false} size={34} />
                  <span>
                    <b>{a.title}</b>
                    <small>{a.text}</small>
                  </span>
                  <em>
                    {num(cur)} / {num(target)}
                  </em>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="small muted">Награда за каждое — украшение улицы или прозвище. Секретные видно, только когда получите.</p>
      </section>
      <ul className="ach-grid">
        {ACHIEVEMENTS.map((a) => {
          const on = !!got[a.id]
          const hidden = a.secret && !on
          return (
            <li key={a.id} className={on ? 'on' : ''}>
              <AchBadge a={a} got={on} />
              <b>{hidden ? 'Секрет' : a.title}</b>
              <small>{hidden ? 'Узнаете, когда получите' : on ? `${a.text}. ${now[a.id] ? `День ${now[a.id]}` : 'Из прошлой игры'}` : a.text}</small>
              {!hidden && <em className="ach-reward">{a.decor ? 'украшение улицы' : 'прозвище'}</em>}
            </li>
          )
        })}
      </ul>
    </>
  )
}

function LookPanel({ game }: { game: GameState }) {
  const own = ownedLooks(game)
  const looks = game.campaign.looks
  const [storeId, setStoreId] = useState(game.stores[0].id)
  const store = game.stores.find((s) => s.id === storeId) ?? game.stores[0]
  const [name, setName] = useState('')
  const achNicks = ACHIEVEMENTS.filter((a) => (game.campaign.achievements[a.id] || game.legacy?.achievements[a.id]) && !a.decor)
  return (
    <>
      <section className="quest">
        <h3 className="sec-title">Точка</h3>
        {game.stores.length > 1 && (
          <select className="gselect" value={store.id} onChange={(e) => setStoreId(e.target.value)} aria-label="Какая точка">
            {game.stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <form
          className="rename"
          onSubmit={(e) => {
            e.preventDefault()
            const r = act((g) => renameStore(g, store.id, name))
            if (r && r.ok) setName('')
          }}
        >
          <input className="ginput" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder={store.name} aria-label="Новое имя точки" />
          <button className="gbtn small" disabled={name.trim().length < 2}>
            Назвать
          </button>
        </form>
        <div className="small-title">Цвет навеса</div>
        <div className="swatches" role="radiogroup" aria-label="Цвет навеса">
          {Object.entries(COLORS).map(([id, c]) => {
            const open = own.colors.includes(id)
            const on = (looks.colors[store.id] ?? 'base') === id
            return (
              <button key={id} role="radio" aria-checked={on} disabled={!open} className={`swatch ${on ? 'on' : ''}`} onClick={() => act((g) => setStoreColor(g, store.id, id))} title={open ? c.title : `${c.title}: откроется на уровне`}>
                <span style={{ background: id === 'base' ? 'repeating-linear-gradient(90deg,#e2553e 0 8px,#fff4dc 8px 16px)' : `repeating-linear-gradient(90deg,${c.c1} 0 8px,${c.c2} 8px 16px)` }} />
                <small>{open ? c.title : <UiIcon name="lock" size={14} />}</small>
              </button>
            )
          })}
        </div>
      </section>
      <section className="quest">
        <h3 className="sec-title">Наряд продавца</h3>
        <div className="swatches" role="radiogroup" aria-label="Наряд продавца">
          {Object.entries(OUTFITS).map(([id, o]) => {
            const open = own.outfits.includes(id)
            return (
              <button key={id} role="radio" aria-checked={looks.outfit === id} disabled={!open} className={`swatch ${looks.outfit === id ? 'on' : ''}`} onClick={() => act((g) => setOutfit(g, id))}>
                <span style={{ background: o.stripe ? `repeating-linear-gradient(0deg,${o.apron} 0 6px,${o.stripe} 6px 10px)` : o.apron }} />
                <small>{open ? o.title : <UiIcon name="lock" size={14} />}</small>
              </button>
            )
          })}
        </div>
      </section>
      <section className="quest">
        <h3 className="sec-title">Прозвище</h3>
        {own.nicks.length + achNicks.length === 0 ? (
          <p className="small muted">Первое прозвище — на 6-м уровне или за достижение.</p>
        ) : (
          <div className="nick-list" role="radiogroup" aria-label="Прозвище">
            {own.nicks.map((id) => (
              <button key={id} role="radio" aria-checked={looks.nick === id} className={`gbtn small ${looks.nick === id ? 'green' : ''}`} onClick={() => act((g) => setNick(g, id))}>
                {NICKS[id]}
              </button>
            ))}
            {achNicks.map((a) => (
              <button key={a.id} role="radio" aria-checked={looks.nick === `a:${a.id}`} className={`gbtn small ${looks.nick === `a:${a.id}` ? 'green' : ''}`} onClick={() => act((g) => setNick(g, `a:${a.id}`))}>
                {a.title}
              </button>
            ))}
          </div>
        )}
      </section>
    </>
  )
}

/** Рост точки в «Развитии»: следующий уровень — эффект и вид видны до покупки */
export function StoreGrowthSection({ game, storeId }: { game: GameState; storeId: string }) {
  if (!unlocked(game, 'growth')) return null
  const store = game.stores.find((s) => s.id === storeId) ?? game.stores[0]
  const lv = store.growth ?? 0
  const next = nextGrowth(store)
  return (
    <section className="quest growth-quest">
      <h3 className="sec-title">
        <UiIcon name="up" size={26} /> Рост точки: {store.name}
      </h3>
      <ol className="growth-steps" aria-label="Уровни роста точки">
        {GROWTH.map((g) => (
          <li key={g.n} className={g.n <= lv ? 'on' : g.n === lv + 1 ? 'next' : ''}>
            <span className="rl-n">{g.n}</span>
            <span className="rl-text">
              <b>{g.title}</b>
              <small>
                {g.effect}. На улице: {g.look}.
              </small>
            </span>
          </li>
        ))}
      </ol>
      {next ? (
        <button className="gbtn green" disabled={availableCash(game) < next.cost} onClick={() => act((g) => growStore(g, store.id, next.n))}>
          {next.title} за {num(next.cost)} ₽
        </button>
      ) : (
        <p className="small">Точка выросла до конца.</p>
      )}
      {next && availableCash(game) < next.cost && <p className="small muted">Свободно {num(Math.max(0, availableCash(game)))} ₽ — не хватает.</p>}
    </section>
  )
}

/** Дерево улучшений в «Развитии»: ветки, очки, действия купленных улучшений, сброс за деньги */
export function TreeSection({ game, storeId }: { game: GameState; storeId: string }) {
  const [promo, setPromo] = useState('')
  if (!unlocked(game, 'tree')) return null
  const left = pointsLeft(game)
  const store = game.stores.find((s) => s.id === storeId) ?? game.stores[0]
  const night = game.campaign.night?.includes(store.id)
  const products = availableProducts(game)
  return (
    <section className="quest tree-quest">
      <h3 className="sec-title">
        <UiIcon name="up" size={26} /> Улучшения · очков: {left}
      </h3>
      <p className="small muted">Очки дают уровни владельца. На всё дерево их не хватит — выбирайте, как будете играть.</p>
      <div className="tree-branches">
        {(Object.keys(BRANCHES) as Branch[]).map((b) => (
          <div key={b} className="tree-branch">
            <div className="small-title">{BRANCHES[b]}</div>
            {UPGRADES.filter((u) => u.branch === b).map((u) => {
              const got = has(game, u.id)
              const blocked = !!u.needs && !has(game, u.needs)
              return (
                <button key={u.id} className={`tree-node ${got ? 'on' : ''}`} disabled={got || blocked || left < u.cost} onClick={() => act((g) => buyUpgrade(g, u.id))}>
                  <b>
                    {u.title} <em>{got ? '✓' : `${u.cost} оч.`}</em>
                  </b>
                  <small>
                    {u.text}
                    {blocked ? `. Нужно «${UPG_BY_ID[u.needs!].title}»` : ''}
                  </small>
                </button>
              )
            })}
          </div>
        ))}
      </div>
      {(has(game, 't_haggle') || has(game, 't_promo') || has(game, 't_night')) && (
        <div className="tree-actions">
          {has(game, 't_haggle') && (
            <button className="gbtn" disabled={!haggleReady(game)} onClick={() => act((g) => haggle(g))}>
              {haggleReady(game) ? 'Поторговаться: заказы сегодня −8%' : `Торг — снова с ${(game.campaign.haggle ?? 0) + 7}-го дня`}
            </button>
          )}
          {has(game, 't_night') && (
            <button className={`gbtn ${night ? 'green' : ''}`} onClick={() => act((g) => toggleNight(g, store.id))}>
              {night ? `${store.name}: до полуночи ✓` : `${store.name}: работать до полуночи`}
            </button>
          )}
          {has(game, 't_promo') && (
            <form
              className="rename"
              onSubmit={(e) => {
                e.preventDefault()
                if (promo) act((g) => startPromo(g, store.id, promo as ProductId))
              }}
            >
              <select className="gselect" value={promo} onChange={(e) => setPromo(e.target.value)} aria-label="Товар для акции">
                <option value="">Акция на завтра: какой товар?</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button className="gbtn small" disabled={!promo}>
                {PROMO_COST} ₽
              </button>
            </form>
          )}
        </div>
      )}
      {(game.campaign.tree?.length ?? 0) > 0 && <Respec />}
    </section>
  )
}

/** Альбом: открывается на 12-м уровне; в новой игре+ — сразу, он общий для всех игр */
function AlbumPanel({ game }: { game: GameState }) {
  if (!unlocked(game, 'album') && !game.legacy) return <p className="small">Альбом откроется на 12-м уровне владельца. В нём — люди, товары, украшения и события, которые вы встретили.</p>
  const a = albumOf(game)
  const group = (title: string, items: { id: string; title: string; icon: React.ReactNode }[], have: string[]) => (
    <section className="quest">
      <h3 className="sec-title">
        {title}: {have.length} из {items.length}
      </h3>
      <ul className="album-grid">
        {items.map((it) => {
          const on = have.includes(it.id)
          return (
            <li key={it.id} className={on ? 'on' : ''}>
              {on ? it.icon : <span className="face-lock">?</span>}
              <small>{on ? it.title : 'не встречено'}</small>
            </li>
          )
        })}
      </ul>
    </section>
  )
  return (
    <>
      <p className="small">
        Собрано {albumCount(game)} из {albumTotal()}. Альбом переходит в новую игру+.
        {game.legacy ? ` Игр пройдено: ${game.legacy.runs}. Концовки: ${game.legacy.endings.length ? game.legacy.endings.map((e) => `«${ENDINGS[e as keyof typeof ENDINGS]?.title ?? e}»`).join(', ') : 'нет'}.` : ''}
      </p>
      {group('Люди', ALBUM_PEOPLE.map((p) => ({ id: p.id, title: p.name, icon: <Face who={(p.face as FaceId) ?? 'hero'} size={40} /> })), a.people)}
      {group('Товары', PRODUCTS.map((p) => ({ id: p.id, title: p.name, icon: <ProductIcon id={p.id} size={36} /> })), a.goods)}
      {group('Украшения', ALBUM_DECOR.map((d) => ({ id: d.id, title: d.title, icon: <UiIcon name="star" size={30} /> })), a.decor)}
      {group('События', ALBUM_EVENTS.map((e) => ({ id: e.id, title: e.title, icon: <UiIcon name="flag" size={30} /> })), a.events)}
    </>
  )
}

/** Сброс дерева стоит денег — второй шаг подтверждения, чтобы не сбросить случайным касанием */
function Respec() {
  const [sure, setSure] = useState(false)
  return sure ? (
    <div className="row">
      <button className="gbtn small red" onClick={() => { act((g) => respec(g)); setSure(false) }}>
        Да, сбросить за {num(RESPEC_COST)} ₽
      </button>
      <button className="gbtn small" onClick={() => setSure(false)}>
        Оставить
      </button>
    </div>
  ) : (
    <button className="gbtn small" onClick={() => setSure(true)}>
      Сбросить улучшения…
    </button>
  )
}

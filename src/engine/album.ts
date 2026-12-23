// Альбом: люди, товары, украшения и события, которые игрок встретил. И наследие для новой игры+:
// альбом, достижения и внешний вид переходят в следующую игру, деньги и точки — нет.

import { ACHIEVEMENTS } from './achievements'
import { PRODUCTS } from './catalog'
import { LAST_CHAPTER } from './campaign'
import { REGULARS } from './street'
import { CAST, SCENE_BY_ID, type Who } from './story'
import { ownedLooks } from './progress'
import type { EventKind, GameState } from './types'

export interface Album {
  people: string[]
  goods: string[]
  decor: string[]
  events: string[]
}

/** Что можно собрать: герои сюжета и постоянные покупатели, товары, украшения, виды событий */
export const ALBUM_PEOPLE: { id: string; name: string; face: string }[] = [
  ...(Object.keys(CAST) as Who[]).filter((w) => w !== 'hero').map((w) => ({ id: w, name: CAST[w].name, face: CAST[w].face })),
  ...REGULARS.filter((r) => r.id !== 'valya').map((r) => ({ id: r.id, name: r.name, face: r.id })),
]

export const ALBUM_DECOR: { id: string; title: string }[] = [
  ...ACHIEVEMENTS.filter((a) => a.decor).map((a) => ({ id: a.decor!, title: a.title })),
  { id: 'geranium', title: 'Герань в горшке' },
  { id: 'bike', title: 'Велосипед' },
  { id: 'board', title: 'Меловая доска' },
  { id: 'birdhouse', title: 'Скворечник' },
  { id: 'soda', title: 'Автомат с газировкой' },
]

export const ALBUM_EVENTS: { id: EventKind; title: string }[] = [
  { id: 'feature', title: 'Товар дня у входа' },
  { id: 'rush', title: 'Час пик у остановки' },
  { id: 'regular', title: 'Просьба постоянного покупателя' },
  { id: 'wholesale', title: 'Оптовая партия' },
  { id: 'ad', title: 'Реклама в газете' },
  { id: 'fair', title: 'Ярмарка' },
  { id: 'heat', title: 'Жара' },
  { id: 'fridge', title: 'Сломался холодильник' },
  { id: 'inspection', title: 'Проверка' },
  { id: 'supply', title: 'Срыв поставки' },
  { id: 'holiday', title: 'Праздник' },
  { id: 'contract', title: 'Договор с поставщиком' },
  { id: 'branch', title: 'Управляющий филиала' },
]

export function albumTotal(): number {
  return ALBUM_PEOPLE.length + PRODUCTS.length + ALBUM_DECOR.length + ALBUM_EVENTS.length
}

/** Альбом этой игры плюс унаследованный */
export function albumOf(s: GameState): Album {
  const c = s.campaign
  const met = new Set<string>()
  for (const id of c.story?.order ?? []) for (const l of SCENE_BY_ID[id]?.lines ?? []) if (l.who !== 'hero') met.add(l.who)
  for (const id of Object.keys(c.regulars ?? {})) met.add(id)
  const decor = new Set<string>(ownedLooks(s).decor)
  for (const a of ACHIEVEMENTS) if (a.decor && c.achievements[a.id]) decor.add(a.decor)
  const events = new Set<string>(c.decisions.map((d) => d.kind))
  const goods = PRODUCTS.filter((p) => (c.sold[p.id] ?? 0) > 0).map((p) => p.id)
  const leg = s.legacy?.album
  const union = (a: Iterable<string>, b?: string[]) => [...new Set([...a, ...(b ?? [])])]
  return {
    people: union(met, leg?.people).filter((id) => ALBUM_PEOPLE.some((p) => p.id === id)),
    goods: union(goods, leg?.goods),
    decor: union(decor, leg?.decor),
    events: union(events, leg?.events).filter((id) => ALBUM_EVENTS.some((e) => e.id === id)),
  }
}

export function albumCount(s: GameState): number {
  const a = albumOf(s)
  return a.people.length + a.goods.length + a.decor.length + a.events.length
}

/** Новая игра+ доступна после финала */
export function canNewGamePlus(s: GameState): boolean {
  return s.campaign.chapter > LAST_CHAPTER
}

/** Что переходит в новую игру+: альбом, достижения, внешний вид, концовки */
export function legacyOf(s: GameState): NonNullable<GameState['legacy']> {
  const own = ownedLooks(s)
  const prev = s.legacy
  const ach = { ...(prev?.achievements ?? {}) }
  for (const [id, d] of Object.entries(s.campaign.achievements)) ach[id] ??= d
  const endings = [...new Set([...(prev?.endings ?? []), ...(s.campaign.story?.ending ? [s.campaign.story.ending] : [])])]
  return {
    runs: (prev?.runs ?? 0) + 1,
    achievements: ach,
    album: albumOf(s),
    looks: { colors: own.colors, outfits: own.outfits, decor: own.decor, nicks: own.nicks },
    endings,
  }
}

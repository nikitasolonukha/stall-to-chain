// Уровень владельца: опыт только за дела, 30 уровней, на каждом — видимая или полезная награда.
// Опыт считается из состояния игры, поэтому старое сохранение сразу получает честный уровень.
// На деньги уровень не влияет: награды — внешний вид, прозвища и доступ к новым системам.

import { ACH_BY_ID } from './achievements'
import { LAST_CHAPTER } from './campaign'
import type { GameState } from './types'

export const MAX_LEVEL = 30

export const XP = { star: 10, achievement: 40, decision: 15, chapter: 100, store: 60, city: 80, scene: 10, regular: 20 } as const

export interface XpPart {
  label: string
  xp: number
}

/** Опыт по видам дел — для подсказки «за что начислено» */
export function xpParts(state: GameState): XpPart[] {
  const c = state.campaign
  const chapters = Math.min(LAST_CHAPTER, c.chapter - 1)
  const stores = (state.stage !== 'stall' ? 1 : 0) + Math.max(0, state.stores.length - 1)
  const regulars = Object.values(c.regulars ?? {}).filter((r) => r.yes).length
  return [
    { label: 'Звёзды за цели и главы', xp: c.stars * XP.star },
    { label: 'Достижения', xp: Object.keys(c.achievements).length * XP.achievement },
    { label: 'Решения по событиям', xp: (c.deeds?.decisions ?? 0) * XP.decision },
    { label: 'Пройденные главы', xp: chapters * XP.chapter },
    { label: 'Магазин и новые точки', xp: stores * XP.store },
    { label: 'Филиалы в городах', xp: (c.cities?.length ?? 0) * XP.city },
    { label: 'Выборы в историях', xp: (c.deeds?.scenes ?? 0) * XP.scene },
    { label: 'Постоянные покупатели', xp: regulars * XP.regular },
  ]
}

export function xpOf(state: GameState): number {
  return xpParts(state).reduce((s, p) => s + p.xp, 0)
}

/** Сколько опыта нужно, чтобы достичь уровня L (уровень 1 — с нуля) */
export function xpFor(level: number): number {
  const n = Math.max(0, level - 1)
  return Math.round((90 * n + 3.2 * n * n) / 10) * 10
}

export function levelOf(xp: number): number {
  let l = 1
  while (l < MAX_LEVEL && xp >= xpFor(l + 1)) l++
  return l
}

export interface LevelInfo {
  level: number
  xp: number
  /** опыт от начала уровня и сколько нужно до следующего */
  into: number
  need: number
  next: Reward | null
}

export function levelInfo(state: GameState): LevelInfo {
  const xp = xpOf(state)
  const level = levelOf(xp)
  const max = level >= MAX_LEVEL
  return { level, xp, into: max ? 1 : xp - xpFor(level), need: max ? 1 : xpFor(level + 1) - xpFor(level), next: max ? null : REWARDS[level + 1] }
}

// ───────────────────────── награды ─────────────────────────

export type RewardKind = 'color' | 'outfit' | 'decor' | 'nick' | 'unlock' | 'point'

export interface Reward {
  kind: RewardKind
  id: string
  title: string
  /** что и где игрок увидит */
  text: string
  /** очко дерева вместе с наградой */
  point?: boolean
}

export const COLORS: Record<string, { title: string; c1: string; c2: string }> = {
  base: { title: 'Как было', c1: '', c2: '' },
  cherry: { title: 'Вишнёвый', c1: '#b3263a', c2: '#fff4dc' },
  sea: { title: 'Морская волна', c1: '#1f8a8a', c2: '#e8fbf7' },
  gold: { title: 'Золотой', c1: '#e0a800', c2: '#fff7d6' },
  neon: { title: 'Ночной неон', c1: '#7b2ff7', c2: '#ff5fa2' },
}

export const OUTFITS: Record<string, { title: string; apron: string; stripe?: string; hat?: string; jacket?: boolean }> = {
  base: { title: 'Зелёный фартук', apron: '#3ca55c' },
  stripes: { title: 'Полосатый фартук', apron: '#e2553e', stripe: '#fff4dc' },
  vest: { title: 'Жилет с бейджем', apron: '#2f5d8a', stripe: '#f5b700' },
  cap: { title: 'Кепка с логотипом', apron: '#3ca55c', hat: '#f5b700' },
  suit: { title: 'Пиджак управляющего', apron: '#3b3f4a', jacket: true },
}

export const NICKS: Record<string, string> = {
  yard: 'Хозяин двора',
  veteran: 'Сетевик со стажем',
  legend: 'Легенда района',
}

/** Награда за каждый уровень, без пустых. Индекс — уровень. */
export const REWARDS: Record<number, Reward> = {
  1: { kind: 'unlock', id: 'start', title: 'Свой ларёк', text: 'Начало пути' },
  2: { kind: 'color', id: 'cherry', title: 'Цвет навеса «Вишнёвый»', text: 'Выберите цвет навеса: полоса уровня → «Свой стиль»' },
  3: { kind: 'outfit', id: 'stripes', title: 'Полосатый фартук', text: 'Продавец за прилавком' },
  4: { kind: 'decor', id: 'geranium', title: 'Герань в горшке', text: 'У входа в точку' },
  5: { kind: 'unlock', id: 'growth', title: 'Рост точки', text: 'Вывеска, витрина, касса, зал, фасад — у каждой точки 5 уровней' },
  6: { kind: 'nick', id: 'yard', title: 'Прозвище «Хозяин двора»', text: 'На полосе уровня и карточке' },
  7: { kind: 'color', id: 'sea', title: 'Цвет навеса «Морская волна»', text: 'Выберите цвет навеса: полоса уровня → «Свой стиль»' },
  8: { kind: 'unlock', id: 'tree', title: 'Дерево улучшений', text: 'Торговля, Команда, Город — первое очко уже есть', point: true },
  9: { kind: 'point', id: 'p9', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  10: { kind: 'decor', id: 'bike', title: 'Велосипед у входа', text: 'У входа в точку' },
  11: { kind: 'outfit', id: 'vest', title: 'Жилет с бейджем', text: 'Продавец за прилавком' },
  12: { kind: 'unlock', id: 'album', title: 'Альбом и очко улучшений', text: 'Люди, товары, украшения и события, которые вы встретили', point: true },
  13: { kind: 'point', id: 'p13', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  14: { kind: 'color', id: 'gold', title: 'Цвет навеса «Золотой»', text: 'Выберите цвет навеса: полоса уровня → «Свой стиль»' },
  15: { kind: 'point', id: 'p15', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  16: { kind: 'decor', id: 'board', title: 'Меловая доска с ценами', text: 'У входа в точку' },
  17: { kind: 'point', id: 'p17', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  18: { kind: 'outfit', id: 'cap', title: 'Кепка с логотипом', text: 'Продавец за прилавком' },
  19: { kind: 'point', id: 'p19', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  20: { kind: 'nick', id: 'veteran', title: 'Прозвище «Сетевик со стажем»', text: 'На полосе уровня и карточке' },
  21: { kind: 'point', id: 'p21', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  22: { kind: 'decor', id: 'birdhouse', title: 'Скворечник', text: 'На дереве у точки' },
  23: { kind: 'point', id: 'p23', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  24: { kind: 'color', id: 'neon', title: 'Цвет навеса «Ночной неон»', text: 'Выберите цвет навеса: полоса уровня → «Свой стиль»' },
  25: { kind: 'point', id: 'p25', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  26: { kind: 'outfit', id: 'suit', title: 'Пиджак управляющего', text: 'Продавец за прилавком' },
  27: { kind: 'point', id: 'p27', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  28: { kind: 'decor', id: 'soda', title: 'Автомат с газировкой', text: 'У входа в точку' },
  29: { kind: 'point', id: 'p29', title: 'Очко улучшений', text: 'Потратьте в дереве', point: true },
  30: { kind: 'nick', id: 'legend', title: 'Прозвище «Легенда района» и золотая вывеска', text: 'Вывеска и карточка' },
}

export function unlocked(state: GameState, id: 'growth' | 'tree' | 'album'): boolean {
  const lv = levelInfo(state).level
  return lv >= (id === 'growth' ? 5 : id === 'tree' ? 8 : 12)
}

/** Очки дерева, полученные за уровни */
export function treePoints(level: number): number {
  let n = 0
  for (let l = 2; l <= level; l++) if (REWARDS[l].point) n++
  return n
}

/** Что из внешнего вида открыто: уровни плюс украшения за достижения */
export function ownedLooks(state: GameState): { colors: string[]; outfits: string[]; decor: string[]; nicks: string[] } {
  const lv = levelInfo(state).level
  const colors = ['base']
  const outfits = ['base']
  const decor: string[] = []
  const nicks: string[] = []
  for (let l = 2; l <= lv; l++) {
    const r = REWARDS[l]
    if (r.kind === 'color') colors.push(r.id)
    if (r.kind === 'outfit') outfits.push(r.id)
    if (r.kind === 'decor') decor.push(r.id)
    if (r.kind === 'nick') nicks.push(r.id)
  }
  // новая игра+: внешний вид прошлой игры остаётся
  const leg = state.legacy?.looks
  const add = (to: string[], from?: string[]) => from?.forEach((x) => !to.includes(x) && to.push(x))
  add(colors, leg?.colors)
  add(outfits, leg?.outfits)
  add(decor, leg?.decor)
  add(nicks, leg?.nicks)
  return { colors, outfits, decor, nicks }
}

/** Выбранное прозвище или последнее полученное */
export function ownerNick(state: GameState): string | null {
  const own = ownedLooks(state).nicks
  const pick = state.campaign.looks?.nick
  if (pick?.startsWith('a:') && (state.campaign.achievements[pick.slice(2)] || state.legacy?.achievements[pick.slice(2)])) return ACH_BY_ID[pick.slice(2)]?.title ?? null
  if (pick && own.includes(pick)) return NICKS[pick]
  return own.length ? NICKS[own[own.length - 1]] : null
}

// Перевод сохранений старых версий в текущую. Чистая функция без времени и случайности:
// метку архива для сохранений без неё передаёт вызывающий (store.ts), тесты передают свою.

import { earnedNow } from './achievements'
import { PRODUCTS } from './catalog'
import { newStory } from './story'
import { ACHIEVEMENTS, newCampaign } from './campaign'
import { startRival } from './rival'
import { compactOps } from './reports'
import { JOURNAL_DAYS } from './engine'
import type { GameState } from './types'

export const SAVE_SCHEMA = 2

/** Подходит ли объект как сохранение (версии 1 или 2) */
const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const numMap = (m: unknown, known?: Set<string>) =>
  !!m && typeof m === 'object' && !Array.isArray(m) && Object.entries(m as Record<string, unknown>).every(([k, v]) => finite(v) && (!known || known.has(k)))

/** Похоже ли на сохранение, которое игра откроет без падения: испорченное откладывается копией, а не роняет экран */
export function isSave(x: unknown): x is GameState {
  const s = x as Record<string, unknown> | null
  if (!s || typeof s !== 'object' || (s.schema !== 1 && s.schema !== 2)) return false
  if (!Array.isArray(s.ops) || !Array.isArray(s.stores) || !s.stores.length) return false
  if (!finite(s.cash) || !Number.isInteger(s.day) || (s.day as number) < 1) return false
  if (!Array.isArray(s.deliveries) || !Array.isArray(s.messages)) return false
  if (s.ops.some((o) => !o || typeof o !== 'object')) return false
  const known = new Set(PRODUCTS.map((p) => p.id as string))
  return (s.stores as unknown[]).every((st) => {
    const t = st as Record<string, unknown> | null
    return !!t && typeof t.id === 'string' && numMap(t.stock, known) && Object.values(t.stock as Record<string, number>).every((v) => v >= 0) && numMap(t.prices, known) && Array.isArray(t.queue)
  })
}

/**
 * Версия 1 → 2: недостающие поля получают значения по умолчанию, глава ставится по этапу
 * (магазин — глава 2, сеть — 3, сеть из 4 точек — глава 3 пройдена). Звёзд и целей у старой игры нет: их не выдумываем.
 * Возвращает, сколько старых дней журнала свернулось при загрузке.
 */
export function migrateSave(saved: GameState, archiveId: string): number {
  const s = saved as GameState & { schema: number }
  // поля, которых не было в ранних сборках версии 1
  s.loan ??= 0
  s.archive ??= []
  s.checkpoint ??= null
  s.opsMade ??= s.ops.length
  // архива чеков ещё не было: уже свёрнутые дни остаются только итогами (detail не стоит), их чеки не выдумываем
  s.archiveId ??= archiveId
  s.pendingArchive ??= []
  // сохранение до уровней (версия 1 или ранняя версия 2): выполненное засчитаем ниже
  const beforeLevels = !s.campaign || !s.campaign.looks
  if (!s.campaign) {
    const c = newCampaign()
    const stores = s.stores.length
    c.chapter = s.stage === 'stall' ? 1 : s.stage === 'shop' ? 2 : stores >= 4 ? 4 : 3
    for (let n = 2; n <= c.chapter; n++) c.chapterStart[n] = n === 2 ? (s.stageDays.shop ?? s.day) : n === 3 ? (s.stageDays.chain ?? s.day) : s.day
    // проданное за игру: по старым сохранениям видно только, какие товары уже продавались (по прогнозу с данными)
    for (const p of Object.keys(s.adaptation.forecast[s.stores[0].id] ?? {})) {
      const cell = s.adaptation.forecast[s.stores[0].id][p]
      if (cell.samples > 0 && (cell.lastObserved ?? 0) > 0) c.sold[p] = 1
    }
    c.nextEventDay = s.day + 2
    s.campaign = c
    // сеть из 4 точек версии 1 сразу попадает в главу 4: конкурент объявляется при первой загрузке
    if (c.chapter === 4) startRival(s)
    // итоги прошлых дней у старой игры есть только в журнале — цели посчитают их по нему
    s.campaign = c
  }
  // поля кампании, добавленные позже первых сборок версии 2
  s.campaign.days ??= []
  s.campaign.rival ??= null
  s.campaign.regulars ??= {}
  // сюжет (часть 2): старое сохранение видит сцены с текущей главы
  s.campaign.story ??= newStory()
  // частично испорченный сюжет и внешний вид: недостающие части — пустыми, а не падением при первом действии
  {
    const st = s.campaign.story as Partial<NonNullable<GameState['campaign']['story']>>
    if (typeof st.seen !== 'object' || !st.seen) st.seen = {}
    if (typeof st.rel !== 'object' || !st.rel) st.rel = {}
    if (!Array.isArray(st.order)) st.order = Object.keys(st.seen)
    if (typeof st.lastDay !== 'number') st.lastDay = 0
    st.ending ??= null
  }
  // уровень владельца (часть 2): решения, принятые до счётчика, засчитываем честно — все, кроме отказа
  s.campaign.deeds ??= { decisions: s.campaign.decisions.filter((d) => d.choice !== 'skip' && d.active !== false).length, scenes: 0 }
  s.campaign.looks ??= { colors: {}, outfit: 'base', nick: null }
  if (!s.campaign.looks.colors || typeof s.campaign.looks.colors !== 'object') s.campaign.looks.colors = {}
  if (s.legacy) {
    const l = s.legacy
    l.runs = Number(l.runs) || 1
    l.achievements ??= {}
    l.endings = Array.isArray(l.endings) ? l.endings : []
    const arr = (x: unknown) => (Array.isArray(x) ? (x as string[]) : [])
    l.album = { people: arr(l.album?.people), goods: arr(l.album?.goods), decor: arr(l.album?.decor), events: arr(l.album?.events) }
    l.looks = { colors: arr(l.looks?.colors), outfits: arr(l.looks?.outfits), decor: arr(l.looks?.decor), nicks: arr(l.looks?.nicks) }
  }
  if (beforeLevels) {
    // сохранение до уровней и новых достижений: всё, что уже выполнено, засчитываем тихо, днём загрузки
    for (const id of earnedNow(s)) s.campaign.achievements[id] ??= s.day
  }
  s.campaign.feature ??= null
  s.campaign.rush ??= null
  // ранние сборки версии 2: глава 4 без конкурента не проходилась бы
  if (s.campaign.chapter >= 4 && !s.campaign.rival) startRival(s)
  s.campaign.perks ??= []
  s.campaign.discounts ??= []
  s.campaign.delays ??= []
  s.campaign.inspections ??= []
  s.campaign.supplier ??= 'base'
  s.campaign.dc ??= null
  s.campaign.path ??= null
  s.campaign.pathStores ??= []
  s.campaign.brands ??= []
  s.campaign.quality ??= 0
  s.campaign.rating ??= 4
  s.campaign.cities ??= []
  s.campaign.records ??= { value: 0, week: 0 }
  // ранние сборки версии 2 записывали в коллекцию и решения без своего достижения
  for (const id of Object.keys(s.campaign.achievements)) if (!ACHIEVEMENTS.some((a) => a.id === id)) delete s.campaign.achievements[id]
  s.schema = SAVE_SCHEMA
  // огромный журнал старого сохранения сразу сворачиваем; его чеки уходят в архив, а не теряются
  return compactOps(s, s.day - 1 - JOURNAL_DAYS)
}

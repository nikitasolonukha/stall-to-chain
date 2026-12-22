// Архив подробных чеков: операции старше JOURNAL_DAYS лежат в отдельной базе IndexedDB,
// по одной записи на игровой день (ключ «метка игры|день»). В памяти игры их нет:
// журнал подгружает только дни выбранного периода, а итоги и сверка берутся из дневных итогов.

import { clear, createStore, delMany, getMany, keys, setMany } from 'idb-keyval'
import type { GameState, Operation } from './engine/types'

const db = createStore('stall-to-chain-archive', 'days')
const key = (archiveId: string, day: number) => `${archiveId}|${day}`

/** Записать операции свёрнутых дней. Повторная запись того же дня безопасна: день сворачивается целиком один раз. */
export async function writeArchive(archiveId: string, ops: Operation[]): Promise<void> {
  if (!ops.length) return
  const byDay = new Map<number, Operation[]>()
  for (const op of ops) {
    let list = byDay.get(op.day)
    if (!list) byDay.set(op.day, (list = []))
    list.push(op)
  }
  await setMany([...byDay].map(([day, list]) => [key(archiveId, day), list]), db)
}

export interface ArchiveLoad {
  ops: Operation[]
  /** дни периода, чеки которых есть в архиве */
  loaded: number[]
  /** свёрнутые дни без чеков (сохранение старой версии): доступны только итоги */
  summaryOnly: number[]
  /** дни, которые не загружены из-за предела за один запрос */
  cut: [number, number] | null
}

export const ARCHIVE_MAX_DAYS = 60

/** Чеки свёрнутых дней периода [from, to], не больше ARCHIVE_MAX_DAYS дней за раз, по возрастанию */
export async function loadArchive(game: GameState, from: number, to: number): Promise<ArchiveLoad> {
  const days = game.archive.filter((d) => d.day >= from && d.day <= to)
  const withDetail = days.filter((d) => d.detail).map((d) => d.day)
  const summaryOnly = days.filter((d) => !d.detail).map((d) => d.day)
  const take = withDetail.slice(0, ARCHIVE_MAX_DAYS)
  const cut: [number, number] | null = withDetail.length > take.length ? [withDetail[take.length], withDetail[withDetail.length - 1]] : null
  // дни, ещё не выгруженные в базу, лежат в памяти
  const pending = new Map<number, Operation[]>()
  for (const op of game.pendingArchive) {
    if (op.day < from || op.day > to) continue
    let list = pending.get(op.day)
    if (!list) pending.set(op.day, (list = []))
    list.push(op)
  }
  const need = take.filter((d) => !pending.has(d))
  const got = need.length ? await getMany<Operation[] | undefined>(need.map((d) => key(game.archiveId, d)), db) : []
  const map = new Map<number, Operation[]>(pending)
  need.forEach((d, i) => got[i] && map.set(d, got[i]!))
  const ops: Operation[] = []
  const loaded: number[] = []
  for (const d of take) {
    const list = map.get(d)
    if (list) {
      loaded.push(d)
      for (const op of list) ops.push(op)
    } else summaryOnly.push(d)
  }
  return { ops, loaded, summaryOnly: summaryOnly.sort((a, b) => a - b), cut }
}

// У вызова друга и испытания дня свои игры: метка начинается с «c» и «d», основная — с «g».
// Каждая ячейка чистит только свои архивы и не трогает чужие.
const slotOf = (id: string) => id.charAt(0)

/** Удалить архивы других игр этой же ячейки (после «Заново» или от старых сохранений) */
export async function pruneArchive(archiveId: string): Promise<void> {
  const all = (await keys(db)) as string[]
  const stale = all.filter((k) => slotOf(k) === slotOf(archiveId) && !k.startsWith(`${archiveId}|`))
  if (stale.length) await delMany(stale, db)
}

/** Очистить архивы ячейки (по умолчанию основной игры) */
export async function clearArchive(slot = 'g'): Promise<void> {
  const all = (await keys(db)) as string[]
  const mine = all.filter((k) => slotOf(k) === slot)
  if (mine.length === all.length) await clear(db)
  else if (mine.length) await delMany(mine, db)
}

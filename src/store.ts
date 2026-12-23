// Связка движка с React: одно изменяемое состояние, подписка через useSyncExternalStore,
// сохранение в IndexedDB с задержкой 400 мс после последнего действия.

import { ls } from './ls'
import { del, get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import { createGame } from './engine/engine'
import { isSave, migrateSave, SAVE_SCHEMA } from './engine/migrate'
import { clearArchive, pruneArchive, writeArchive } from './archive'
import type { ActionResult, GameState } from './engine/types'
import { lastOpId, packPending, unpackPending } from './pending'

// Ячейки: основная игра, вызов от друга и испытание дня — у каждой своё сохранение
export type Slot = 'main' | 'challenge' | 'daily'
let slot: Slot = 'main'
const SLOT_KEYS: Record<Slot, string> = { main: 'stall-to-chain:v1', challenge: 'stall-to-chain:challenge', daily: 'stall-to-chain:daily' }
const SLOT_PREFIX: Record<Slot, string> = { main: 'g', challenge: 'c', daily: 'd' }
let KEY = SLOT_KEYS.main
/** Какую игру открыть: вызывается до loadGame (по адресу страницы) */
export function selectSlot(s: Slot, opts: { seed?: number; mods?: GameState['mods'] } = {}) {
  slot = s
  KEY = SLOT_KEYS[s]
  PENDING_KEY = s === 'main' ? 'stall-to-chain:pending' : `stall-to-chain:pending-${s}`
  SAVED_AT_KEY = s === 'main' ? 'stall-to-chain:saved-at' : `stall-to-chain:saved-at-${s}`
  wantSeed = opts.seed ?? null
  wantMods = opts.mods
}
export const currentSlot = () => slot
let wantSeed: number | null = null
let wantMods: GameState['mods'] = undefined
const freshId = (g: GameState) => `${SLOT_PREFIX[slot]}${g.seed}-${Date.now().toString(36)}`
// Запасная копия при закрытии вкладки: запись в IndexedDB браузер может оборвать при уходе со страницы,
// а localStorage пишется синхронно. Время последней удачной записи в IndexedDB — чтобы выбрать более свежую копию.
let PENDING_KEY = 'stall-to-chain:pending'
/** куда версия 1 (сборка для отката) откладывает игру этой версии */
const NEWER_KEY = 'stall-to-chain:v1:newer'
let dropNewer = false
let SAVED_AT_KEY = 'stall-to-chain:saved-at'

export interface Toast {
  id: number
  kind: 'good' | 'bad' | 'info'
  text: string
}

interface Snapshot {
  game: GameState
  /** Меняется при каждом действии — по нему React понимает, что надо перерисовать */
  rev: number
  toasts: Toast[]
  saveState: 'idle' | 'saving' | 'saved' | 'error'
  loaded: boolean
  /** Игру открыли в другой вкладке: эта больше не сохраняет, чтобы не затереть чужой прогресс */
  stale: boolean
}

let snap: Snapshot = { game: createGame(), rev: 0, toasts: [], saveState: 'idle', loaded: false, stale: false }

// Несколько вкладок: новая вкладка просит старые досохраниться и замолчать, потом читает сохранение
const TAB = Math.random().toString(36).slice(2)
const chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('stall-to-chain') : null
// две вкладки мешают друг другу, только если открыта одна и та же ячейка
let flushedWaiter: (() => void) | null = null
chan?.addEventListener('message', async (e: MessageEvent<{ type: string; tab: string; slot?: Slot }>) => {
  const m = e.data
  if (!m || m.tab === TAB || (m.slot ?? 'main') !== slot) return
  if (m.type === 'hello') {
    if (!snap.stale) await saveNow()
    emit({ stale: true })
    clearTimeout(saveTimer)
    chan.postMessage({ type: 'flushed', tab: TAB, slot })
  } else if (m.type === 'flushed') flushedWaiter?.()
})

function announceTab(): Promise<void> {
  if (!chan) return Promise.resolve()
  return new Promise((resolve) => {
    const t = setTimeout(done, 600)
    function done() {
      clearTimeout(t)
      flushedWaiter = null
      resolve()
    }
    flushedWaiter = done
    chan.postMessage({ type: 'hello', tab: TAB, slot })
  })
}

/** «Играть здесь» в устаревшей вкладке: забрать игру себе с последним сохранением */
export async function takeOverTab() {
  await announceTab()
  emit({ stale: false, loaded: false })
  await loadGame(true)
}
const listeners = new Set<() => void>()
let saveTimer: ReturnType<typeof setTimeout> | undefined
let toastId = 1

function emit(patch: Partial<Snapshot>) {
  snap = { ...snap, ...patch }
  for (const l of listeners) l()
}

export function useGame(): Snapshot {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snap,
  )
}

/** Чтение с повтором: в Safari соединение с IndexedDB иногда рвётся на миг. Не прочиталось трижды — бросаем */
let readFailed = false
async function readSave(): Promise<unknown> {
  for (let i = 0; ; i++) {
    try {
      return await get(KEY)
    } catch (e) {
      if (i >= 2) {
        readFailed = true
        throw e
      }
      await new Promise((r) => setTimeout(r, 300 * (i + 1)))
    }
  }
}

export async function loadGame(skipAnnounce = false): Promise<void> {
  if (!skipAnnounce) await announceTab()
  // новая попытка чтения — прошлый сбой больше не запрещает сохранять
  readFailed = false
  // нечитаемое сохранение не затираем молча: копия ложится под отдельный ключ
  let unreadable: unknown = undefined
  try {
    let saved = (await readSave()) as GameState | undefined
    // после отката на версию 1 игра этой версии лежит отдельно: возвращаем её, а партию версии 1 откладываем
    if (slot === 'main') {
      const newer = (await get(NEWER_KEY).catch(() => undefined)) as GameState | undefined
      // только если в основном ключе пусто или партия версии 1: свежую игру этой версии старой копией не заменяем
      const mainIsV1 = saved === undefined || (saved as { schema?: number } | null)?.schema === 1
      if (isSave(newer) && !mainIsV1) {
        await del(NEWER_KEY).catch(() => undefined)
      } else if (isSave(newer)) {
        if (saved !== undefined) await set(`${KEY}:rollback-game`, saved).catch(() => undefined)
        saved = newer
        const p = ls.getItem(`${PENDING_KEY}-newer`)
        if (p) saved = unpackPending(p, saved) ?? saved
        ls.removeItem(PENDING_KEY)
        dropNewer = true
        toast('info', 'Ваша игра вернулась')
      }
    }
    if (saved !== undefined && saved !== null && !isSave(saved)) unreadable = saved
    try {
      const raw = ls.getItem(PENDING_KEY)
      if (raw) {
        const t = Number((JSON.parse(raw) as { t?: number }).t ?? 0)
        if (t > Number(ls.getItem(SAVED_AT_KEY) ?? 0)) saved = unpackPending(raw, saved) ?? saved
      }
    } catch {
      // повреждённая запасная копия — просто берём основное сохранение
    }
    // вызов и испытание: сохранение подходит, только если это та же игра (то же зерно)
    if (slot !== 'main' && isSave(saved) && wantSeed !== null && saved.seed !== wantSeed) saved = undefined
    if (isSave(saved)) {
      // сохранения старых версий: недостающие поля и главы; огромный журнал сразу сворачивается, чеки уходят в архив
      const wasOld = saved.schema !== SAVE_SCHEMA
      unreadable = structuredClone(saved)
      const moved = migrateSave(saved, freshId(saved)) || (wasOld ? 1 : 0)
      savedLastId = lastOpId(saved)
      unreadable = undefined
      emit({ game: saved, rev: snap.rev + 1, loaded: true, saveState: 'saved' })
      if (moved || saved.pendingArchive.length || dropNewer) scheduleSave(true)
      void pruneArchive(saved.archiveId).catch((e) => console.error('Архив чеков: не удалось убрать старые игры', e))
      return
    }
  } catch (e) {
    console.error('Не удалось прочитать сохранение', e)
  }
  if (readFailed) {
    // хранилище не ответило: сохранение, возможно, цело — новую игру поверх него не пишем
    emit({ loaded: true, game: snap.game, rev: snap.rev + 1, saveState: 'error' })
    toast('bad', 'Сохранение не открылось: браузер не дал доступ к хранилищу. Перезагрузите страницу — игра пока не сохраняется')
    return
  }
  if (unreadable !== undefined) {
    await set(`${KEY}:unreadable`, unreadable).catch(() => undefined)
    toast('bad', 'Сохранение не прочиталось. Его копия отложена, начата новая игра')
  } else {
    // сохранения нет — архив чеков от прошлых игр этой ячейки больше не нужен
    void clearArchive(SLOT_PREFIX[slot]).catch(() => undefined)
  }
  if (wantSeed !== null || wantMods) {
    const g = createGame(wantSeed ?? snap.game.seed)
    if (wantMods) g.mods = wantMods
    snap.game = g
  }
  snap.game.archiveId = freshId(snap.game)
  emit({ loaded: true, game: snap.game, rev: snap.rev + 1 })
  scheduleSave()
}

// Сохраняем не позже чем через 3 с после первого несохранённого изменения:
// на ×4 продажи идут чаще 400 мс, и чистый debounce не сохранял бы до паузы.
let dirtySince = 0
function scheduleSave(immediate = false) {
  if (snap.stale || readFailed) return
  if (immediate) {
    clearTimeout(saveTimer)
    dirtySince = Date.now()
    saveTimer = setTimeout(saveNow, 0)
    emit({ saveState: 'saving' })
    return
  }
  clearTimeout(saveTimer)
  emit({ saveState: 'saving' })
  const now = Date.now()
  if (!dirtySince) dirtySince = now
  const wait = Math.max(0, Math.min(400, dirtySince + 3000 - now))
  saveTimer = setTimeout(saveNow, wait)
}

// записи идут строго по очереди: сначала чеки свёрнутых дней в архив, потом само сохранение
let saving: Promise<void> = Promise.resolve()
// последняя операция, которая точно лежит в IndexedDB: к ней запасная копия дописывает хвост
let savedLastId = 0
function saveNow(): Promise<void> {
  clearTimeout(saveTimer)
  saving = saving.then(doSave, doSave)
  return saving
}

async function doSave() {
  if (snap.stale || readFailed || !snap.loaded) return
  dirtySince = 0
  const game = snap.game
  try {
    const n = game.pendingArchive.length
    if (n) {
      await writeArchive(game.archiveId, game.pendingArchive.slice(0, n))
      // убираем из состояния только то, что точно записано; новые свёрнутые дни могли добавиться за время записи
      game.pendingArchive.splice(0, n)
    }
    if (game !== snap.game) return
    const lastId = lastOpId(game)
    await set(KEY, game)
    // игра, отложенная откатом на версию 1, вернулась и записана — копия больше не нужна
    if (dropNewer) {
      dropNewer = false
      await del(NEWER_KEY).catch(() => undefined)
      ls.removeItem(`${PENDING_KEY}-newer`)
    }
    savedLastId = lastId
    ls.setItem(SAVED_AT_KEY, String(Date.now()))
    ls.removeItem(PENDING_KEY)
    emit({ saveState: 'saved' })
  } catch (e) {
    console.error(e)
    emit({ saveState: 'error' })
    toast('bad', 'Не удалось сохранить игру. Не закрывайте вкладку, попробуйте ещё раз через несколько секунд.')
  }
}

// Вкладку закрывают или прячут: досохраняем сразу, не дожидаясь таймера
if (typeof window !== 'undefined') {
  const flush = () => {
    if (snap.stale || readFailed || !snap.loaded || !(dirtySince || snap.saveState === 'saving')) return
    try {
      // без журнала и только с новыми операциями: полное состояние большой сети в localStorage не влезает
      ls.setItem(PENDING_KEY, packPending(snap.game, savedLastId, Date.now()))
    } catch {
      // не влезло в localStorage (очень большая игра) — остаётся обычная запись ниже
    }
    void saveNow()
  }
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush())
}

export function toast(kind: Toast['kind'], text: string) {
  const t = { id: toastId++, kind, text }
  // на телефоне больше двух сообщений закрывают шапку окна
  const keep = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches ? 1 : 3
  emit({ toasts: [...snap.toasts.slice(-keep), t] })
  setTimeout(() => emit({ toasts: snap.toasts.filter((x) => x.id !== t.id) }), kind === 'bad' ? 7000 : 4000)
}

/** Выполнить действие движка, показать результат и сохранить. */
/** quiet — без сообщения; now — сохранить сразу (по умолчанию: действия игрока), false — с задержкой (тики дня) */
export function act(fn: (g: GameState) => ActionResult | void, opts: { quiet?: boolean; now?: boolean } = {}): ActionResult | void {
  if (snap.stale) return { ok: false, error: 'Игра открыта в другой вкладке' }
  const res = fn(snap.game)
  emit({ rev: snap.rev + 1 })
  if (res && !opts.quiet) {
    if (res.ok && res.message) toast('good', res.message)
    if (!res.ok) toast('bad', res.error)
  }
  scheduleSave(opts.now ?? true)
  return res
}

export async function newGame(seed?: number, mods?: GameState['mods'], legacy?: GameState['legacy']) {
  // хранилище не ответило при загрузке: сохранение, возможно, цело — не удаляем его, а откладываем копией, если прочитается
  if (readFailed) {
    const old = await get(KEY).catch(() => undefined)
    if (old !== undefined) await set(`${KEY}:unreadable`, old).catch(() => undefined)
  }
  readFailed = false
  await del(KEY).catch(() => undefined)
  await clearArchive(SLOT_PREFIX[slot]).catch(() => undefined)
  ls.removeItem(PENDING_KEY)
  savedLastId = 0
  const game = createGame(seed ?? (Date.now() % 1_000_000_000))
  if (mods) game.mods = mods
  if (legacy) game.legacy = legacy
  game.archiveId = freshId(game)
  emit({ game, rev: snap.rev + 1 })
  scheduleSave()
  toast('info', 'Новая игра: ларёк, 5 000 ₽ и пустой склад')
}

/** Для автотестов и скриншотов: доступ к игре из консоли браузера */
declare global {
  interface Window {
    __game?: () => GameState
  }
}
window.__game = () => snap.game

/** После падения отрисовки: копия сохранения этой ячейки откладывается, игра начинается заново с тем же режимом и наследием */
export async function restartAfterCrash(): Promise<void> {
  const old = await get(KEY).catch(() => undefined)
  if (old !== undefined) await set(`${KEY}:crash`, old).catch(() => undefined)
  const g = snap.game
  await newGame(wantSeed ?? undefined, wantMods ?? (g?.mods?.plus ? { plus: true } : undefined), g?.legacy)
}


// Связка движка с React: одно изменяемое состояние, подписка через useSyncExternalStore,
// сохранение в IndexedDB с задержкой 400 мс после последнего действия.

import { del, get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import { createGame, JOURNAL_DAYS } from './engine/engine'
import { compactOps } from './engine/reports'
import { clearArchive, pruneArchive, writeArchive } from './archive'
import type { ActionResult, GameState } from './engine/types'

const KEY = 'stall-to-chain:v1'
// Запасная копия при закрытии вкладки: запись в IndexedDB браузер может оборвать при уходе со страницы,
// а localStorage пишется синхронно. Время последней удачной записи в IndexedDB — чтобы выбрать более свежую копию.
const PENDING_KEY = 'stall-to-chain:pending'
const SAVED_AT_KEY = 'stall-to-chain:saved-at'
const NEWER_KEY = 'stall-to-chain:v1:newer'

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
let flushedWaiter: (() => void) | null = null
chan?.addEventListener('message', async (e: MessageEvent<{ type: string; tab: string }>) => {
  const m = e.data
  if (!m || m.tab === TAB) return
  if (m.type === 'hello') {
    if (!snap.stale) await saveNow()
    emit({ stale: true })
    clearTimeout(saveTimer)
    chan.postMessage({ type: 'flushed', tab: TAB })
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
    chan.postMessage({ type: 'hello', tab: TAB })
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

export async function loadGame(skipAnnounce = false): Promise<void> {
  if (!skipAnnounce) await announceTab()
  // откат с версии 2: её сохранение (schema 2+) не затираем, а откладываем — версия 2 поднимет его обратно
  let keepArchive = false
  try {
    let saved = (await get(KEY)) as GameState | undefined
    keepArchive = (await get(NEWER_KEY)) !== undefined
    if (saved && typeof saved.schema === 'number' && saved.schema > 1) {
      // в основном ключе игра версии 2 — она всегда свежее отложенной раньше копии
      await set(NEWER_KEY, saved)
      const p = localStorage.getItem(PENDING_KEY)
      if (p) localStorage.setItem(`${PENDING_KEY}-newer`, p)
      else localStorage.removeItem(`${PENDING_KEY}-newer`)
      localStorage.removeItem(PENDING_KEY)
      keepArchive = true
      saved = undefined
      toast('info', 'Игра новой версии отложена и вернётся после обновления. Пока — новая игра')
    }
    try {
      const raw = localStorage.getItem(PENDING_KEY)
      if (raw) {
        const pending = JSON.parse(raw) as { t: number; game: GameState }
        if (pending.t > Number(localStorage.getItem(SAVED_AT_KEY) ?? 0) && pending.game && pending.game.schema === 1) saved = pending.game
      }
    } catch {
      // повреждённая запасная копия — просто берём основное сохранение
    }
    if (saved && saved.schema === 1) {
      // сохранения старых версий: кредита и архива журнала ещё не было
      saved.loan ??= 0
      saved.archive ??= []
      saved.checkpoint ??= null
      saved.opsMade ??= saved.ops.length
      // архива чеков ещё не было: уже свёрнутые дни остаются только итогами (detail не стоит), их чеки не выдумываем
      saved.archiveId ??= `g${saved.seed}-${Date.now().toString(36)}`
      saved.pendingArchive ??= []
      // огромный журнал старого сохранения сразу сворачиваем; его чеки уходят в архив, а не теряются
      const moved = compactOps(saved, saved.day - 1 - JOURNAL_DAYS)
      emit({ game: saved, rev: snap.rev + 1, loaded: true, saveState: 'saved' })
      if (moved || saved.pendingArchive.length) scheduleSave(true)
      if (!keepArchive) void pruneArchive(saved.archiveId).catch((e) => console.error('Архив чеков: не удалось убрать старые игры', e))
      return
    }
  } catch (e) {
    console.error('Не удалось прочитать сохранение', e)
    toast('bad', 'Сохранение не прочиталось, начата новая игра')
  }
  // сохранения нет — архив чеков от прошлых игр больше не нужен (кроме отложенной игры версии 2)
  if (!keepArchive) void clearArchive().catch(() => undefined)
  snap.game.archiveId = `g${snap.game.seed}-${Date.now().toString(36)}`
  emit({ loaded: true })
  scheduleSave()
}

// Сохраняем не позже чем через 3 с после первого несохранённого изменения:
// на ×4 продажи идут чаще 400 мс, и чистый debounce не сохранял бы до паузы.
let dirtySince = 0
function scheduleSave(immediate = false) {
  if (snap.stale) return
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
function saveNow(): Promise<void> {
  clearTimeout(saveTimer)
  saving = saving.then(doSave, doSave)
  return saving
}

async function doSave() {
  if (snap.stale || !snap.loaded) return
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
    await set(KEY, game)
    localStorage.setItem(SAVED_AT_KEY, String(Date.now()))
    localStorage.removeItem(PENDING_KEY)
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
    if (snap.stale || !snap.loaded || !(dirtySince || snap.saveState === 'saving')) return
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify({ t: Date.now(), game: snap.game }))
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

export async function newGame(seed?: number) {
  await del(KEY).catch(() => undefined)
  if ((await get(NEWER_KEY).catch(() => undefined)) === undefined) await clearArchive().catch(() => undefined)
  localStorage.removeItem(PENDING_KEY)
  const game = createGame(seed ?? (Date.now() % 1_000_000_000))
  game.archiveId = `g${game.seed}-${Date.now().toString(36)}`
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

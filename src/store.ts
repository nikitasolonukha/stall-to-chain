// Связка движка с React: одно изменяемое состояние, подписка через useSyncExternalStore,
// сохранение в IndexedDB с задержкой 400 мс после последнего действия.

import { del, get, set } from 'idb-keyval'
import { useSyncExternalStore } from 'react'
import { createGame } from './engine/engine'
import type { ActionResult, GameState } from './engine/types'

const KEY = 'stall-to-chain:v1'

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
}

let snap: Snapshot = { game: createGame(), rev: 0, toasts: [], saveState: 'idle', loaded: false }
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

export async function loadGame(): Promise<void> {
  try {
    const saved = (await get(KEY)) as GameState | undefined
    if (saved && saved.schema === 1) {
      saved.loan ??= 0 // сохранения до появления кредита
      emit({ game: saved, rev: snap.rev + 1, loaded: true, saveState: 'saved' })
      return
    }
  } catch (e) {
    console.error('Не удалось прочитать сохранение', e)
    toast('bad', 'Сохранение не прочиталось, начата новая игра')
  }
  emit({ loaded: true })
  scheduleSave()
}

// Сохраняем не позже чем через 3 с после первого несохранённого изменения:
// на ×4 продажи идут чаще 400 мс, и чистый debounce не сохранял бы до паузы.
let dirtySince = 0
function scheduleSave() {
  clearTimeout(saveTimer)
  emit({ saveState: 'saving' })
  const now = Date.now()
  if (!dirtySince) dirtySince = now
  const wait = Math.max(0, Math.min(400, dirtySince + 3000 - now))
  saveTimer = setTimeout(async () => {
    dirtySince = 0
    try {
      await set(KEY, snap.game)
      emit({ saveState: 'saved' })
    } catch (e) {
      console.error(e)
      emit({ saveState: 'error' })
    }
  }, wait)
}

export function toast(kind: Toast['kind'], text: string) {
  const t = { id: toastId++, kind, text }
  emit({ toasts: [...snap.toasts.slice(-3), t] })
  setTimeout(() => emit({ toasts: snap.toasts.filter((x) => x.id !== t.id) }), kind === 'bad' ? 7000 : 4000)
}

/** Выполнить действие движка, показать результат и сохранить. */
export function act(fn: (g: GameState) => ActionResult | void, opts: { quiet?: boolean } = {}): ActionResult | void {
  const res = fn(snap.game)
  emit({ rev: snap.rev + 1 })
  if (res && !opts.quiet) {
    if (res.ok && res.message) toast('good', res.message)
    if (!res.ok) toast('bad', res.error)
  }
  scheduleSave()
  return res
}

export async function newGame(seed?: number) {
  await del(KEY).catch(() => undefined)
  emit({ game: createGame(seed ?? (Date.now() % 1_000_000_000)), rev: snap.rev + 1 })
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

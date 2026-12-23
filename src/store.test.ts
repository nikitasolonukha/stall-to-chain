// Нечитаемое сохранение не затирается новой игрой: копия ложится под отдельный ключ
import 'fake-indexeddb/auto'
import { get, set } from 'idb-keyval'
import { expect, it, vi } from 'vitest'

const mem = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k) })
vi.stubGlobal('window', { addEventListener: () => {}, location: { search: '' } })
vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' })

it('сохранение, на котором падает миграция, остаётся в копии', async () => {
  const broken = { schema: 2, day: 40, cash: 1000, stores: [{ id: 's1' }], ops: [], campaign: { chapter: 3 } }
  await set('stall-to-chain:v1', broken)
  const store = await import('./store')
  await store.loadGame(true)
  const copy = await get('stall-to-chain:v1:unreadable')
  expect(copy).toBeDefined()
  expect((copy as { day: number }).day).toBe(40)
})

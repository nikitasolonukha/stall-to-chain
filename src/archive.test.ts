import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { loadArchive, writeArchive } from './archive'
import { acceptDelivery, addRule, createGame, endDay, JOURNAL_DAYS, placeOrder, serveCustomer, simulateDays } from './engine/engine'
import { reconcile, summarize } from './engine/reports'
import type { GameState, Operation } from './engine/types'

/** Сохранить как store.ts: сначала чеки свёрнутых дней в архив, затем состояние без них */
async function save(g: GameState): Promise<string> {
  await writeArchive(g.archiveId, g.pendingArchive)
  g.pendingArchive.length = 0
  return JSON.stringify(g)
}

/** Все операции игры: архив (по 60 дней за запрос) + журнал в памяти */
async function allOps(g: GameState): Promise<Operation[]> {
  const out: Operation[] = []
  const last = g.archive.length ? g.archive[g.archive.length - 1].day : 0
  for (let from = 1; from <= last; from += 60) out.push(...(await loadArchive(g, from, Math.min(last, from + 59))).ops)
  return [...out, ...g.ops]
}

describe('архив чеков в IndexedDB', () => {
  it('после 35+ дней и перезагрузки чек первого дня находится, касса и остатки сходятся', async () => {
    const g = createGame(21)
    g.archiveId = 'test-archive'
    // день 1: настоящая оплаченная продажа игрока
    const order = placeOrder(g, 's1', [{ productId: 'water', qty: 20 }, { productId: 'bread', qty: 20 }], { source: 'player' })
    expect(order.ok).toBe(true)
    acceptDelivery(g, order.deliveryId!, 'player')
    let sale: Operation | undefined
    for (const c of [...g.stores[0].queue]) {
      const cashBefore = g.cash
      serveCustomer(g, 's1', c.id, 'player')
      const op = g.ops[g.ops.length - 1]
      if (op.type === 'sale') {
        expect(g.cash - cashBefore).toBe(op.amount)
        sale = op
        break
      }
    }
    expect(sale).toBeDefined()
    endDay(g, 'player')
    addRule(g, { name: 'Под прогноз', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 2 }, action: { kind: 'cover', days: 3 } })
    simulateDays(g, 39)
    expect(g.day).toBeGreaterThanOrEqual(36)
    // день 1 уже свёрнут: в памяти его нет
    expect(g.ops.some((o) => o.day === 1)).toBe(false)
    expect(g.archive[0]).toMatchObject({ day: 1, detail: true })

    // «перезагрузка»: состояние из JSON, чеки — только из IndexedDB
    const loaded = JSON.parse(await save(g)) as GameState
    expect(loaded.pendingArchive).toHaveLength(0)
    const day1 = await loadArchive(loaded, 1, 1)
    expect(day1.summaryOnly).toEqual([])
    const found = day1.ops.find((o) => o.id === sale!.id)
    expect(found).toEqual(sale)
    expect(found!.lines.every((l) => l.qty < 0 && l.stockAfter >= 0)).toBe(true)

    // касса: цепочка «касса после» без разрывов от 5 000 ₽ до текущей
    const ops = await allOps(loaded)
    expect(ops).toHaveLength(loaded.opsMade)
    let cash = loaded.initialCash
    for (const op of ops) {
      expect(op.cashAfter).toBe(cash + op.amount)
      cash = op.cashAfter
    }
    expect(cash).toBe(loaded.cash)
    // остатки: поставки − продажи по каждой точке и товару, и «остаток после» в каждой строке
    const stock: Record<string, number> = {}
    for (const op of ops)
      for (const l of op.lines) {
        const k = `${op.storeId}|${l.productId}`
        stock[k] = (stock[k] ?? 0) + l.qty
        expect(l.stockAfter).toBe(stock[k])
      }
    for (const st of loaded.stores) for (const [pid, q] of Object.entries(st.stock)) expect(stock[`${st.id}|${pid}`] ?? 0).toBe(q)
    // без двойного учёта: итоги архива равны сумме его чеков, сверка сходится
    const archivedDays = loaded.archive.map((d) => d.day)
    const fromDetail = summarize(ops.filter((o) => archivedDays.includes(o.day)), { fromDay: 1, toDay: loaded.day, storeId: 'all' })
    const fromSums = summarize([], { fromDay: 1, toDay: loaded.day, storeId: 'all' }, loaded.archive)
    expect(fromDetail).toEqual(fromSums)
    for (const r of reconcile(loaded)) expect(r.ok, r.label).toBe(true)
    expect(Math.min(...loaded.ops.map((o) => o.day))).toBeGreaterThanOrEqual(loaded.day - JOURNAL_DAYS)
  })

  it('сохранение старой версии без чеков: дни честно помечены «только итоги»', async () => {
    const g = createGame(22)
    g.archiveId = 'old-save'
    addRule(g, { name: 'Под прогноз', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 2 }, action: { kind: 'cover', days: 3 } })
    simulateDays(g, 40)
    expect(g.archive.length).toBeGreaterThanOrEqual(5)
    for (const d of g.archive) delete d.detail // так выглядят дни, свёрнутые прошлой версией
    g.pendingArchive.length = 0
    const r = await loadArchive(g, 1, 5)
    expect(r.ops).toHaveLength(0)
    expect(r.summaryOnly).toEqual([1, 2, 3, 4, 5])
  })
})

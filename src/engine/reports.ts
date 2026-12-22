// Отчёты и сверка считаются только из журнала операций.
// Это и есть проверка: если итоги по журналу совпадают с текущим состоянием,
// значит ни одна операция не потерялась и не посчитана дважды.

import { PRODUCT_BY_ID } from './catalog'
import type { ArchiveDay, DaySums, ExpenseCategory, GameState, Operation, OpSource, OpType } from './types'

export interface PeriodFilter {
  fromDay: number
  toDay: number
  /** 'all' — вся компания, включая операции без магазина (вывод денег владельцу, открытие точки) */
  storeId: string
}

export interface Summary {
  revenue: number
  cogs: number
  gross: number
  purchases: number
  expenses: Record<ExpenseCategory, number>
  opex: number
  investments: number
  withdrawals: number
  /** Владелец вложил из своего кармана обратно в бизнес */
  deposits: number
  /** Кредит: взято минус погашено за период */
  loanNet: number
  /** Результат периода денежным методом: выручка − закупки − операционные расходы − вложения */
  result: number
  /** Чистое движение денег бизнеса, включая вывод владельцу */
  netCash: number
  salesCount: number
  missedCount: number
  unitsSold: number
  unitsMissed: number
  unitsReceived: number
  opsCount: number
}

export function inPeriod(op: Operation, f: PeriodFilter): boolean {
  if (op.day < f.fromDay || op.day > f.toDay) return false
  if (f.storeId !== 'all' && op.storeId !== f.storeId) return false
  return true
}

export function emptySums(): DaySums {
  return {
    revenue: 0,
    cogs: 0,
    purchases: 0,
    expenses: { rent: 0, salary: 0, delivery: 0, upgrade: 0, open_store: 0, interest: 0, marketing: 0, repair: 0, fine: 0, service: 0, equipment: 0, dc: 0, city: 0 },
    opex: 0,
    investments: 0,
    withdrawals: 0,
    deposits: 0,
    loanNet: 0,
    netCash: 0,
    salesCount: 0,
    missedCount: 0,
    unitsSold: 0,
    unitsMissed: 0,
    unitsReceived: 0,
    opsCount: 0,
  }
}

/** Добавить одну операцию к итогам */
export function addOp(s: DaySums, op: Operation): void {
  s.opsCount++
  s.netCash += op.amount
  switch (op.type) {
    case 'sale':
      s.salesCount++
      s.revenue += op.amount
      for (const l of op.lines) {
        s.unitsSold += -l.qty
        s.cogs += -l.qty * (l.unitCost ?? 0)
      }
      break
    case 'missed':
      s.missedCount++
      break
    case 'purchase':
      s.purchases += -op.amount
      for (const l of op.lines) s.unitsReceived += l.qty
      break
    case 'expense':
      s.expenses[op.category!] = (s.expenses[op.category!] ?? 0) - op.amount
      s.opex += -op.amount
      break
    case 'investment':
      s.expenses[op.category!] = (s.expenses[op.category!] ?? 0) - op.amount
      s.investments += -op.amount
      break
    case 'withdrawal':
      s.withdrawals += -op.amount
      break
    case 'deposit':
      s.deposits += op.amount
      break
    case 'loan':
      s.loanNet += op.amount
      break
  }
  if (op.missed) for (const m of op.missed) s.unitsMissed += m.qty
}

function addSums(s: DaySums, a: DaySums): void {
  for (const k of Object.keys(a) as (keyof DaySums)[]) {
    if (k === 'expenses') for (const c of Object.keys(a.expenses) as ExpenseCategory[]) s.expenses[c] = (s.expenses[c] ?? 0) + (a.expenses[c] ?? 0)
    else (s[k] as number) += a[k] as number
  }
}

/** Итоги периода: свёрнутые дни из архива плюс подробные операции журнала */
export function summarize(ops: Operation[], f: PeriodFilter, archive: ArchiveDay[] = []): Summary {
  const base = emptySums()
  for (const d of archive) {
    if (d.day < f.fromDay || d.day > f.toDay) continue
    for (const [sid, sums] of Object.entries(d.byStore)) {
      if (f.storeId !== 'all' && sid !== f.storeId) continue
      addSums(base, sums)
    }
  }
  for (const op of ops) if (inPeriod(op, f)) addOp(base, op)
  const s: Summary = { ...base, gross: 0, result: 0 }
  s.cogs = Math.round(s.cogs)
  s.gross = s.revenue - s.cogs
  s.result = s.revenue - s.purchases - s.opex - s.investments
  return s
}

/** Свернуть дни журнала до cutoffDay включительно в дневные итоги и сдвинуть контрольную точку */
export function compactOps(state: GameState, cutoffDay: number): number {
  let k = 0
  while (k < state.ops.length && state.ops[k].day <= cutoffDay) k++
  if (!k) return 0
  const cp = state.checkpoint ?? { day: 0, cash: state.initialCash, owner: 0, loan: 0, revenue: 0, stock: {}, ops: 0 }
  let cur: ArchiveDay | null = null
  for (let i = 0; i < k; i++) {
    const op = state.ops[i]
    if (!cur || cur.day !== op.day) {
      cur = { day: op.day, cashEnd: op.cashAfter, byStore: {}, detail: true }
      state.archive.push(cur)
    }
    cur.cashEnd = op.cashAfter
    const key = op.storeId ?? ''
    addOp((cur.byStore[key] ??= emptySums()), op)
    cp.day = op.day
    cp.cash = op.cashAfter
    cp.owner += op.ownerDelta ?? 0
    cp.loan += op.loanDelta ?? 0
    if (op.type === 'sale') cp.revenue += op.amount
    if (op.storeId) for (const l of op.lines) cp.stock[`${op.storeId}|${l.productId}`] = (cp.stock[`${op.storeId}|${l.productId}`] ?? 0) + l.qty
  }
  cp.ops += k
  state.checkpoint = cp
  // подробные чеки не теряются: уходят в отдельный архив IndexedDB (его пишет store.ts), в активном состоянии — только итоги
  for (const op of state.ops.splice(0, k)) state.pendingArchive.push(op)
  return k
}

export interface ReconcileRow {
  label: string
  expected: string
  actual: string
  ok: boolean
}

/** Полная сверка состояния с журналом операций. */
export function reconcile(state: GameState): ReconcileRow[] {
  const rows: ReconcileRow[] = []
  const cp = state.checkpoint
  // свёрнутые дни: их итоги должны сойтись с контрольной точкой, с которой продолжается журнал
  const archiveNet = state.archive.reduce((t, d) => t + Object.values(d.byStore).reduce((x, s) => x + s.netCash, 0), 0)
  let sum = archiveNet
  let owner = cp?.owner ?? 0
  let loan = cp?.loan ?? 0
  let chainOk = true
  let prev = cp?.cash ?? state.initialCash
  let revenue = cp?.revenue ?? 0
  for (const op of state.ops) {
    sum += op.amount
    owner += op.ownerDelta ?? 0
    loan += op.loanDelta ?? 0
    if (Math.abs(prev + op.amount - op.cashAfter) > 1e-6) chainOk = false
    prev = op.cashAfter
    if (op.type === 'sale') revenue += op.amount
  }
  rows.push({
    label: 'Архив старых дней: стартовые деньги + итоги свёрнутых дней = касса контрольной точки',
    expected: cp ? money(state.initialCash + archiveNet) : 'архива пока нет',
    actual: cp ? money(cp.cash) : 'архива пока нет',
    ok: !cp || Math.abs(state.initialCash + archiveNet - cp.cash) < 1e-6,
  })
  rows.push({ label: 'Касса = стартовые деньги + сумма всех операций', expected: money(state.initialCash + sum), actual: money(state.cash), ok: Math.abs(state.initialCash + sum - state.cash) < 1e-6 })
  rows.push({ label: 'В каждой операции «касса после» = предыдущая + сумма', expected: 'без разрывов', actual: chainOk ? 'без разрывов' : 'есть разрыв', ok: chainOk })
  rows.push({ label: 'Кошелёк владельца = выводы − вложения из кармана', expected: money(owner), actual: money(state.ownerWallet), ok: Math.abs(owner - state.ownerWallet) < 1e-6 })
  rows.push({ label: 'Долг по кредиту = взято − погашено', expected: money(loan), actual: money(state.loan), ok: Math.abs(loan - state.loan) < 1e-6 })
  rows.push({ label: 'Выручка для условий развития = сумма продаж', expected: money(revenue), actual: money(state.totals.revenue), ok: Math.abs(revenue - state.totals.revenue) < 1e-6 })

  // Остатки: поставки (+) и продажи (−) по каждому магазину и товару
  const fromOps: Record<string, number> = { ...(cp?.stock ?? {}) }
  for (const op of state.ops) {
    if (!op.storeId) continue
    for (const l of op.lines) {
      const k = `${op.storeId}|${l.productId}`
      fromOps[k] = (fromOps[k] ?? 0) + l.qty
    }
  }
  let stockBad = 0
  let stockTotal = 0
  let stockCells = 0
  for (const s of state.stores) {
    for (const [pid, qty] of Object.entries(s.stock)) {
      stockCells++
      stockTotal += qty
      if ((fromOps[`${s.id}|${pid}`] ?? 0) !== qty) stockBad++
    }
  }
  rows.push({ label: 'Остатки = поставки − продажи по каждому товару и магазину', expected: `${stockCells} позиций`, actual: stockBad ? `расхождений: ${stockBad}` : `${stockTotal} шт., расхождений нет`, ok: stockBad === 0 })
  return rows
}

export function money(n: number): string {
  return `${Math.round(n).toLocaleString('ru-RU').replace(/[  ]/g, ' ')} ₽`
}

export interface OpFilter {
  type: OpType | 'all'
  storeId: string
  source: OpSource | 'all'
  productId: string
  fromDay: number
  toDay: number
  search: string
}

export function filterOps(ops: Operation[], f: OpFilter): Operation[] {
  const q = f.search.trim().toLowerCase()
  const out: Operation[] = []
  for (let i = ops.length - 1; i >= 0; i--) {
    const op = ops[i]
    if (op.day < f.fromDay || op.day > f.toDay) continue
    if (f.type !== 'all' && op.type !== f.type) continue
    if (f.source !== 'all' && op.source !== f.source) continue
    if (f.storeId !== 'all' && op.storeId !== f.storeId) continue
    if (f.productId !== 'all' && !op.lines.some((l) => l.productId === f.productId) && !op.missed?.some((m) => m.productId === f.productId)) continue
    if (q) {
      const hay = [
        `#${op.id}`,
        op.note ?? '',
        ...op.lines.map((l) => PRODUCT_BY_ID[l.productId].name),
        ...(op.missed ?? []).map((m) => PRODUCT_BY_ID[m.productId].name),
        op.deliveryId ? `поставка №${op.deliveryId}` : '',
      ]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(q)) continue
    }
    out.push(op)
  }
  return out
}

export interface DayPoint {
  day: number
  revenue: number
  result: number
  cashEnd: number
}

export function dailySeries(state: GameState, storeId = 'all'): DayPoint[] {
  const map = new Map<number, DayPoint>()
  for (const d of state.archive) {
    const p: DayPoint = { day: d.day, revenue: 0, result: 0, cashEnd: d.cashEnd }
    for (const [sid, sums] of Object.entries(d.byStore)) {
      if (storeId !== 'all' && sid !== storeId) continue
      p.revenue += sums.revenue
      p.result += sums.revenue - sums.purchases - sums.opex - sums.investments
    }
    map.set(d.day, p)
  }
  let cash = state.checkpoint?.cash ?? state.initialCash
  for (const op of state.ops) {
    let p = map.get(op.day)
    if (!p) {
      p = { day: op.day, revenue: 0, result: 0, cashEnd: cash }
      map.set(op.day, p)
    }
    cash = op.cashAfter
    p.cashEnd = cash
    if (storeId !== 'all' && op.storeId !== storeId) continue
    if (op.type === 'sale') {
      p.revenue += op.amount
      p.result += op.amount
    } else if (op.type === 'purchase' || op.type === 'expense' || op.type === 'investment') p.result += op.amount
  }
  return [...map.values()].sort((a, b) => a.day - b.day)
}

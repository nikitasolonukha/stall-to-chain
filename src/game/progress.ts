import { STAGE_INFO } from '../engine/catalog'
import { fixedCosts, nextStoreName, openStoreChecks, runwayDays, upgradeChecks } from '../engine/engine'
import { summarize } from '../engine/reports'
import type { GameState, Operation } from '../engine/types'
import { fmt } from '../engine/engine'
import { CATEGORY_SHORT, pname } from '../ui/format'

/** Насколько выполнено одно условие: 0…1 */
export function checkRatio(c: { ok: boolean; current: string; target: string }): number {
  if (c.ok) return 1
  const cur = Number(c.current.replace(/[^\d-]/g, ''))
  const tgt = Number(c.target.replace(/[^\d]/g, ''))
  if (!Number.isFinite(cur) || !tgt) return 0
  return Math.max(0, Math.min(1, cur / tgt))
}

/** Прогресс до следующего этапа: среднее по условиям, каждое не больше 100% */
export function stageProgress(g: GameState): { next: string | null; pct: number; ready: boolean; done?: boolean } {
  if (g.stage === 'chain' && !nextStoreName(g)) return { next: null, pct: 100, ready: false, done: true }
  const checks = g.stage === 'stall' ? upgradeChecks(g) : openStoreChecks(g)
  const next = g.stage === 'stall' ? STAGE_INFO.shop.title : g.stage === 'shop' ? STAGE_INFO.chain.title : `точка ${g.stores.length + 1}`
  const pct = Math.round((checks.reduce((s, c) => s + checkRatio(c), 0) / checks.length) * 100)
  return { next, pct, ready: checks.every((c) => c.ok) }
}

export interface DaySummary {
  day: number
  revenue: number
  purchases: number
  opex: number
  investments: number
  result: number
  served: number
  missedCustomers: number
  missedUnits: { name: string; qty: number }[]
  autoOrders: number
  autoUnits: number
  forecastMoves: { name: string; store: string; before: number; after: number }[]
  cash: number
  /** предупреждения движка за этот день: минус в кассе, автозаказ не прошёл и т. п. */
  warnings: { kind: 'warn' | 'bad'; text: string }[]
  /** на сколько дней хватит свободных денег на аренду и зарплату */
  runway: number
  fixed: number
  loan: number
}

export function daySummary(g: GameState, day: number): DaySummary {
  const s = summarize(g.ops, { fromDay: day, toDay: day, storeId: 'all' }, g.archive)
  const missed: Record<string, number> = {}
  for (const op of g.ops) {
    if (op.day !== day || !op.missed) continue
    for (const m of op.missed) missed[m.productId] = (missed[m.productId] ?? 0) + m.qty
  }
  const auto = g.autoLog.filter((e) => e.day === day && e.result === 'ordered')
  const moves = g.adaptation.history
    .filter((h) => h.day === day)
    .sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before))
    .slice(0, 3)
    .map((h) => ({ name: pname(h.productId), store: g.stores.find((x) => x.id === h.storeId)?.name ?? '', before: h.before, after: h.after }))
  return {
    day,
    revenue: s.revenue,
    purchases: s.purchases,
    opex: s.opex,
    investments: s.investments,
    result: s.result,
    served: s.salesCount,
    missedCustomers: s.missedCount,
    missedUnits: Object.entries(missed)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, qty]) => ({ name: pname(id), qty })),
    autoOrders: new Set(auto.map((e) => e.storeId)).size,
    autoUnits: auto.reduce((x, e) => x + e.qty, 0),
    forecastMoves: moves,
    cash: g.cash,
    warnings: g.messages
      .filter((m) => (m.day === day || m.day === day + 1) && (m.kind === 'warn' || m.kind === 'bad'))
      .map((m) => ({ kind: m.kind as 'warn' | 'bad', text: m.text }))
      .filter((m, i, a) => a.findIndex((x) => x.text === m.text) === i)
      .slice(-4),
    runway: runwayDays(g),
    fixed: fixedCosts(g),
    loan: g.loan,
  }
}

/** Короткая строка для ленты событий над сценой */
export function shortOp(op: Operation): { text: string; tone: 'pos' | 'neg' | 'warn' | 'info' } {
  switch (op.type) {
    case 'sale':
      if (!op.lines.length) return { text: `${op.note ?? 'Доход филиала'} · +${fmt(op.amount)} ₽`, tone: 'pos' }
      return { text: `Продажа ${op.lines.map((l) => `${pname(l.productId)} ×${-l.qty}`).join(', ')} · +${fmt(op.amount)} ₽`, tone: 'pos' }
    case 'missed':
      return { text: `Ушёл без покупки: нет ${op.missed!.map((m) => pname(m.productId)).join(', ')}`, tone: 'warn' }
    case 'purchase':
      return { text: `Поставка +${op.lines.reduce((s, l) => s + l.qty, 0)} шт · −${fmt(-op.amount)} ₽`, tone: 'neg' }
    case 'expense':
      return { text: `${CATEGORY_SHORT[op.category!]} · −${fmt(-op.amount)} ₽`, tone: 'neg' }
    case 'investment':
      return { text: `${op.note} · −${fmt(-op.amount)} ₽`, tone: 'neg' }
    case 'withdrawal':
      return { text: `Владелец забрал ${fmt(op.ownerDelta!)} ₽`, tone: 'info' }
    case 'deposit':
      return { text: `Владелец вложил ${fmt(op.amount)} ₽`, tone: 'pos' }
    case 'loan':
      return { text: op.amount > 0 ? `Кредит +${fmt(op.amount)} ₽` : `Погашение кредита −${fmt(-op.amount)} ₽`, tone: 'info' }
  }
}

/** Карточка для ленты событий под улицей: что случилось, сумма крупно, подробности мелко */
export function tickCard(op: Operation): { title: string; amount: string; detail: string; tone: 'pos' | 'neg' | 'warn' | 'info' } {
  const money = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v))} ₽`
  switch (op.type) {
    case 'sale':
      if (!op.lines.length) return { title: 'Доход филиала', amount: money(op.amount), detail: op.note ?? '', tone: 'pos' }
      return { title: 'Продажа', amount: money(op.amount), detail: op.lines.map((l) => `${pname(l.productId)} ×${-l.qty}`).join(', '), tone: 'pos' }
    case 'missed':
      return { title: 'Ушёл без покупки', amount: '0 ₽', detail: `нет: ${op.missed!.map((m) => pname(m.productId)).join(', ')}`, tone: 'warn' }
    case 'purchase':
      return { title: 'Поставка', amount: money(op.amount), detail: `+${op.lines.reduce((s, l) => s + l.qty, 0)} шт. на полки`, tone: 'neg' }
    case 'expense':
      return {
        title: CATEGORY_SHORT[op.category!] ?? 'Расход',
        amount: money(op.amount),
        detail: op.category === 'rent' || op.category === 'salary' || op.category === 'delivery' || op.category === 'interest' ? 'расход бизнеса' : (op.note ?? 'расход бизнеса'),
        tone: 'neg',
      }
    case 'investment':
      return { title: 'Вложение', amount: money(op.amount), detail: op.note ?? '', tone: 'neg' }
    case 'withdrawal':
      return { title: 'Владелец забрал', amount: `${fmt(op.ownerDelta!)} ₽`, detail: 'в карман, не расход', tone: 'info' }
    case 'deposit':
      return { title: 'Вложил из кармана', amount: money(op.amount), detail: 'не выручка', tone: 'pos' }
    case 'loan':
      return { title: op.amount > 0 ? 'Кредит банка' : 'Погашение кредита', amount: money(op.amount), detail: op.amount > 0 ? 'долг, не выручка' : 'долг меньше', tone: 'info' }
  }
}

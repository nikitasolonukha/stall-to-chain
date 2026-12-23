import { PRODUCT_BY_ID } from '../engine/catalog'
import { fmt } from '../engine/engine'
import type { ExpenseCategory, Operation, OpSource, OpType } from '../engine/types'

export const rub = (n: number) => `${fmt(n)}\u00a0₽`
export const signed = (n: number) => (n > 0 ? `+${fmt(n)} ₽` : n < 0 ? `−${fmt(-n)} ₽` : '0 ₽')
export const num = (n: number, digits = 1) => n.toLocaleString('ru-RU', { maximumFractionDigits: digits }).replace(/[  ]/g, ' ')

export const OP_TYPE_LABEL: Record<OpType, string> = {
  sale: 'Продажа',
  missed: 'Ушёл без покупки',
  purchase: 'Поставка',
  expense: 'Расход',
  withdrawal: 'Владельцу',
  investment: 'Вложение',
  deposit: 'Из кармана',
  loan: 'Кредит',
}

export const SOURCE_LABEL: Record<OpSource, string> = {
  player: 'вы',
  auto: 'автоматика',
  sim: 'симуляция',
  system: 'система',
}

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  rent: 'Аренда',
  salary: 'Зарплата',
  delivery: 'Доставка',
  upgrade: 'Расширение',
  open_store: 'Новая точка',
  interest: 'Проценты по кредиту',
  marketing: 'Реклама и ярмарки',
  repair: 'Ремонт и проверки',
  fine: 'Штрафы',
  service: 'Сервис и договоры',
  equipment: 'Оборудование',
  dc: 'Распределительный центр',
  city: 'Новый город',
}

/** Короткие подписи для ленты событий */
export const CATEGORY_SHORT: Record<ExpenseCategory, string> = {
  rent: 'Аренда',
  salary: 'Зарплата',
  delivery: 'Доставка',
  upgrade: 'Ремонт',
  open_store: 'Новая точка',
  interest: 'Проценты',
  marketing: 'Реклама',
  repair: 'Ремонт',
  fine: 'Штраф',
  service: 'Сервис',
  equipment: 'Оборудование',
  dc: 'Склад РЦ',
  city: 'Новый город',
}

export const pname = (id: string) => PRODUCT_BY_ID[id]?.name ?? id

export function opGoods(op: Operation): string {
  const parts = op.lines.map((l) => `${pname(l.productId)} ${l.qty > 0 ? '+' : '−'}${Math.abs(l.qty)} → ${l.stockAfter}`)
  if (op.missed) parts.push(...op.missed.map((m) => `нет: ${pname(m.productId)} ×${m.qty}`))
  return parts.join(', ')
}

/** Человеческое описание операции: что произошло и что изменилось */
export function describeOp(op: Operation, storeName: (id: string | null) => string): string {
  const where = op.storeId ? ` · ${storeName(op.storeId)}` : ''
  switch (op.type) {
    case 'sale': {
      if (!op.lines.length) return op.note ?? 'Доход филиала в другом городе'
      const goods = op.lines.map((l) => `${pname(l.productId)} ×${-l.qty} по ${fmt(l.unitPrice)} ₽ (осталось ${l.stockAfter})`).join(', ')
      const miss = op.missed ? `. Не нашлось: ${op.missed.map((m) => `${pname(m.productId)} ×${m.qty}`).join(', ')}` : ''
      return `Продажа${where}: ${goods}${miss}. Касса ${signed(op.amount)} → ${rub(op.cashAfter)}`
    }
    case 'missed':
      return `Покупатель ушёл${where}: на полке нет ${op.missed!.map((m) => `${pname(m.productId)} ×${m.qty}`).join(', ')}. Деньги и остатки не изменились`
    case 'purchase': {
      const goods = op.lines.map((l) => `${pname(l.productId)} +${l.qty} (стало ${l.stockAfter})`).join(', ')
      return `Поставка №${op.deliveryId} принята${where}: ${goods}. Касса ${signed(op.amount)} → ${rub(op.cashAfter)}${op.note ? `. ${op.note}` : ''}`
    }
    case 'expense':
      return `${CATEGORY_LABEL[op.category!]}${where}${op.note && !/^(Аренда|Зарплата|Доставка|Проценты)/.test(op.note) ? ` (${op.note})` : ''}: ${signed(op.amount)} → касса ${rub(op.cashAfter)}`
    case 'investment':
      return `${op.note}: ${signed(op.amount)} → касса ${rub(op.cashAfter)}`
    case 'withdrawal':
      return `Владелец забрал ${rub(op.ownerDelta!)}: касса бизнеса → ${rub(op.cashAfter)}`
    case 'deposit':
      return `Владелец вложил ${rub(op.amount)} из своего кармана: касса бизнеса → ${rub(op.cashAfter)}`
    case 'loan':
      return op.amount > 0 ? `Кредит банка ${rub(op.amount)}: касса → ${rub(op.cashAfter)}` : `Погашение кредита ${rub(-op.amount)}: касса → ${rub(op.cashAfter)}`
  }
}

/** 1 операция, 2 операции, 5 операций */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b === 1) return one
  if (b >= 2 && b <= 4) return few
  return many
}

import type { Product, StageId, StoreKind } from './types'

// Справочник товаров. baseDemand — «оценка поставщика» для ларька.
// Настоящий спрос в каждой точке отличается (скрытый множитель места, тренды, выходные),
// поэтому прогноз приходится уточнять по накопленным продажам.
export const PRODUCTS: Product[] = [
  { id: 'water', name: 'Вода 0,5 л', unit: 'шт', category: 'Напитки', buyPrice: 22, basePrice: 45, baseDemand: 26, elasticity: 1.3, unlock: 'stall', color: '#5b9bd5' },
  { id: 'bread', name: 'Батон', unit: 'шт', category: 'Хлеб', buyPrice: 24, basePrice: 42, baseDemand: 20, elasticity: 0.6, unlock: 'stall', color: '#c8964a' },
  { id: 'milk', name: 'Молоко 1 л', unit: 'шт', category: 'Молочное', buyPrice: 58, basePrice: 92, baseDemand: 14, elasticity: 0.8, unlock: 'stall', color: '#e6e1d3' },
  { id: 'chips', name: 'Чипсы', unit: 'пачка', category: 'Снеки', buyPrice: 62, basePrice: 109, baseDemand: 12, elasticity: 1.5, unlock: 'stall', color: '#e3b23c' },
  { id: 'gum', name: 'Жвачка', unit: 'шт', category: 'Снеки', buyPrice: 16, basePrice: 39, baseDemand: 18, elasticity: 1.1, unlock: 'stall', color: '#e07a8f' },

  { id: 'eggs', name: 'Яйца, 10 шт', unit: 'уп', category: 'Молочное', buyPrice: 82, basePrice: 129, baseDemand: 8, elasticity: 0.7, unlock: 'shop', color: '#f0d9a7' },
  { id: 'cheese', name: 'Сыр 200 г', unit: 'шт', category: 'Молочное', buyPrice: 170, basePrice: 269, baseDemand: 5, elasticity: 1.2, unlock: 'shop', color: '#f2c14e' },
  { id: 'apples', name: 'Яблоки 1 кг', unit: 'кг', category: 'Фрукты', buyPrice: 74, basePrice: 129, baseDemand: 9, elasticity: 1.0, unlock: 'shop', color: '#9bbf4a' },
  { id: 'energy', name: 'Энергетик', unit: 'шт', category: 'Напитки', buyPrice: 56, basePrice: 99, baseDemand: 4, elasticity: 1.2, unlock: 'shop', color: '#4fb39b' },
  { id: 'choco', name: 'Шоколад', unit: 'шт', category: 'Снеки', buyPrice: 48, basePrice: 89, baseDemand: 8, elasticity: 1.3, unlock: 'shop', color: '#7a4b35' },

  { id: 'pizza', name: 'Пицца замороженная', unit: 'шт', category: 'Заморозка', buyPrice: 175, basePrice: 299, baseDemand: 3, elasticity: 1.4, unlock: 'chain', color: '#d0583b' },
  { id: 'soap', name: 'Средство для посуды', unit: 'шт', category: 'Хозтовары', buyPrice: 95, basePrice: 169, baseDemand: 3, elasticity: 0.9, unlock: 'chain', color: '#7fb3d5' },
]

export const PRODUCT_BY_ID: Record<string, Product> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]))

export const STAGE_ORDER: StageId[] = ['stall', 'shop', 'chain']

export const STAGE_INFO: Record<StageId, { title: string; perks: string[] }> = {
  stall: {
    title: 'Ларёк',
    perks: ['5 товаров', 'склад до 60 шт. на товар', '1 правило автозаказа', 'аренда 500 ₽ в день'],
  },
  shop: {
    title: 'Магазин',
    perks: ['+5 товаров (яйца, сыр, яблоки, энергетик, шоколад)', 'поток покупателей ×2,2', 'склад до 200 шт. на товар', 'до 10 правил автозаказа', 'аренда 1 500 ₽ и продавец 1 200 ₽ в день'],
  },
  chain: {
    title: 'Торговая сеть',
    perks: ['открытие новых точек (до 4)', '+2 товара (пицца, хозтовары)', 'скидка поставщика 8% за объём', 'правила сразу на всю сеть', 'сравнение точек в отчёте'],
  },
}

export const KIND_CONFIG: Record<StoreKind, { demandMult: number; capacity: number; rent: number; salary: number; deliveryFee: number }> = {
  stall: { demandMult: 1, capacity: 60, rent: 500, salary: 0, deliveryFee: 150 },
  shop: { demandMult: 2.2, capacity: 200, rent: 1500, salary: 1200, deliveryFee: 300 },
}

export const RULE_LIMIT: Record<StageId, number> = { stall: 1, shop: 10, chain: 30 }

export const START_CASH = 5000

export const UPGRADE_SHOP = {
  cost: 20000,
  minRevenue: 30000,
  minDay: 5,
}

export const OPEN_STORE = {
  cost: 45000,
  minGrossProfit: 80000,
  minShopDays: 5,
  maxStores: 4,
}

export const CHAIN_DISCOUNT = 0.08

/** Кредитная линия банка: лимит зависит от этапа, проценты списываются каждый вечер */
export const LOAN_LIMIT: Record<StageId, number> = { stall: 10000, shop: 40000, chain: 150000 }
export const LOAN_RATE = 0.01

/** Сколько дней аренды и зарплаты держать в резерве: роботы его не тратят, развитие требует его сверху */
export const RESERVE_DAYS = 2
export const GROWTH_CUSHION_DAYS = 3

/** Насколько сильно общий уровень цен точки отпугивает покупателей (поток × индекс цен^−k) */
export const PRICE_TRAFFIC_K = 1.2

export const STORE_NAMES = ['На Садовой', 'У вокзала', 'Северный', 'Речной']

export function stageRank(s: StageId): number {
  return STAGE_ORDER.indexOf(s)
}

export function isUnlocked(p: Product, stage: StageId): boolean {
  return stageRank(stage) >= stageRank(p.unlock)
}

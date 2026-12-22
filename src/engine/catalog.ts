import type { DistrictId, Product, StageId, StoreKind } from './types'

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

export const STORE_NAMES = ['На Садовой', 'У вокзала', 'Северный', 'Речной', 'Парковый', 'Заречный', 'Липовый', 'Центральный']

export function stageRank(s: StageId): number {
  return STAGE_ORDER.indexOf(s)
}

export function isUnlocked(p: Product, stage: StageId): boolean {
  return stageRank(stage) >= stageRank(p.unlock)
}

export interface District {
  id: DistrictId
  title: string
  /** Как называется точка в этом районе (для двора — по порядку из STORE_NAMES) */
  place?: string
  /** Общий поток покупателей */
  traffic: number
  /** Множитель аренды */
  rent: number
  /** Спрос по категориям товаров (нет категории — ×1) */
  cats: Record<string, number>
  /** Отдельные товары поверх категории */
  items?: Record<string, number>
  /** Будни и выходные: у обычной точки 0,95 и 1,25 */
  weekday: number
  weekend: number
  /** Насколько покупатели чувствуют цену: ×эластичность */
  elastic: number
  /** Одной строкой для карточки участка */
  text: string
}

/** Районы точек сети. «Двор» в точности повторяет точку версии 1 (путь из рилса не меняется). */
export const DISTRICTS: Record<DistrictId, District> = {
  yard: { id: 'yard', title: 'Двор', traffic: 1, rent: 1, cats: {}, weekday: 0.95, weekend: 1.25, elastic: 1, text: 'Обычный спрос на всё, в выходные людей больше.' },
  station: {
    id: 'station',
    title: 'Вокзал',
    place: 'Привокзальный',
    traffic: 1.35,
    rent: 1.6,
    cats: { Напитки: 1.45, Снеки: 1.4, Молочное: 0.6, Хлеб: 0.85, Фрукты: 0.8, Хозтовары: 0.45, Заморозка: 0.7 },
    weekday: 1,
    weekend: 1,
    elastic: 0.85,
    text: 'Людей много каждый день, берут воду и снеки и не смотрят на цену. Аренда дорогая, молочное и хозтовары почти не идут.',
  },
  sleep: {
    id: 'sleep',
    title: 'Спальный район',
    place: 'Жилой квартал',
    traffic: 0.95,
    rent: 0.75,
    cats: { Молочное: 1.4, Хлеб: 1.45, Фрукты: 1.3, Хозтовары: 1.5, Заморозка: 1.3, Снеки: 0.8 },
    items: { energy: 0.55 },
    weekday: 0.85,
    weekend: 1.5,
    elastic: 1.15,
    text: 'Дешёвая аренда. Хлеб, молоко, фрукты и хозтовары, особенно в выходные. Цены замечают.',
  },
  uni: {
    id: 'uni',
    title: 'Университет',
    place: 'Студенческий',
    traffic: 1.1,
    rent: 1,
    cats: { Снеки: 1.6, Напитки: 1.2, Заморозка: 1.25, Молочное: 0.7, Хозтовары: 0.35, Фрукты: 0.8 },
    items: { energy: 1.9, cheese: 0.5 },
    weekday: 1.2,
    weekend: 0.55,
    elastic: 1.35,
    text: 'Студенты: энергетики, чипсы, шоколад, пицца. В выходные пусто, к ценам очень чувствительны.',
  },
  office: {
    id: 'office',
    title: 'Бизнес-центр',
    place: 'Деловой',
    traffic: 1,
    rent: 1.4,
    cats: { Напитки: 1.3, Фрукты: 1.35, Молочное: 1.1, Хозтовары: 0.5, Хлеб: 0.8 },
    items: { cheese: 1.4, choco: 1.2 },
    weekday: 1.35,
    weekend: 0.4,
    elastic: 0.7,
    text: 'В будни обеденный наплыв, цену почти не замечают — можно держать выше. В выходные почти пусто, аренда выше обычной.',
  },
}

export const DISTRICT_ORDER: DistrictId[] = ['yard', 'station', 'sleep', 'uni', 'office']

/** Множитель спроса района на товар (категория × отдельный товар) */
export function districtMult(d: District, p: Product): number {
  return (d.cats[p.category] ?? 1) * (d.items?.[p.id] ?? 1)
}

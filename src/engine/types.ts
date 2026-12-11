// Все типы состояния игры. Состояние — обычный JSON-совместимый объект,
// поэтому его можно целиком сохранить в IndexedDB и восстановить.

export type StageId = 'stall' | 'shop' | 'chain'
export type StoreKind = 'stall' | 'shop'
export type ProductId = string

export interface Product {
  id: ProductId
  name: string
  unit: string
  category: string
  /** Цена закупки у поставщика, ₽ за единицу */
  buyPrice: number
  /** Рекомендованная цена продажи, ₽ */
  basePrice: number
  /** Оценка спроса из справочника поставщика: шт. в день для ларька при рекомендованной цене */
  baseDemand: number
  /** Насколько спрос падает при росте цены: спрос × (базовая/текущая)^elasticity */
  elasticity: number
  /** С какого этапа товар доступен */
  unlock: StageId
  color: string
}

export interface BasketItem {
  productId: ProductId
  qty: number
}

export interface Customer {
  id: number
  items: BasketItem[]
  /** Вариант внешности для сцены */
  look: number
}

export interface StoreState {
  id: string
  name: string
  kind: StoreKind
  openedDay: number
  stock: Record<ProductId, number>
  /** Скользящая средняя цена закупки — для себестоимости проданного */
  avgCost: Record<ProductId, number>
  prices: Record<ProductId, number>
  /** Скрытый множитель спроса места (игрок его не видит, адаптация его «узнаёт») */
  location: Record<ProductId, number>
  /** Очередь покупателей текущего дня */
  queue: Customer[]
  /** Спрос за текущий день: сколько штук просили (продано + не хватило) */
  todayRequested: Record<ProductId, number>
  todaySold: Record<ProductId, number>
}

export type DeliveryStatus = 'in_transit' | 'arrived'

export interface DeliveryLine {
  productId: ProductId
  qty: number
  unitCost: number
}

export interface Delivery {
  id: number
  storeId: string
  createdDay: number
  arriveDay: number
  lines: DeliveryLine[]
  /** Стоимость товаров (без доставки) */
  cost: number
  fee: number
  source: OpSource
  ruleIds: string[]
  status: DeliveryStatus
  /** Пометка для операции приёмки (например, «Стартовый завоз новой точки») */
  note?: string
}

export type OpType = 'sale' | 'missed' | 'purchase' | 'expense' | 'withdrawal' | 'investment' | 'deposit' | 'loan'
export type OpSource = 'player' | 'auto' | 'sim' | 'system'
export type ExpenseCategory = 'rent' | 'salary' | 'delivery' | 'upgrade' | 'open_store' | 'interest'

export interface OpLine {
  productId: ProductId
  /** Изменение запаса: + при поставке, − при продаже */
  qty: number
  /** Цена за единицу (продажи или закупки) */
  unitPrice: number
  /** Себестоимость единицы на момент продажи (только для продаж) */
  unitCost?: number
  /** Остаток товара в магазине после операции */
  stockAfter: number
}

export interface Operation {
  id: number
  day: number
  type: OpType
  storeId: string | null
  source: OpSource
  lines: OpLine[]
  /** Чего не хватило покупателю */
  missed?: BasketItem[]
  /** Изменение денег бизнеса: + приход, − расход */
  amount: number
  /** Деньги бизнеса после операции */
  cashAfter: number
  /** Изменение кошелька владельца: + вывод себе, − вложение из кармана в бизнес */
  ownerDelta?: number
  /** Изменение долга по кредиту: + взяли, − погасили */
  loanDelta?: number
  category?: ExpenseCategory
  ruleIds?: string[]
  deliveryId?: number
  note?: string
}

export type RuleTrigger =
  | { kind: 'stock_below'; units: number }
  | { kind: 'cover_below'; days: number }

export type RuleAction =
  | { kind: 'fixed'; qty: number }
  | { kind: 'up_to'; level: number }
  | { kind: 'cover'; days: number }

export interface Rule {
  id: string
  name: string
  enabled: boolean
  /** id магазина или '*' — все магазины сети */
  storeId: string
  /** id товара или '*' — все товары */
  productId: string
  trigger: RuleTrigger
  action: RuleAction
  createdDay: number
}

export interface AutoLogEntry {
  day: number
  ruleId: string
  ruleName: string
  storeId: string
  productId: ProductId
  result: 'ordered' | 'skipped'
  qty: number
  cost: number
  forecast: number
  stockBefore: number
  reason: string
}

export interface ForecastCell {
  /** Текущая оценка спроса, шт./день */
  value: number
  /** Стартовая оценка из справочника */
  initial: number
  /** Сколько дней данных учтено */
  samples: number
  lastObserved: number | null
  lastDay: number | null
}

export interface AdaptationHistoryEntry {
  day: number
  storeId: string
  productId: ProductId
  before: number
  observed: number
  after: number
}

export interface Adaptation {
  /** Скорость обучения экспоненциального сглаживания */
  alpha: number
  forecast: Record<string, Record<ProductId, ForecastCell>>
  history: AdaptationHistoryEntry[]
  resets: number
  lastResetDay: number | null
}

export interface GameMessage {
  id: number
  day: number
  kind: 'info' | 'good' | 'warn' | 'bad'
  text: string
}

export interface GameState {
  schema: 1
  seed: number
  rng: number
  day: number
  stage: StageId
  initialCash: number
  /** Деньги бизнеса */
  cash: number
  /** Деньги, которые игрок забрал себе */
  ownerWallet: number
  /** Долг по кредиту банка */
  loan: number
  stores: StoreState[]
  deliveries: Delivery[]
  ops: Operation[]
  rules: Rule[]
  autoLog: AutoLogEntry[]
  adaptation: Adaptation
  messages: GameMessage[]
  nextId: number
  /** День, когда открылся этап (для условий и истории) */
  stageDays: Partial<Record<StageId, number>>
  /** Старые дни журнала, свёрнутые в дневные итоги (подробно хранятся последние дни) */
  archive: ArchiveDay[]
  checkpoint: JournalCheckpoint | null
  /** Метка игры для архива чеков в отдельном хранилище IndexedDB (ключи «метка|день») */
  archiveId: string
  /** Подробные операции свёрнутых дней, которые ещё не записаны в архив чеков; store.ts выгружает их при сохранении */
  pendingArchive: Operation[]
  /** Сколько операций создано за всю игру (журнал хранит не все) */
  opsMade: number
  /** Накопительные итоги для условий развития (дублируют сумму по журналу, сверяются в тестах) */
  totals: { revenue: number; cogs: number }
}

/** Итоги одного дня по одной точке (или по компании: ключ '' — операции без точки) */
export interface DaySums {
  revenue: number
  cogs: number
  purchases: number
  expenses: Record<ExpenseCategory, number>
  opex: number
  investments: number
  withdrawals: number
  deposits: number
  loanNet: number
  netCash: number
  salesCount: number
  missedCount: number
  unitsSold: number
  unitsMissed: number
  unitsReceived: number
  opsCount: number
}

/** Свёрнутый день журнала: подробные операции удалены, итоги остались */
export interface ArchiveDay {
  day: number
  cashEnd: number
  byStore: Record<string, DaySums>
  /** Подробные чеки дня лежат в архиве IndexedDB. false/нет — сохранение старой версии, остались только итоги */
  detail?: boolean
}

/** Контрольная точка: состояние на конец последнего свёрнутого дня, с неё продолжается сверка */
export interface JournalCheckpoint {
  day: number
  cash: number
  owner: number
  loan: number
  revenue: number
  /** остаток по ключу «точка|товар» */
  stock: Record<string, number>
  ops: number
}

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string }

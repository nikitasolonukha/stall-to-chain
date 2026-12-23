// Все типы состояния игры. Состояние — обычный JSON-совместимый объект,
// поэтому его можно целиком сохранить в IndexedDB и восстановить.

export type StageId = 'stall' | 'shop' | 'chain'
export type StoreKind = 'stall' | 'shop'
/** Район точки: двор (обычный), вокзал, спальный район, университет, бизнес-центр */
export type DistrictId = 'yard' | 'station' | 'sleep' | 'uni' | 'office'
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
  /** Район. Нет поля (сохранения версии 1) — обычный двор */
  district?: DistrictId
  /** Точка выкуплена у конкурента: в лимит точек не входит, место под свою не занимает */
  acquired?: boolean
  /** Уровни роста точки 0–5: вывеска, витрина, касса, зал, фасад */
  growth?: number
  /** Премиум-ремонт (путь «Премиум»): покупатели меньше смотрят на цену */
  premium?: boolean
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
/** Расходы: rent…interest, marketing (реклама, ярмарка, лояльность), repair (ремонт, подготовка к проверке), fine (штраф), service (курьеры).
 *  Вложения в рост: upgrade, open_store, equipment (оборудование, карта лояльности), dc (распределительный центр), city (выход в новый город). */
export type ExpenseCategory = 'rent' | 'salary' | 'delivery' | 'upgrade' | 'open_store' | 'interest' | 'marketing' | 'repair' | 'fine' | 'service' | 'equipment' | 'dc' | 'city'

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

/** Условия второго прохождения: без них игра как обычно */
export interface GameMods {
  rent?: boolean
  oneSupplier?: boolean
  noRobots?: boolean
  /** новая игра+: «Бабушкина тетрадь» — подсказка на завтра с первого дня */
  plus?: boolean
}

/** Что переходит из прошлой игры в новую игру+ */
export interface Legacy {
  runs: number
  achievements: Record<string, number>
  album: { people: string[]; goods: string[]; decor: string[]; events: string[] }
  looks: { colors: string[]; outfits: string[]; decor: string[]; nicks: string[] }
  endings: string[]
}

export interface GameState {
  mods?: GameMods
  legacy?: Legacy
  /** 1 — версия 1 (без глав), 2 — с главами и событиями; старые сохранения переводятся в loadSave */
  schema: 2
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
  /** Главы, цели, события и всё, что появилось во второй версии */
  campaign: Campaign
}

// ───────────────────────── кампания (версия 2) ─────────────────────────

export type GoalKind = 'sell' | 'no_missed' | 'revenue' | 'week_missed' | 'week_profit' | 'week_offer'

/** Цель дня или недели. Прогресс считается из журнала, награда — звёзды (на деньги не влияют) */
export interface Goal {
  kind: GoalKind
  title: string
  productId?: ProductId
  target: number
  from: number
  to: number
  stars: number
  /** null — ещё идёт, true — выполнена, false — не вышло */
  done: boolean | null
}

export interface EventChoice {
  id: string
  label: string
  /** Что будет: короткое пояснение под кнопкой */
  hint: string
  /** Сколько стоит этот вариант (если не задано — стоимость события для любого варианта, кроме отказа) */
  cost?: number
}

export type EventKind = 'wholesale' | 'ad' | 'fair' | 'feature' | 'rush' | 'regular' | 'rival' | 'heat' | 'fridge' | 'inspection' | 'supply' | 'holiday' | 'contract' | 'branch'

export type SupplierId = 'base' | 'bulk'
export type PathId = 'brand' | 'delivery' | 'premium'
export type CityId = 'industrial' | 'resort' | 'capital'

/** Конкурент рядом с одной из точек (глава 4) */
export interface Rival {
  name: string
  storeId: string
  announced: number
  /** День открытия: до него он только объявлен */
  opens: number
  /** Его уровень цен относительно рекомендованных (0,75–1,05) */
  priceIdx: number
  /** Сколько денег он готов потерять, прежде чем закрыться */
  budget: number
  closed: number | null
  /** У вас есть карта лояльности (на всю сеть) */
  loyalty: boolean
  /** Его доля покупателей в вашей точке по его товарам за последний день */
  share: number
  /** Сколько дней подряд его доля не выше 35% */
  streak: number
}

/** Событие с выбором. Пока не решено, перемотка на нём останавливается; в конце дня без решения выбирается вариант по умолчанию */
export interface GameEvent {
  uid: number
  kind: EventKind
  day: number
  title: string
  text: string
  choices: EventChoice[]
  /** Что выбирается само, если игрок не решил до конца дня */
  fallback: string
  storeId: string
  productId?: ProductId
  qty?: number
  cost?: number
  /** День, на который рассчитано событие (ярмарка в субботу) */
  target?: number
  /** Постоянный покупатель, который просит (id из REGULARS) */
  who?: string
}

/** Временный множитель спроса: реклама, ярмарка, жара. Действует с from по to включительно */
export interface Effect {
  /** '*' — все точки */
  storeId: string
  /** '*' — все товары */
  products: ProductId[] | '*'
  mult: number
  from: number
  to: number
  label: string
  /** Эффект работает, только пока цена в точке не выше этой (обещание постоянному покупателю) */
  maxPrice?: number
}

export interface Campaign {
  /** Счётчики дел для опыта: список решений обрезается, а опыт не должен уменьшаться */
  deeds: { decisions: number; scenes: number }
  /** Сюжет: что показано и что выбрано, отношения с героями, концовка */
  story?: { seen: Record<string, string>; rel: Record<string, number>; order: string[]; lastDay: number; ending: string | null }
  /** Дерево улучшений: купленные; ночная смена в точках; день торга; акции дня */
  tree?: string[]
  night?: string[]
  haggle?: number
  promos?: { storeId: string; productId: ProductId; day: number }[]
  /** Внешний вид: цвет каждой точки, наряд продавца, прозвище */
  looks: { colors: Record<string, string>; outfit: string; nick: string | null }
  /** Постоянные покупатели: когда познакомились и согласился ли игрок на их просьбу */
  regulars: Record<string, { met: number; yes: boolean }>
  /** Товар у входа (рисуется на улице) */
  feature: { storeId: string; productId: ProductId; to: number } | null
  /** Столик у остановки на день толпы */
  rush: { storeId: string; day: number } | null
  chapter: number
  /** День начала каждой главы: ключ — номер главы */
  chapterStart: Record<string, number>
  /** Главы, завершение которых интерфейс ещё не показал */
  justFinished: number[]
  stars: number
  /** Достижение → день получения */
  achievements: Record<string, number>
  daily: Goal | null
  weekly: Goal | null
  /** Итоги последних целей для ленты: день, текст, удалось ли */
  goalLog: { day: number; title: string; done: boolean; stars: number }[]
  events: GameEvent[]
  /** Решения по событиям: день, событие, выбор */
  decisions: { day: number; kind: EventKind; title: string; choice: string; label: string; active?: boolean }[]
  effects: Effect[]
  nextEventDay: number
  /** Сколько штук каждого товара продано за игру (для целей ассортимента) */
  sold: Record<ProductId, number>
  /** Итоги последних 28 дней (для целей и глав без пересчёта журнала) */
  days: { day: number; revenue: number; result: number; sales: number; missed: number }[]
  rival: Rival | null
  /** Постоянные улучшения точек: новый холодильник, витрина с напитками */
  perks: { storeId: string; id: 'fridge' | 'showcase'; day: number }[]
  /** Договоры со скидкой на категорию */
  discounts: { category: string; mult: number; to: number }[]
  /** Поставки в точку, которые сдвинутся на день (срыв поставки) */
  delays: { storeId: string; day: number }[]
  /** Поставщик сети (глава 5) */
  supplier: SupplierId
  /** Свой путь (глава 6) */
  path: PathId | null
  /** Точки, подключённые к доставке или с премиум-ремонтом */
  pathStores: string[]
  /** Категории своей марки и её качество 0–2 */
  brands: string[]
  quality: number
  /** Рейтинг доставки 3–5 */
  rating: number
  /** Филиалы в новых городах (глава 7) */
  cities: { id: CityId; level: number; manager: 'local' | 'team'; opened: number; boostTo: number }[]
  /** Рекорды бесконечного режима */
  records: { value: number; week: number }
  /** Распределительный центр: с какого дня работает */
  dc: { day: number } | null
  /** Проверки, к которым не подготовились: в этот день решается, будет ли штраф */
  inspections: { storeId: string; day: number }[]
  /** Почему перемотка должна остановиться после этого дня; сбрасывается в начале каждого вечера */
  stop: string | null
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

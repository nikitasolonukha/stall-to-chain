// Достижения: 49 штук — простые, трудные, смешные и 6 секретных.
// Награда — украшение улицы или прозвище, никогда не деньги. У каждого — значок, живой текст и прогресс.

import { PRODUCTS } from './catalog'
import { hrand } from './campaign'
import { priceBounds } from './engine'
import { levelInfo } from './progress'
import type { GameState } from './types'

export interface AchievementDef {
  id: string
  title: string
  text: string
  /** значок: глиф интерфейса или товара и цвет медали */
  icon: { ui?: string; product?: string; color: string }
  /** украшение улицы, которое открывает достижение */
  decor?: string
  /** секретное: пока не получено, видно только «???» */
  secret?: boolean
  /** сколько из скольких — для «ближайших» */
  progress?: (s: GameState) => [number, number]
}

const regYes = (s: GameState, who: string) => !!s.campaign.regulars?.[who]?.yes
const decided = (s: GameState, kind: string) => s.campaign.decisions.filter((d) => d.kind === kind && d.choice !== 'skip').length

export const ACHIEVEMENTS: AchievementDef[] = [
  // ── первые шаги
  { id: 'first_sale', title: 'Почин', text: 'Первый покупатель ушёл довольный. Бабушка бы гордилась', icon: { ui: 'coin', color: '#f5b700' }, decor: 'flowers' },
  { id: 'robot', title: 'Железный помощник', text: 'Настроить робота-закупщика. Он не пьёт чай и не опаздывает', icon: { ui: 'robot', color: '#5b8bd9' } },
  { id: 'clean_day', title: 'Никто не ушёл', text: 'День без ушедших ни с чем, от 20 продаж', icon: { ui: 'check', color: '#3ca55c' }, decor: 'garland' },
  { id: 'shop', title: 'Стены и крыша', text: 'Перестроить ларёк в магазин', icon: { ui: 'store', color: '#e2553e' }, decor: 'awning' },
  { id: 'early_shop', title: 'Бизнесмен до обеда', text: 'Магазин раньше 15-го дня. Соседи ещё не проснулись', icon: { ui: 'sun', color: '#f08a24' }, progress: (s) => [s.stage === 'stall' ? 0 : 1, 1] },
  { id: 'chain', title: 'Это уже сеть', text: 'Открыть вторую точку', icon: { ui: 'chain', color: '#2f7d6b' } },
  { id: 'four', title: 'Свой район', text: 'Собрать 4 точки', icon: { ui: 'flag', color: '#c98aa6' }, decor: 'neon', progress: (s) => [s.stores.length, 4] },
  { id: 'eight', title: 'Хозяин города', text: 'Собрать 8 точек', icon: { ui: 'flag', color: '#7b2ff7' }, decor: 'balloons', progress: (s) => [s.stores.length, 8] },
  // ── деньги
  { id: 'rev100k', title: 'Первые сто тысяч', text: 'Выручка за всё время 100 000 ₽', icon: { ui: 'coin', color: '#b3a15a' }, progress: (s) => [s.totals.revenue, 100000] },
  { id: 'rev1m', title: 'Миллионер с прилавка', text: 'Выручка за всё время 1 000 000 ₽', icon: { ui: 'coin', color: '#e0a800' }, decor: 'flag', progress: (s) => [s.totals.revenue, 1000000] },
  { id: 'rev10m', title: 'Десять миллионов', text: 'Выручка за всё время 10 000 000 ₽. Можно купить ещё ларёк. И ещё', icon: { ui: 'coin', color: '#7b2ff7' }, progress: (s) => [s.totals.revenue, 10000000] },
  { id: 'good_day', title: 'Хороший день', text: 'Заработать за день 10 000 ₽ чистыми', icon: { ui: 'up', color: '#3ca55c' }, progress: (s) => [Math.max(0, ...s.campaign.days.map((d) => d.result)), 10000] },
  { id: 'wallet', title: 'Себе на хлеб', text: 'Отложить в карман владельца 50 000 ₽', icon: { ui: 'piggy', color: '#e07a8f' }, progress: (s) => [s.ownerWallet, 50000] },
  // ── события и решения
  { id: 'wholesale', title: 'Ящиками дешевле', text: 'Купить партию у оптовика', icon: { ui: 'box', color: '#8a5a36' } },
  { id: 'ad', title: 'Про нас пишут', text: 'Дать объявление в газету', icon: { ui: 'book', color: '#5a5a5a' } },
  { id: 'fair', title: 'Ярмарочный зазывала', text: 'Поставить лоток на ярмарке', icon: { ui: 'bag', color: '#f08a24' }, decor: 'bench' },
  { id: 'feature', title: 'Хит у входа', text: 'Три раза выставить товар дня', icon: { ui: 'star', color: '#e2553e' }, progress: (s) => [decided(s, 'feature'), 3] },
  { id: 'rush', title: 'Час пик', text: 'Поставить столик у остановки, когда идёт толпа', icon: { ui: 'hand', color: '#5b8bd9' } },
  { id: 'showcase', title: 'Холодненькое', text: 'Поставить витрину с напитками или новый холодильник', icon: { product: 'water', color: '#8fd3ff' } },
  { id: 'week', title: 'Неделя как по нотам', text: 'Выполнить цель недели', icon: { ui: 'check', color: '#2f7d6b' } },
  { id: 'clean_week', title: 'Ни одного ушедшего', text: 'Семь дней подряд никто не ушёл ни с чем, от 20 продаж в день', icon: { ui: 'check', color: '#1f8a8a' }, progress: (s) => [cleanStreak(s), 7] },
  { id: 'stars25', title: 'Звездопад', text: 'Набрать 25 звёзд', icon: { ui: 'star', color: '#f5b700' }, decor: 'cat', progress: (s) => [s.campaign.stars, 25] },
  // ── люди
  { id: 'valya', title: 'Внучек', text: 'Баба Валя довольна: молоко по её цене', icon: { product: 'milk', color: '#8a6bbf' } },
  { id: 'tyoma', title: 'Чипсы для пацанов', text: 'Тёма с друзьями теперь ходят только к вам', icon: { product: 'chips', color: '#2e9e5b' } },
  { id: 'sanych', title: 'Холодильник Саныча', text: 'Саныч доволен: вода всегда холодная', icon: { product: 'water', color: '#3d6ea8' } },
  { id: 'all_regulars', title: 'Свой человек', text: 'Сказать «да» всем троим постоянным покупателям', icon: { ui: 'worker', color: '#e07a8f' }, progress: (s) => [['valya', 'tyoma', 'sanych'].filter((w) => regYes(s, w)).length, 3] },
  { id: 'milk_again', title: 'Опять молоко', text: 'Продать 100 пакетов молока. Город пьёт молоко, и это ваш город', icon: { product: 'milk', color: '#cfe3f5' }, progress: (s) => [s.campaign.sold.milk ?? 0, 100] },
  { id: 'full_range', title: 'Всё есть', text: 'Продать хотя бы по одной штуке каждого товара', icon: { product: 'soap', color: '#b3263a' }, progress: (s) => [PRODUCTS.filter((p) => (s.campaign.sold[p.id] ?? 0) > 0).length, PRODUCTS.length] },
  // ── конкурент
  { id: 'rival_out', title: 'Улица наша', text: 'Конкурент закрылся после ценовой войны', icon: { ui: 'scales', color: '#d8382c' }, decor: 'trophy' },
  { id: 'rival_buy', title: 'Поглощение', text: 'Выкупить точку конкурента. Аркадий съехал в другой район', icon: { ui: 'hand', color: '#d8382c' } },
  { id: 'loyal', title: 'Свои покупатели', text: 'Удержать долю конкурента не выше 35% 10 дней', icon: { ui: 'worker', color: '#3ca55c' } },
  // ── город и сеть
  { id: 'bulk', title: 'Оптом и в розницу', text: 'Перейти на оптовую базу', icon: { ui: 'truck', color: '#5a5a5a' } },
  { id: 'dc', title: 'Свой склад', text: 'Построить распределительный центр', icon: { ui: 'truck', color: '#f08a24' }, decor: 'truck' },
  { id: 'brand', title: 'Своя марка', text: 'Своя марка в трёх категориях', icon: { ui: 'star', color: '#b3263a' } },
  { id: 'delivery', title: 'Курьеры', text: 'Доставка на дом из пяти точек', icon: { ui: 'truck', color: '#2e9e5b' }, decor: 'scooter' },
  { id: 'premium', title: 'Дорого-богато', text: 'Премиум-ремонт в четырёх точках', icon: { ui: 'star', color: '#e0a800' } },
  { id: 'city', title: 'Второй город', text: 'Открыть филиал в новом городе', icon: { ui: 'flag', color: '#3d6ea8' }, decor: 'flag2' },
  { id: 'three_cities', title: 'Три города', text: 'Филиалы во всех трёх городах', icon: { ui: 'flag', color: '#2f5d8a' }, progress: (s) => [s.campaign.cities?.length ?? 0, 3] },
  { id: 'final', title: 'От ларька до сети', text: 'Пройти все главы', icon: { ui: 'star', color: '#ff5fa2' }, decor: 'fireworks' },
  // ── свой стиль и рост
  { id: 'renamed', title: 'Как корабль назовёшь', text: 'Дать точке своё имя', icon: { ui: 'book', color: '#f08a24' } },
  { id: 'recolor', title: 'Ремонт на вкус', text: 'Перекрасить навес точки', icon: { ui: 'store', color: '#1f8a8a' } },
  { id: 'growth5', title: 'Фасад мечты', text: 'Вырастить точку до 5-го уровня', icon: { ui: 'up', color: '#7b2ff7' }, progress: (s) => [Math.max(0, ...s.stores.map((x) => x.growth ?? 0)), 5] },
  { id: 'level10', title: 'Десятый уровень', text: 'Достичь 10-го уровня владельца', icon: { ui: 'up', color: '#e2553e' }, progress: (s) => [levelInfo(s).level, 10] },
  // ── секретные
  { id: 's_rain', title: 'Зонтик', text: 'Продать 30 штук в дождливый день. Люди под дождём тоже хотят чипсы', icon: { ui: 'moon', color: '#5b6b80' }, secret: true },
  { id: 's_minus', title: 'Всё под контролем', text: 'Уйти в минус в кассе. Бывает у всех', icon: { ui: 'sad', color: '#b3263a' }, secret: true },
  { id: 's_slip', title: 'Тактический манёвр', text: 'Увидеть, как Аркадий поднял цены, когда от него и так уходили', icon: { ui: 'scales', color: '#f5b700' }, secret: true },
  { id: 's_skip', title: 'Я подумаю', text: 'Пять раз отказаться от предложения', icon: { ui: 'cross', color: '#8f8f8f' }, secret: true },
  { id: 's_look', title: 'Я просто посмотреть', text: 'День, когда 10 человек ушли ни с чем', icon: { ui: 'search', color: '#6b4a2e' }, secret: true },
  { id: 's_maxprice', title: 'А чего так дорого?', text: 'Поставить на товар самую высокую цену', icon: { ui: 'coin', color: '#3b3f4a' }, secret: true },
]

export const ACH_BY_ID: Record<string, AchievementDef> = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]))

function cleanStreak(s: GameState): number {
  let n = 0
  for (let i = s.campaign.days.length - 1; i >= 0; i--) {
    const d = s.campaign.days[i]
    if (d.missed === 0 && d.sales >= 20) n++
    else break
  }
  return n
}

export function rainy(state: GameState, day = state.day): boolean {
  return hrand(state.seed, day, 90) < 0.15
}

/** Какие достижения выполнены прямо сейчас — по состоянию; выдаёт их campaign.checkAchievements */
export function earnedNow(s: GameState): string[] {
  const c = s.campaign
  const out: string[] = []
  const add = (id: string, ok: boolean) => ok && out.push(id)
  add('first_sale', s.totals.revenue > 0)
  add('robot', s.rules.length > 0)
  add('shop', s.stage !== 'stall')
  add('early_shop', s.stage !== 'stall' && (s.stageDays.shop ?? 99) <= 14)
  add('chain', s.stores.length >= 2)
  add('four', s.stores.length >= 4)
  add('eight', s.stores.length >= 8)
  add('rev100k', s.totals.revenue >= 100000)
  add('rev1m', s.totals.revenue >= 1000000)
  add('rev10m', s.totals.revenue >= 10000000)
  add('good_day', c.days.some((d) => d.result >= 10000))
  add('wallet', s.ownerWallet >= 50000)
  add('stars25', c.stars >= 25)
  add('feature', decided(s, 'feature') >= 3)
  add('rush', decided(s, 'rush') >= 1)
  add('clean_week', cleanStreak(s) >= 7)
  add('valya', regYes(s, 'valya'))
  add('tyoma', regYes(s, 'tyoma'))
  add('sanych', regYes(s, 'sanych'))
  add('all_regulars', ['valya', 'tyoma', 'sanych'].every((w) => regYes(s, w)))
  add('milk_again', (c.sold.milk ?? 0) >= 100)
  add('full_range', PRODUCTS.every((p) => (c.sold[p.id] ?? 0) > 0))
  add('three_cities', (c.cities?.length ?? 0) >= 3)
  add('growth5', s.stores.some((x) => (x.growth ?? 0) >= 5))
  add('level10', levelInfo(s).level >= 10)
  add('s_skip', c.decisions.filter((d) => d.choice === 'skip').length >= 5)
  const today = c.days.find((d) => d.day === s.day)
  add('s_look', !!today && today.missed >= 10)
  add('s_rain', !!today && today.sales >= 30 && rainy(s))
  add('s_minus', s.cash < 0)
  add('s_maxprice', s.stores.some((st) => Object.entries(st.prices).some(([pid, p]) => p >= priceBounds(pid as never)[1])))
  return out
}

/** Три ближайших несекретных достижения с прогрессом */
export function nearest(s: GameState, n = 3): { a: AchievementDef; cur: number; target: number }[] {
  return ACHIEVEMENTS.filter((a) => !a.secret && !s.campaign.achievements[a.id] && a.progress)
    .map((a) => {
      const [cur, target] = a.progress!(s)
      return { a, cur: Math.min(cur, target), target }
    })
    // 1 из 1 без награды — это упущенное (магазин после 15-го дня), а не «почти готово»
    .filter((x) => x.cur > 0 && x.cur < x.target)
    .sort((x, y) => y.cur / y.target - x.cur / x.target)
    .slice(0, n)
}

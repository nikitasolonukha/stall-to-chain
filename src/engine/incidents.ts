// События с главы 4: случаются сами, игрок выбирает, как ответить. У многих последствие наступает
// через 1–3 дня (жара, праздник, проверка, срыв поставки), поэтому решение — это подготовка, а не кнопка «ок».
// Все деньги — обычные операции журнала, все товары — обычные заказы и приёмки.

import { PRODUCT_BY_ID } from './catalog'
import { addEffect, grant, hrand, pick } from './campaign'
import { q, RIVAL_NAME, LOYALTY_COST, LOYALTY_FEE, buyLoyalty } from './rival'
import { availableProducts, capacity, expense, fmt, forecastOf, getStore, inTransit, placeOrder, pushMessage, recordOp } from './engine'
import type { ActionResult, EventKind, GameEvent, GameState, ProductId, StoreState } from './types'

export const INCIDENTS: EventKind[] = ['rival', 'heat', 'fridge', 'inspection', 'supply', 'holiday', 'contract']

const DAIRY: ProductId[] = ['milk', 'eggs', 'cheese']
const DRINKS: ProductId[] = ['water', 'energy']
const FESTIVE: ProductId[] = ['choco', 'cheese', 'apples', 'pizza']
/** Без конца: постоянные улучшения точки хранятся как эффект до этого дня */
export const FOREVER = 1_000_000

const has = (state: GameState, storeId: string, id: 'fridge' | 'showcase') => state.campaign.perks.some((p) => p.storeId === storeId && p.id === id)
const avail = (state: GameState, ids: ProductId[]) => ids.filter((id) => availableProducts(state).some((p) => p.id === id))
const names = (ids: ProductId[]) => ids.map((id) => PRODUCT_BY_ID[id].name.toLowerCase()).join(', ')

function base(state: GameState, kind: EventKind, store: StoreState | null, title: string, text: string, choices: GameEvent['choices'], fallback: string, extra: Partial<GameEvent> = {}): GameEvent {
  return { uid: state.nextId++, kind, day: state.day, storeId: store?.id ?? '*', title, text, choices, fallback, ...extra }
}

export function makeIncident(state: GameState, kind: EventKind): GameEvent | null {
  const d = state.day
  const store = pick(state.stores, hrand(state.seed, d, 61))
  switch (kind) {
    case 'rival': {
      const r = state.campaign.rival!
      return base(
        state,
        'rival',
        getStore(state, r.storeId),
        `Рядом открывается «${RIVAL_NAME}»`,
        `Через 3 дня рядом с ${q(getStore(state, r.storeId).name)} откроется дискаунтер: цены на 8% ниже рекомендованных. Он заберёт часть покупателей по своим товарам; сыра, яблок, пиццы и хозтоваров у него нет. Каждое воскресенье он подстраивает цены под ваши.`,
        [
          { id: 'loyalty', label: `Карта лояльности за ${fmt(LOYALTY_COST)} ₽`, hint: `его доля меньше на 40%; ${LOYALTY_FEE * 100}% выручки каждый вечер на скидки`, cost: LOYALTY_COST },
          { id: 'skip', label: 'Посмотрим, что он сделает', hint: 'цены и карту можно поменять позже в окне «Развитие»' },
        ],
        'skip',
      )
    }
    case 'heat': {
      const drinks = avail(state, DRINKS)
      const top = store
      return base(
        state,
        'heat',
        top,
        'Через 2 дня жара',
        `Синоптики обещают жару на 3 дня (дни ${d + 2}–${d + 4}): ${names(drinks)} будут брать почти вдвое чаще, молоко — меньше. Робот узнает о жаре только по продажам, то есть с опозданием.`,
        [
          { id: 'stock', label: 'Заказать напитки на жару', hint: 'во все точки: 2 дня прогноза воды и энергетиков сверху, привезут завтра', cost: 0 },
          { id: 'showcase', label: `Холодильник-витрина в ${q(top.name)} за 12 000 ₽`, hint: 'напитки там +15% навсегда, и сейчас тоже', cost: 12000 },
          { id: 'skip', label: 'Обойдёмся', hint: 'полки опустеют в первый же жаркий день' },
        ],
        'skip',
        { target: d + 2 },
      )
    }
    case 'fridge': {
      const cands = state.stores.filter((s) => !has(state, s.id, 'fridge'))
      if (!cands.length || state.stage === 'stall') return null
      const st = pick(cands, hrand(state.seed, d, 62))
      return base(
        state,
        'fridge',
        st,
        `Сломался холодильник в ${q(st.name)}`,
        `Молочное (${names(avail(state, DAIRY))}) там нельзя продавать, пока холодильник не починят. Что делаем?`,
        [
          { id: 'urgent', label: 'Срочный ремонт за 8 000 ₽', hint: 'мастер приедет сегодня, продажи не пострадают', cost: 8000 },
          { id: 'normal', label: 'Обычный ремонт за 2 500 ₽', hint: '3 дня без молочного в этой точке', cost: 2500 },
          { id: 'new', label: 'Новый холодильник за 25 000 ₽', hint: 'больше не ломается, молочное там +5% навсегда', cost: 25000 },
        ],
        'normal',
      )
    }
    case 'inspection': {
      return base(
        state,
        'inspection',
        store,
        `Проверка в ${q(store.name)} через 3 дня`,
        `В день ${d + 3} придёт санитарная проверка. Подготовка стоит денег сейчас. Без неё — как повезёт: примерно в половине случаев находят нарушения, это штраф 20 000 ₽ и день закрытой точки.`,
        [
          { id: 'prepare', label: 'Подготовиться за 6 000 ₽', hint: 'проверка пройдёт спокойно', cost: 6000 },
          { id: 'risk', label: 'Рискнуть', hint: 'шанс 50%: штраф 20 000 ₽ и день без продаж в этой точке' },
        ],
        'risk',
        { target: d + 3 },
      )
    }
    case 'supply': {
      return base(
        state,
        'supply',
        store,
        `Срыв поставки в ${q(store.name)}`,
        `У поставщика сломалась машина: завтрашняя поставка в ${q(store.name)} приедет на день позже. Если запаса мало, полки опустеют.`,
        [
          { id: 'express', label: 'Срочная доставка за 3 000 ₽', hint: 'другая машина, всё приедет вовремя', cost: 3000 },
          { id: 'wait', label: 'Переждать', hint: 'завтрашняя поставка в эту точку приедет послезавтра' },
        ],
        'wait',
      )
    }
    case 'holiday': {
      const goods = avail(state, FESTIVE)
      if (!goods.length) return null
      const cost = 2000 * state.stores.length
      return base(
        state,
        'holiday',
        null,
        `Праздник через 3 дня`,
        `В дни ${d + 3} и ${d + 4} городской праздник: ${names(goods)} будут брать в 2 раза чаще во всех точках. Можно оформить праздничную выкладку — тогда ещё больше.`,
        [
          { id: 'decor', label: `Праздничная выкладка за ${fmt(cost)} ₽`, hint: 'праздничный спрос ещё +30%', cost },
          { id: 'skip', label: 'Без выкладки', hint: 'праздник всё равно будет, главное — запас' },
        ],
        'skip',
        { target: d + 3 },
      )
    }
    case 'contract': {
      const cats = [...new Set(availableProducts(state).map((p) => p.category))]
      const cat = pick(cats, hrand(state.seed, d, 63))
      const fee = 5000 * state.stores.length
      return base(
        state,
        'contract',
        null,
        `Договор на «${cat.toLowerCase()}»`,
        `Поставщик предлагает договор на 30 дней: категория «${cat}» на 10% дешевле для всех точек. Плата за договор ${fmt(fee)} ₽ сразу. Выгодно, если эта категория у вас продаётся хорошо.`,
        [
          { id: 'sign', label: `Подписать за ${fmt(fee)} ₽`, hint: `закупка «${cat.toLowerCase()}» −10% до дня ${d + 30}`, cost: fee },
          { id: 'skip', label: 'Отказаться', hint: 'ничего не изменится' },
        ],
        'skip',
        { productId: cat },
      )
    }
  }
  return null
}

export function resolveIncident(state: GameState, ev: GameEvent, choiceId: string, cost: number): ActionResult {
  const c = state.campaign
  const d = state.day
  switch (ev.kind) {
    case 'rival':
      if (choiceId === 'loyalty') return buyLoyalty(state)
      return { ok: true, message: 'Ждём, что сделает конкурент' }
    case 'heat': {
      // жара случится при любом решении
      addEffect(state, { storeId: '*', products: avail(state, DRINKS), mult: 1.9, from: ev.target!, to: ev.target! + 2, label: 'Жара: напитки ×1,9' })
      addEffect(state, { storeId: '*', products: ['milk'], mult: 0.8, from: ev.target!, to: ev.target! + 2, label: 'Жара: молоко ×0,8' })
      if (choiceId === 'showcase') {
        recordOp(state, { type: 'investment', storeId: ev.storeId, source: 'player', lines: [], amount: -cost, category: 'equipment', note: 'Холодильник-витрина для напитков' })
        c.perks.push({ storeId: ev.storeId, id: 'showcase', day: d })
        grant(state, 'showcase')
        addEffect(state, { storeId: ev.storeId, products: DRINKS, mult: 1.15, from: d + 1, to: FOREVER, label: 'Витрина: напитки +15%' })
        return { ok: true, message: 'Витрина стоит: напитки там будут продаваться лучше всегда' }
      }
      if (choiceId === 'stock') {
        let units = 0
        for (const st of state.stores) {
          const lines = avail(state, DRINKS)
            .map((id) => ({ productId: id, qty: Math.max(0, Math.min(capacity(st) - st.stock[id] - inTransit(state, st.id, id), Math.ceil(forecastOf(state, st.id, id).value * 2))) }))
            .filter((l) => l.qty > 0)
          if (!lines.length) continue
          const r = placeOrder(state, st.id, lines, { source: 'player', arriveDay: d + 1, note: 'Запас напитков на жару' })
          if (r.ok) units += lines.reduce((s, l) => s + l.qty, 0)
        }
        return { ok: true, message: units ? `Заказано ${units} шт. напитков, привезут завтра` : 'Места на складах нет или не хватило денег — заказ не создан' }
      }
      return { ok: true, message: 'Жара придёт через 2 дня' }
    }
    case 'fridge': {
      const st = getStore(state, ev.storeId)
      if (choiceId === 'urgent') {
        expense(state, st.id, 'repair', cost, 'Срочный ремонт холодильника')
        return { ok: true, message: 'Холодильник починили сегодня' }
      }
      if (choiceId === 'new') {
        recordOp(state, { type: 'investment', storeId: st.id, source: 'player', lines: [], amount: -cost, category: 'equipment', note: 'Новый холодильник' })
        c.perks.push({ storeId: st.id, id: 'fridge', day: d })
        grant(state, 'showcase')
        addEffect(state, { storeId: st.id, products: DAIRY, mult: 1.05, from: d + 1, to: FOREVER, label: 'Новый холодильник: молочное +5%' })
        return { ok: true, message: 'Новый холодильник больше не сломается' }
      }
      expense(state, st.id, 'repair', cost, 'Ремонт холодильника')
      addEffect(state, { storeId: st.id, products: DAIRY, mult: 0, from: d + 1, to: d + 3, label: 'Холодильник в ремонте' })
      return { ok: true, message: `3 дня в ${q(st.name)} без молочного` }
    }
    case 'inspection':
      if (choiceId === 'prepare') {
        expense(state, ev.storeId, 'repair', cost, 'Подготовка к проверке')
        return { ok: true, message: 'Подготовились: проверка пройдёт спокойно' }
      }
      c.inspections.push({ storeId: ev.storeId, day: ev.target! })
      return { ok: true, message: `Проверка в день ${ev.target}` }
    case 'supply':
      if (choiceId === 'express') {
        expense(state, ev.storeId, 'delivery', cost, 'Срочная доставка вместо сломанной машины')
        return { ok: true, message: 'Поставка приедет вовремя' }
      }
      c.delays.push({ storeId: ev.storeId, day: d + 1 })
      return { ok: true, message: 'Завтрашняя поставка в эту точку задержится на день' }
    case 'holiday': {
      const goods = avail(state, FESTIVE)
      addEffect(state, { storeId: '*', products: goods, mult: 2, from: ev.target!, to: ev.target! + 1, label: 'Праздник' })
      if (choiceId === 'decor') {
        expense(state, null, 'marketing', cost, 'Праздничная выкладка')
        addEffect(state, { storeId: '*', products: goods, mult: 1.3, from: ev.target!, to: ev.target! + 1, label: 'Праздничная выкладка' })
      }
      return { ok: true, message: `Праздник в дни ${ev.target}–${ev.target! + 1}: запаситесь` }
    }
    case 'contract':
      if (choiceId === 'sign') {
        expense(state, null, 'service', cost, `Договор с поставщиком: «${ev.productId}» −10% на 30 дней`)
        c.discounts.push({ category: ev.productId!, mult: 0.9, to: d + 30 })
        return { ok: true, message: `Закупка «${ev.productId!.toLowerCase()}» на 10% дешевле до дня ${d + 30}` }
      }
      return { ok: true, message: 'Без договора' }
  }
  return { ok: false, error: 'Неизвестное событие' }
}

/** Вечер: проверки без подготовки, конец договоров */
export function incidentsEvening(state: GameState): void {
  const c = state.campaign
  for (const ins of c.inspections.filter((x) => x.day === state.day)) {
    const st = getStore(state, ins.storeId)
    if (hrand(state.seed, state.day, 64 + state.stores.indexOf(st)) < 0.5) {
      expense(state, st.id, 'fine', 20000, 'Штраф по итогам проверки')
      addEffect(state, { storeId: st.id, products: '*', mult: 0, from: state.day + 1, to: state.day + 1, label: 'Точка закрыта после проверки' })
      pushMessage(state, 'bad', `Проверка в ${q(st.name)} нашла нарушения: штраф 20 000 ₽, завтра точка закрыта.`)
    } else pushMessage(state, 'good', `Проверка в ${q(st.name)} прошла без замечаний — повезло.`)
  }
  c.inspections = c.inspections.filter((x) => x.day > state.day)
  c.discounts = c.discounts.filter((x) => x.to >= state.day)
  c.delays = c.delays.filter((x) => x.day > state.day)
}

/** Утро: поставки в точки со срывом приедут на день позже (вызывается до того, как поставки «приехали») */
export function applyDelays(state: GameState): void {
  for (const dl of state.campaign.delays) {
    if (dl.day !== state.day) continue
    for (const d of state.deliveries) if (d.storeId === dl.storeId && d.status === 'in_transit' && d.arriveDay === state.day) d.arriveDay++
  }
}

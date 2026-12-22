/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ACHIEVEMENTS, chapterTasks, goalProgress, resolveEvent } from './campaign'
import { acceptDelivery, addRule, createGame, endDay, openStore, placeOrder, simulateDays, storeSites, unitCost, upgradeToShop } from './engine'
import { reconcile } from './reports'
import type { GameState } from './types'

const ROBOT = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }

function start(seed: number): GameState {
  const g = createGame(seed)
  const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
  acceptDelivery(g, d.deliveryId!, 'player')
  addRule(g, { name: 'Под прогноз', storeId: 's1', ...ROBOT })
  return g
}

const allOk = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, `${row.label}: ждали ${row.expected}, получили ${row.actual}`).toBe(true)
}

/** Прожить дни до первого события нужного вида (или до предела) */
function untilEvent(g: GameState, kind: string, limit = 60) {
  for (let i = 0; i < limit; i++) {
    const ev = g.campaign.events.find((e) => e.kind === kind)
    if (ev) return ev
    endDay(g)
  }
  throw new Error(`не дождались события ${kind}`)
}

describe('кампания: события с выбором', () => {
  it('оптовик: партия на 35% дешевле проходит обычной поставкой, сверка сходится', () => {
    const g = start(2026)
    const ev = untilEvent(g, 'wholesale')
    const before = g.cash
    const r = resolveEvent(g, ev.uid, 'take')
    expect(r.ok).toBe(true)
    const op = g.ops.filter((o) => o.type === 'purchase').at(-1)!
    expect(op.note).toMatch(/Оптовик/)
    expect(op.lines[0].qty).toBe(ev.qty)
    expect(op.lines[0].unitPrice).toBe(Math.round(unitCost(g, ev.productId!) * 0.65))
    expect(before - g.cash).toBe(ev.cost)
    expect(g.campaign.events).toHaveLength(0)
    endDay(g)
    expect(g.campaign.achievements.wholesale).toBeGreaterThan(0)
    allOk(g)
  })

  it('реклама: расход в журнале, поток растёт ровно на 5 дней со следующего', () => {
    const find = () => {
      for (const seed of [2026, 7, 11, 13, 17, 19, 23]) {
        const g = start(seed)
        try {
          const ev = untilEvent(g, 'ad', 40)
          return { seed, day: g.day, uid: ev.uid }
        } catch {
          continue
        }
      }
      throw new Error('нет рекламы ни на одном зерне')
    }
    const { seed, day, uid } = find()
    const run = (buy: boolean) => {
      const g = start(seed)
      while (g.day < day) endDay(g)
      resolveEvent(g, uid, buy ? 'buy' : 'skip')
      const q: number[] = []
      for (let i = 0; i < 7; i++) {
        endDay(g)
        q.push(g.stores[0].queue.length)
      }
      return { g, q }
    }
    const yes = run(true)
    const no = run(false)
    const ads = yes.g.ops.filter((o) => o.category === 'marketing')
    expect(ads).toHaveLength(1)
    // покупателей в рекламные дни больше в сумме (поток ×1,15, случайность одна и та же)
    const sum = (a: number[]) => a.slice(0, 5).reduce((s, x) => s + x, 0)
    expect(sum(yes.q)).toBeGreaterThan(sum(no.q))
    expect(yes.g.campaign.effects.every((e) => e.to >= yes.g.day)).toBe(true)
    allOk(yes.g)
  })

  it('событие без решения к вечеру: срабатывает «отказаться», деньги не тронуты', () => {
    const g = start(2026)
    const ev = untilEvent(g, 'wholesale')
    endDay(g)
    expect(g.campaign.events.find((e) => e.uid === ev.uid)).toBeUndefined()
    expect(g.campaign.decisions.at(-1)).toMatchObject({ choice: 'skip' })
    expect(g.ops.some((o) => o.note?.includes('Оптовик'))).toBe(false)
  })

  it('не хватает денег — событие не решается, ничего не списано', () => {
    const g = start(2026)
    const ev = untilEvent(g, 'wholesale')
    g.cash = 10 // искусственно: только для проверки отказа
    const r = resolveEvent(g, ev.uid, 'take')
    expect(r.ok).toBe(false)
    expect(g.campaign.events).toHaveLength(1)
  })
})

describe('кампания: перемотка останавливается на решениях', () => {
  it('со stops перемотка встаёт на событии, без stops идёт до конца', () => {
    const a = start(2026)
    const r = simulateDays(a, 30, { stops: true })
    expect(r.ok && r.message).toMatch(/остановлена/)
    expect(a.day).toBeLessThan(31)
    expect(a.campaign.events.length + (a.campaign.stop ? 1 : 0)).toBeGreaterThan(0)
    const b = start(2026)
    simulateDays(b, 30)
    expect(b.day).toBe(31)
  })
})

describe('кампания: главы, цели, достижения', () => {
  it('путь робота проходит главы 1–3 и копит звёзды', () => {
    const g = start(2026)
    let opened = 0
    for (let i = 0; i < 80 && g.campaign.chapter <= 3; i++) {
      endDay(g)
      // вторую и третью точку — во дворе, как в рилсе; четвёртую — в другом районе (условие главы 3)
      if (g.stage === 'stall') upgradeToShop(g)
      else if (openStore(g, opened === 2 ? storeSites(g)[1] : 'yard').ok && ++opened === 1) addRule(g, { name: 'Сеть', storeId: '*', ...ROBOT })
    }
    expect(g.campaign.chapter).toBe(4)
    expect(g.campaign.justFinished).toEqual([1, 2, 3])
    expect(g.campaign.stars).toBeGreaterThanOrEqual(30)
    expect(Object.keys(g.campaign.achievements)).toEqual(expect.arrayContaining(['first_sale', 'robot', 'shop', 'chain', 'four']))
    expect(chapterTasks(g, 3).every((t) => t.ok)).toBe(true)
    allOk(g)
  })

  it('цель дня считается по продажам сегодняшнего дня', () => {
    const g = start(2026)
    endDay(g)
    for (let i = 0; i < 20 && g.campaign.daily?.kind !== 'sell'; i++) endDay(g)
    const goal = g.campaign.daily!
    expect(goal.kind).toBe('sell')
    expect(goalProgress(g, goal).current).toBe(0)
    endDay(g)
    const log = g.campaign.goalLog.find((l) => l.title === goal.title)!
    expect(log).toBeDefined()
    expect(goal.done).toBe(log.done)
  })

  it('у каждого достижения уникальный id', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length)
  })

  it('одинаковые решения на одном зерне дают одинаковую игру', () => {
    const play = () => {
      const g = start(99)
      for (let i = 0; i < 40; i++) {
        for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.choices[0].id)
        endDay(g)
        if (g.stage === 'stall') upgradeToShop(g)
      }
      return JSON.stringify(g)
    }
    expect(play()).toBe(play())
  })
})

describe('движок без часов и Math.random', () => {
  it('в src/engine нет Math.random и Date', () => {
    const dir = new URL('.', import.meta.url).pathname
    for (const f of readdirSync(dir).filter((x: string) => x.endsWith('.ts') && !x.endsWith('.test.ts'))) {
      const code = readFileSync(dir + f, 'utf8').replace(/\/\/.*$/gm, '')
      expect(code, f).not.toMatch(/Math\.random|\bDate\b|performance\.now/)
    }
  })
})

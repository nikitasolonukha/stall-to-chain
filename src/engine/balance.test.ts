import { expect, it } from 'vitest'
import { addRule, createGame, endDay, openStore, placeOrder, acceptDelivery, upgradeToShop } from './engine'
import { reconcile } from './reports'

// Проверка баланса: игрок с одним разумным правилом доходит до магазина и до сети
// за разумное число дней, а не за 5 и не за 500.
it('баланс развития с автозаказом под прогноз', () => {
  const g = createGame(2026)
  const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
  acceptDelivery(g, d.deliveryId!, 'player')
  addRule(g, { name: 'Под прогноз', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 1.5 }, action: { kind: 'cover', days: 2.5 } })
  let shopDay = 0
  let chainDay = 0
  for (let i = 0; i < 150 && !chainDay; i++) {
    endDay(g)
    if (!shopDay && upgradeToShop(g).ok) shopDay = g.day
    if (shopDay && !chainDay && openStore(g).ok) {
      chainDay = g.day
      addRule(g, { name: 'Сеть', enabled: true, storeId: '*', productId: '*', trigger: { kind: 'cover_below', days: 1.5 }, action: { kind: 'cover', days: 2.5 } })
    }
  }
  console.log(`магазин: день ${shopDay}, сеть: день ${chainDay}, касса ${g.cash}, операций ${g.ops.length}`)
  expect(shopDay).toBeGreaterThanOrEqual(8)
  expect(shopDay).toBeLessThanOrEqual(30)
  expect(chainDay).toBeGreaterThan(shopDay)
  expect(chainDay - shopDay).toBeLessThanOrEqual(40)
  expect(reconcile(g).every((r) => r.ok)).toBe(true)
})

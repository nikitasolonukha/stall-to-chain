import { expect, test, type Page } from '@playwright/test'

// Сценарий из задания «Как проверить», пройденный в настоящем браузере.
// Заодно снимает скриншоты в docs/screenshots.

const game = (page: Page) => page.evaluate(() => window.__game!())
// Уведомления на скриншотах закрывают интерфейс — прячем их только на время съёмки
const hideToasts = (page: Page) => page.addStyleTag({ content: '.toasts{display:none!important}' })
const shot = async (page: Page, name: string, fullPage = false) => {
  await hideToasts(page)
  await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage })
}
const openWin = (page: Page, label: string) => page.locator('.dock-btn', { hasText: label }).click()
const closeWin = (page: Page) => page.getByRole('button', { name: 'Закрыть окно' }).click()
const rewind = async (page: Page, days: number) => {
  await openWin(page, 'Перемотка')
  await page.locator('.sim-card', { has: page.locator(`b:text-is("${days}")`) }).click()
  await closeWin(page)
}
const okLevelUp = (page: Page) => page.getByRole('button', { name: 'Отлично!' }).click()

test('основной сценарий: поставка, продажа, правило, поток операций, сверка, адаптация, развитие, сохранение', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('.level-name')).toHaveText('Ларёк')
  await expect(page.locator('.coach')).toContainText('Полки пустые')
  await shot(page, '01-start')

  // 1. Поставка: склад → заказ → приёмка
  await openWin(page, 'Склад')
  await page.getByLabel('Заказать Вода 0,5 л', { exact: true }).fill('40')
  await page.getByLabel('Заказать Батон', { exact: true }).fill('30')
  await page.getByRole('button', { name: 'Заказать у поставщика' }).click()
  await expect(page.getByText('приехала, ждёт приёмки')).toBeVisible()
  await shot(page, '02-stock-window')
  await closeWin(page)
  await expect(page.locator('.truck')).toBeVisible()
  await expect(page.locator('.coach')).toContainText('Приехал поставщик')
  await shot(page, '03-truck')
  await page.locator('.truck').click({ force: true })
  let g = await game(page)
  expect(g.stores[0].stock.water).toBe(40)
  expect(g.cash).toBe(5000 - 40 * 22 - 30 * 24 - 150)

  // 2. Продажа: запускаем время, ждём покупателя и обслуживаем его сами
  await page.getByRole('button', { name: 'Играть' }).click()
  await page.getByRole('button', { name: 'Скорость ×2' }).click()
  const customer = page.locator('.customer').first()
  await customer.waitFor({ timeout: 30_000 })
  await customer.click({ force: true })
  await expect.poll(async () => (await game(page)).ops.some((o) => o.source === 'player' && (o.type === 'sale' || o.type === 'missed'))).toBe(true)
  await page.waitForTimeout(2500)
  await shot(page, '04-day-running')
  await page.getByRole('button', { name: 'Пауза' }).click()

  // 3. Итоги дня
  await page.getByRole('button', { name: 'Закрыть день' }).click()
  await expect(page.getByRole('dialog', { name: /Итоги дня 1/ })).toBeVisible()
  await shot(page, '05-day-summary')
  await page.getByRole('button', { name: 'Следующий день ▶' }).click()
  await page.getByRole('button', { name: 'Пауза' }).click()

  // 4. Правило автоматизации
  await openWin(page, 'Автоматика')
  await page.getByRole('button', { name: 'Добавить правило' }).click()
  await expect(page.getByText('Пополнение под прогноз').first()).toBeVisible()
  await closeWin(page)

  // 5. Большой поток операций
  await rewind(page, 30)
  g = await game(page)
  expect(g.day).toBe(32)
  expect(g.ops.length).toBeGreaterThan(1000)
  expect(g.autoLog.some((e) => e.result === 'ordered')).toBe(true)
  await openWin(page, 'Автоматика')
  await shot(page, '06-automation')
  await closeWin(page)

  // 6. Сверка итогов
  await openWin(page, 'Отчёт')
  await expect(page.getByText('расхождение')).toHaveCount(0)
  await expect(page.getByText('сходится')).toHaveCount(6)
  await shot(page, '07-report')
  await closeWin(page)

  // 7. Журнал операций с фильтром
  await openWin(page, 'Журнал')
  await page.getByLabel('Тип операции').selectOption('purchase')
  await page.getByLabel('Кто провёл').selectOption('auto')
  await expect(page.locator('.sumbar')).toContainText('Найдено')
  await shot(page, '08-operations')
  await closeWin(page)

  // 8. Адаптация: прогноз изменился по данным
  await openWin(page, 'Прогноз')
  g = await game(page)
  const water = g.adaptation.forecast.s1.water
  expect(water.samples).toBe(31)
  expect(water.value).not.toBe(water.initial)
  await shot(page, '09-adaptation')
  await closeWin(page)

  // 9. Сохранение после перезагрузки
  await page.reload()
  await expect(page.locator('.clock-day')).toContainText('День 32')
  g = await game(page)
  expect(g.rules).toHaveLength(1)

  // 10. Развитие: магазин, затем сеть
  await openWin(page, 'Развитие')
  await page.getByRole('button', { name: /Перестроить/ }).click()
  await expect(page.getByRole('dialog', { name: 'Новый уровень' })).toBeVisible()
  await shot(page, '10-level-up')
  await okLevelUp(page)
  await rewind(page, 7)
  await openWin(page, 'Развитие')
  await page.getByRole('button', { name: /Открыть точку/ }).click()
  await okLevelUp(page)
  g = await game(page)
  expect(g.stage).toBe('chain')
  await openWin(page, 'Автоматика')
  await page.locator('.rule-form label', { hasText: 'Где' }).locator('select').selectOption('*')
  await page.getByRole('button', { name: 'Добавить правило' }).click()
  await closeWin(page)
  await rewind(page, 7)
  await page.locator('.store-chips button').first().click()
  await page.getByRole('button', { name: 'Играть' }).click()
  await page.getByRole('button', { name: 'Скорость ×4' }).click()
  await page.waitForTimeout(4500)
  await shot(page, '11-chain-shop')
  await page.getByRole('button', { name: 'Пауза' }).click()
  await openWin(page, 'Отчёт')
  await expect(page.getByText('расхождение')).toHaveCount(0)
  await shot(page, '12-chain-report')
  await closeWin(page)

  // 11. Сброс адаптации
  await openWin(page, 'Прогноз')
  await page.getByRole('button', { name: 'Сбросить адаптацию' }).click()
  await page.getByRole('button', { name: 'Да, сбросить' }).click()
  g = await game(page)
  expect(g.adaptation.forecast.s1.water.value).toBe(g.adaptation.forecast.s1.water.initial)
  expect(g.adaptation.resets).toBe(1)
})

test('узкий экран', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await openWin(page, 'Склад')
  await page.getByLabel('Заказать Вода 0,5 л', { exact: true }).fill('30')
  await page.getByRole('button', { name: 'Заказать у поставщика' }).click()
  await page.getByRole('button', { name: 'Принять и оплатить' }).click()
  await shot(page, '14-mobile-stock')
  await closeWin(page)
  await page.getByRole('button', { name: 'Играть' }).click()
  await page.getByRole('button', { name: 'Скорость ×4' }).click()
  await page.locator('.customer').first().waitFor({ timeout: 30_000 })
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(390)
  await page.waitForTimeout(1500)
  await shot(page, '13-mobile')
})

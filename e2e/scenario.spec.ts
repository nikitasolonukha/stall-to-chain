import { expect, test, type Page } from '@playwright/test'

// Сценарий из задания «Как проверить», пройденный в настоящем браузере.
// Заодно снимает скриншоты в docs/screenshots.

// Уведомления на скриншотах закрывают интерфейс — прячем их только на время съёмки
const hideToasts = (page: Page) => page.addStyleTag({ content: '.toasts{display:none!important}' })
const shot = async (page: Page, name: string, fullPage = false) => {
  await hideToasts(page)
  await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage })
}
const game = (page: Page) => page.evaluate(() => window.__game!())

test('основной сценарий: поставка, продажа, правило, поток операций, сверка, адаптация, сохранение', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByText('Ларёк у остановки').first()).toBeVisible()
  await shot(page, '01-start')

  // 1. Поставка: заказать воду и батоны, принять
  await page.getByLabel('Заказать Вода 0,5 л').fill('40')
  await page.getByLabel('Заказать Батон').fill('30')
  await page.getByRole('button', { name: 'Заказать у поставщика' }).click()
  await expect(page.getByText('приехала, ждёт приёмки')).toBeVisible()
  await shot(page, '02-delivery-arrived')
  await page.getByRole('button', { name: 'Принять и оплатить' }).click()
  let g = await game(page)
  expect(g.stores[0].stock.water).toBe(40)
  expect(g.cash).toBe(5000 - 40 * 22 - 30 * 24 - 150)
  await expect(page.locator('.feed').getByText(/Поставка №\d+ принята/)).toBeVisible()

  // 2. Продажа: обслуживаем покупателей, пока не будет продажи
  for (let i = 0; i < 15; i++) {
    await page.getByRole('button', { name: /Обслужить покупателя/ }).click()
    g = await game(page)
    if (g.ops.some((o) => o.type === 'sale')) break
  }
  const sale = g.ops.find((o) => o.type === 'sale')!
  expect(sale.amount).toBeGreaterThan(0)
  await expect(page.locator('.feed').getByText(/^Продажа/).first()).toBeVisible()
  await shot(page, '03-sale')

  // 3. Правило автоматизации
  await page.getByRole('tab', { name: 'Автоматизация' }).click()
  await page.getByRole('button', { name: 'Добавить правило' }).click()
  await expect(page.getByText('Пополнение под прогноз').first()).toBeVisible()

  // 4. Большой поток операций
  await page.getByRole('button', { name: /Симулировать/ }).click()
  g = await game(page)
  expect(g.day).toBe(31)
  expect(g.ops.length).toBeGreaterThan(1000)
  expect(g.autoLog.some((e) => e.result === 'ordered')).toBe(true)
  await shot(page, '04-automation', true)

  // 5. Сверка итогов
  await page.getByRole('tab', { name: 'Отчёт и сверка' }).click()
  await expect(page.getByText('расхождение')).toHaveCount(0)
  await expect(page.getByText('сходится')).toHaveCount(6)
  await hideToasts(page)
  await page.locator('.tabs-panel').screenshot({ path: 'docs/screenshots/05-report.png' })

  // 6. Таблица операций с фильтром
  await page.getByRole('tab', { name: 'Операции' }).click()
  await page.getByLabel('Тип операции').selectOption('purchase')
  await page.getByLabel('Кто провёл').selectOption('auto')
  await expect(page.locator('.sumbar')).toContainText('Найдено')
  await hideToasts(page)
  await page.locator('.tabs-panel').screenshot({ path: 'docs/screenshots/06-operations.png' })

  // 7. Адаптация: прогноз изменился по данным, сброс возвращает справочный
  await page.getByRole('tab', { name: 'Адаптация' }).click()
  g = await game(page)
  const water = g.adaptation.forecast.s1.water
  expect(water.samples).toBe(30)
  expect(water.value).not.toBe(water.initial)
  await hideToasts(page)
  await page.locator('.tabs-panel').screenshot({ path: 'docs/screenshots/07-adaptation.png' })

  // 8. Сохранение после перезагрузки
  await page.reload()
  await expect(page.getByText(/День 31/)).toBeVisible()
  g = await game(page)
  expect(g.rules).toHaveLength(1)

  // 9. Развитие до магазина и сети
  await page.getByRole('button', { name: /Симулировать/ }).click()
  await page.getByRole('tab', { name: 'Развитие' }).click()
  await page.getByRole('button', { name: /Перестроить/ }).click()
  await expect(page.getByText(/Магазин у остановки/).first()).toBeVisible()
  await page.getByLabel('Сколько дней симулировать').selectOption('7')
  await page.getByRole('button', { name: /Симулировать/ }).click()
  await page.getByRole('button', { name: /Открыть точку/ }).click()
  g = await game(page)
  expect(g.stage).toBe('chain')
  await page.getByRole('tab', { name: 'Автоматизация' }).click()
  await page.locator('.rule-form label', { hasText: 'Где' }).locator('select').selectOption('*')
  await page.getByRole('button', { name: 'Добавить правило' }).click()
  await page.getByRole('button', { name: /Симулировать/ }).click()
  await page.getByRole('tab', { name: 'Развитие' }).click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await shot(page, '08-chain')
  await page.getByRole('tab', { name: 'Отчёт и сверка' }).click()
  await expect(page.getByText('расхождение')).toHaveCount(0)
  await hideToasts(page)
  await page.locator('.tabs-panel').screenshot({ path: 'docs/screenshots/09-chain-report.png' })

  // 10. Сброс адаптации
  await page.getByRole('tab', { name: 'Адаптация' }).click()
  await page.getByRole('button', { name: 'Сбросить адаптацию' }).click()
  await page.getByRole('button', { name: 'Да, сбросить' }).click()
  g = await game(page)
  expect(g.adaptation.forecast.s1.water.value).toBe(g.adaptation.forecast.s1.water.initial)
  expect(g.adaptation.resets).toBe(1)
})

test('узкий экран', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await page.getByLabel('Заказать Вода 0,5 л').fill('30')
  await page.getByRole('button', { name: 'Заказать у поставщика' }).click()
  await page.getByRole('button', { name: 'Принять и оплатить' }).click()
  await page.getByRole('button', { name: /Обслужить покупателя/ }).click()
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(390)
  await page.evaluate(() => window.scrollTo(0, 0))
  await shot(page, '10-mobile')
})

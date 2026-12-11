import { expect, test, type Page } from '@playwright/test'

// В основных сценариях обучение уже пройдено; само обучение проверяет отдельный тест
const skipTutorial = (page: Page) => page.addInitScript(() => localStorage.setItem('stall-to-chain:tutorial', 'done'))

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
const radio = (page: Page, group: string, name: string) => page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click()
const closeWin = (page: Page) => page.getByRole('button', { name: 'Закрыть окно' }).click()
const rewind = async (page: Page, days: number) => {
  await openWin(page, 'Перемотка')
  await page.locator('.sim-card', { has: page.locator(`b:text-is("${days}")`) }).click()
  await closeWin(page)
}
const okLevelUp = (page: Page) => page.getByRole('button', { name: 'Отлично!' }).click()

test('основной сценарий: поставка, продажа, правило, поток операций, сверка, адаптация, развитие, сохранение', async ({ page }) => {
  await skipTutorial(page)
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
  await openWin(page, 'Роботы')
  await page.getByRole('button', { name: 'Добавить правило' }).click()
  await expect(page.getByText('Пополнение под прогноз').first()).toBeVisible()
  await closeWin(page)

  // 5. Большой поток операций
  await rewind(page, 30)
  g = await game(page)
  expect(g.day).toBe(32)
  expect(g.ops.length).toBeGreaterThan(1000)
  expect(g.autoLog.some((e) => e.result === 'ordered')).toBe(true)
  await openWin(page, 'Роботы')
  await shot(page, '06-automation')
  await closeWin(page)

  // 6. Сверка итогов
  await openWin(page, 'Отчёт')
  await expect(page.getByText('расхождение')).toHaveCount(0)
  await expect(page.getByText('сходится', { exact: true })).toHaveCount(7)
  await shot(page, '07-report')
  await closeWin(page)

  // 7. Журнал операций с фильтром
  await openWin(page, 'Журнал')
  await radio(page, 'Тип операции', 'Поставка')
  await radio(page, 'Кто провёл', 'автоматика')
  await expect(page.locator('.receipt').first()).toContainText('автоматика')
  await expect(page.locator('.tile').first()).toContainText('Найдено записей')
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
  // открыть точку можно, когда на неё и на запас хватает денег: при необходимости докручиваем дни
  for (let i = 0; i < 5 && !(await page.getByRole('button', { name: /Открыть точку/ }).isVisible()); i++) {
    await closeWin(page)
    await rewind(page, 7)
    await openWin(page, 'Развитие')
  }
  await page.getByRole('button', { name: /Открыть точку/ }).click()
  await okLevelUp(page)
  g = await game(page)
  expect(g.stage).toBe('chain')
  await openWin(page, 'Роботы')
  await radio(page, 'Где', 'Вся сеть')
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

test('обучение для новичка', async ({ page }) => {
  await page.goto('./')
  const bubble = page.locator('.tut-bubble')
  await expect(bubble).toContainText('Это ваш ларёк')
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Дальше ▶' }).click()
  await expect(bubble).toContainText('Откройте склад')
  await shot(page, '00-tutorial')
  await page.locator('[data-win="stock"]').click()
  await expect(bubble).toContainText('Карточка товара')
  await page.getByRole('button', { name: 'Дальше ▶' }).click()
  await page.locator('[data-tut="fill"]').click()
  await expect(bubble).toContainText('Заказать')
  await page.locator('[data-tut="order"]').click()
  await expect(bubble).toContainText('Закройте окно')
  await closeWin(page)
  await expect(bubble).toContainText('Приехал поставщик')
  await page.waitForTimeout(1200) // грузовик въезжает на экран
  const b = (await page.locator('.truck').boundingBox())!
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await expect(bubble).toContainText('Открываемся')
  await page.locator('[data-tut="play"]').click()
  await expect(bubble).toContainText('Первый покупатель')
  // покупатель подошёл, и время замерло: он ждёт, пока игрок на него нажмёт
  await expect(page.locator('.customer').first()).toBeVisible()
  await expect(bubble).toContainText('Время остановилось')
  const clock = await page.locator('.clock-time').textContent()
  await page.waitForTimeout(3000)
  await expect(page.locator('.clock-time')).toHaveText(clock!)
  await expect(page.locator('.customer').first()).toBeVisible()
  const c = (await page.locator('.customer').first().boundingBox())!
  await page.mouse.click(c.x + c.width / 2, c.y + c.height * 0.6)
  await expect(bubble).toContainText('Лента событий')
  await page.getByRole('button', { name: 'Пропустить обучение' }).click()
  await expect(bubble).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('stall-to-chain:tutorial'))).toBe('done')
  expect(await page.evaluate(() => localStorage.getItem('stall-to-chain:music'))).toBe('on')
  await page.getByRole('button', { name: 'Музыка' }).click()
  expect(await page.evaluate(() => localStorage.getItem('stall-to-chain:music'))).toBe('off')
  await page.reload()
  await expect(page.locator('.level-name')).toHaveText('Ларёк')
  await expect(bubble).toHaveCount(0)
})

test('узкий экран', async ({ page }) => {
  await skipTutorial(page)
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

test('деньги: касса ушла в минус, перемотка остановилась, владелец вложил свои, кредит', async ({ page }) => {
  await skipTutorial(page)
  await page.goto('./')
  // забираем всё себе — склад пуст, денег на аренду нет
  await page.locator('[data-tut="owner"]').click()
  await page.getByLabel('Сумма').fill('5000')
  await expect(page.locator('.money-pop')).toContainText('опасно')
  await page.getByRole('button', { name: 'Забрать', exact: true }).click()
  await openWin(page, 'Перемотка')
  await page.locator('.sim-card', { has: page.locator('b:text-is("30")') }).click()
  await expect(page.locator('.card')).toContainText('Перемотка остановилась')
  await expect(page.locator('.card .sum-line.bad').first()).toContainText('минус')
  await closeWin(page)
  let g = await game(page)
  expect(g.day).toBe(2)
  expect(g.cash).toBeLessThan(0)
  await expect(page.locator('.coach.bad')).toContainText('Касса в минусе')
  // копилка сама открывает вкладку «Вложить»
  await page.locator('[data-tut="owner"]').click()
  await expect(page.getByRole('tab', { name: 'Вложить' })).toHaveAttribute('aria-selected', 'true')
  await page.getByLabel('Сумма').fill('3000')
  await page.getByRole('button', { name: 'Вложить', exact: true }).click()
  g = await game(page)
  expect(g.cash).toBeGreaterThan(0)
  expect(g.ownerWallet).toBe(2000)
  // кредит
  await page.locator('[data-tut="owner"]').click()
  await page.getByRole('tab', { name: 'Кредит' }).click()
  await page.getByLabel('Сумма').fill('5000')
  await page.getByRole('button', { name: 'Взять', exact: true }).click()
  g = await game(page)
  expect(g.loan).toBe(5000)
  await expect(page.locator('[data-tut="owner"]')).toContainText('долг 5 000')
  await page.locator('[data-tut="owner"]').click()
  await shot(page, '15-money')
  await page.locator('[data-tut="owner"]').click()
  await openWin(page, 'Отчёт')
  await expect(page.getByText('расхождение')).toHaveCount(0)
  await expect(page.getByText('сходится', { exact: true })).toHaveCount(7)
  await expect(page.locator('.tile', { hasText: 'Вложил из кармана' })).toBeVisible()
  await closeWin(page)
})

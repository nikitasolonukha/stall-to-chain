import { expect, test, type Page } from '@playwright/test'

// В основных сценариях обучение уже пройдено; само обучение проверяет отдельный тест
// Решение дня, которое игра показывает сама, закрываются по ходу сценария вариантом
// по умолчанию — «отказаться»: экономика сценария от них не меняется
const autoDismiss = async (page: Page) => {
  await page.addLocatorHandler(page.locator('.story-win'), async () => {
    await page.locator('.story-win').getByRole('button', { name: /Пропустить|Дальше/ }).first().click()
  })
  await page.addLocatorHandler(page.locator('.event-win'), async () => {
    await page.waitForTimeout(450)
    await page.locator('.event-win .event-choice').last().click()
  })
}
const skipTutorial = async (page: Page) => {
  await page.addInitScript(() => localStorage.setItem('stall-to-chain:tutorial', 'done'))
  await autoDismiss(page)
}

// Сценарий из задания «Как проверить», пройденный в настоящем браузере.
// Заодно снимает скриншоты в docs/screenshots.

const game = (page: Page) => page.evaluate(() => window.__game!())
// Уведомления на скриншотах закрывают интерфейс — прячем их только на время съёмки
const hideToasts = (page: Page) => page.addStyleTag({ content: '.toasts{display:none!important}' })
const shot = async (page: Page, name: string, fullPage = false) => {
  await hideToasts(page)
  await page.screenshot({ path: `docs/screenshots/${name}.png`, fullPage })
}
const radio = (page: Page, group: string, name: string) => page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click()
const closeWin = (page: Page) => page.getByRole('button', { name: 'Закрыть окно' }).click()
// Окна, которые игра показывает сама: возвращение, событие с выбором, глава пройдена.
// Событие решаем вариантом по умолчанию (отказ) — так экономика сценария не меняется.
const dismissModals = async (page: Page) => {
  for (let i = 0; i < 10; i++) {
    if (await page.locator('.welcome-win').isVisible()) await page.locator('.welcome-win .gbtn.green').click()
    else if (await page.locator('.event-win').isVisible()) {
      // окно мог уже закрыть общий обработчик — тогда кликать нечего
      await page.waitForTimeout(450)
      await page.locator('.event-win .event-choice').last().click({ timeout: 2000 }).catch(() => {})
    }
    else if (await page.locator('.chapter-win').isVisible()) await page.locator('.chapter-win .gbtn.green').click()
    else return
  }
}
const openWin = async (page: Page, label: string) => {
  await dismissModals(page)
  await page.locator('.dock-btn', { hasText: label }).click()
}
// Перемотка останавливается на событиях и росте: докручиваем до нужного дня, решая события по пути
const rewind = async (page: Page, days: number) => {
  const target = (await game(page)).day + days
  for (let guard = 0; guard < 60; guard++) {
    const left = target - (await game(page)).day
    if (left <= 0) break
    const card = [120, 90, 30, 7, 1].find((d) => d <= left)!
    await openWin(page, 'Перемотка')
    await page.locator('.sim-card', { has: page.locator(`b:text-is("${card}")`) }).click()
    await closeWin(page)
    await dismissModals(page)
  }
  expect((await game(page)).day).toBe(target)
}
// Грузовик въезжает с анимацией (1 с). На телефоне окно закрывает сцену, и после его закрытия въезд
// начинается заново: первые ~0,4 с грузовик целиком за левым краем. Ждём конкретного состояния — въезд закончен.
const truckParked = async (page: Page) => {
  await expect(page.locator('.truck')).toBeVisible()
  await page.waitForFunction(() => {
    const el = document.querySelector('.truck')
    return !!el && el.getAnimations().every((a) => a.playState !== 'running')
  })
}
const okLevelUp = async (page: Page) => {
  await page.getByRole('button', { name: 'Отлично!' }).click()
  await dismissModals(page)
}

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
  await truckParked(page)
  await page.locator('.truck').click()
  let g = await game(page)
  expect(g.stores[0].stock.water).toBe(40)
  expect(g.cash).toBe(5000 - 40 * 22 - 30 * 24 - 150)

  // 2. Продажа: запускаем время, ждём покупателя и обслуживаем его сами
  await page.getByRole('button', { name: 'Играть' }).click()
  await page.getByRole('button', { name: 'Скорость ×2' }).click()
  // Нужна настоящая оплаченная продажа: «ушёл без покупки» не считается. Ставим паузу и проверяем точную дельту.
  let paid = false
  for (let tries = 0; tries < 12 && !paid; tries++) {
    const customer = page.locator('.customer').first()
    await customer.waitFor({ timeout: 30_000 })
    // покупатель выходит из-за края улицы: ждём, пока он дойдёт (анимация подхода закончилась), и только потом ставим паузу
    await page.waitForFunction(() => {
      const el = document.querySelector('.customer')
      return !!el && el.getAnimations({ subtree: true }).every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity)
    })
    if (await page.getByRole('button', { name: 'Пауза' }).isVisible()) await page.getByRole('button', { name: 'Пауза' }).click()
    const before = await game(page)
    // если продавец успел обслужить его раньше, берём следующего круга
    if (!(await customer.count())) {
      await page.getByRole('button', { name: 'Играть' }).click()
      continue
    }
    await customer.click()
    await expect.poll(async () => (await game(page)).opsMade).toBe(before.opsMade + 1)
    const after = await game(page)
    const op = after.ops[after.ops.length - 1]
    expect(op.source).toBe('player')
    if (op.type === 'sale') {
      paid = true
      expect(op.amount).toBeGreaterThan(0)
      expect(after.cash - before.cash).toBe(op.amount)
      expect(op.cashAfter).toBe(after.cash)
      expect(op.amount).toBe(op.lines.reduce((t, l) => t - l.qty * l.unitPrice, 0))
      for (const l of op.lines) {
        expect(after.stores[0].stock[l.productId] - before.stores[0].stock[l.productId]).toBe(l.qty)
        expect(l.stockAfter).toBe(after.stores[0].stock[l.productId])
      }
    } else {
      // ушёл без покупки: ни денег, ни товара
      expect(after.cash).toBe(before.cash)
      await page.getByRole('button', { name: 'Играть' }).click()
    }
  }
  expect(paid).toBe(true)
  await page.getByRole('button', { name: 'Играть' }).click()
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
  await expect(page.getByText('сходится', { exact: true })).toHaveCount(8)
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
  // вернувшемуся игроку игра показывает, что было и что важно сейчас
  await expect(page.locator('.welcome-win')).toContainText('С возвращением')
  await expect(page.locator('.welcome-win')).toContainText('Ближайшая цель главы')
  await dismissModals(page)
  g = await game(page)
  expect(g.rules).toHaveLength(1)

  // 10. Развитие: магазин, затем сеть
  await openWin(page, 'Развитие')
  await page.getByRole('button', { name: /Перестроить/ }).click()
  await expect(page.getByRole('dialog', { name: 'Новый уровень' })).toBeVisible()
  // окно появляется с анимацией: снимаем, когда она закончилась
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || (a.effect?.getTiming().iterations ?? 1) === Infinity))
  await shot(page, '10-level-up')
  await okLevelUp(page)
  await rewind(page, 7)
  await openWin(page, 'Развитие')
  // открыть точку можно, когда на неё и на запас хватает денег: при необходимости докручиваем дни
  const openBtn = page.locator('.quest button', { hasText: /^Открыть .* за/ })
  for (let i = 0; i < 5 && !(await openBtn.isEnabled()); i++) {
    await closeWin(page)
    await rewind(page, 7)
    await openWin(page, 'Развитие')
  }
  await openBtn.click()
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

test('обучение для новичка: 4 шага до первой продажи, потом первое решение', async ({ page }) => {
  await page.goto('./')
  const t0 = Date.now()
  const bubble = page.locator('.tut-bubble')
  await expect(bubble).toContainText('Это ваш ларёк')
  await expect(bubble).toContainText('1 из 4')
  await shot(page, '00-tutorial')
  // товар заказывается одной кнопкой прямо в подсказке
  await bubble.getByRole('button', { name: 'Заказать товар' }).click()
  await expect(bubble).toContainText('Приехал поставщик')
  await truckParked(page)
  const b = (await page.locator('.truck').boundingBox())!
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7)
  await expect(bubble).toContainText('Открываемся')
  await page.locator('[data-tut="play"]').click()
  await expect(bubble).toContainText('Первый покупатель')
  // покупатель подошёл, и время замерло: он ждёт, пока игрок на него нажмёт
  await expect(page.locator('.customer').first()).toBeVisible()
  const clock = await page.locator('.clock-time').textContent()
  await page.waitForTimeout(1500)
  await expect(page.locator('.clock-time')).toHaveText(clock!)
  const c = (await page.locator('.customer').first().boundingBox())!
  await page.mouse.click(c.x + c.width / 2, c.y + c.height * 0.6)
  await expect(bubble).toHaveCount(0)
  // первая продажа: деньги в журнале, на улице появились цветы
  const g = await game(page)
  expect(g.ops.some((o) => o.type === 'sale' && o.source === 'player')).toBe(true)
  expect(g.campaign.achievements.first_sale).toBe(1)
  // без ожидания анимаций нажатий игрока: первая продажа укладывается в 15 секунд
  expect(Date.now() - t0).toBeLessThan(15000)
  // сразу после обучения — первое решение: что выставить у входа
  await expect(page.locator('.event-win')).toContainText('Что выставить у входа')
  await page.waitForTimeout(500)
  await page.locator('.event-win .event-choice').first().click()
  await expect(page.locator('.event-win')).toHaveCount(0)
  expect((await game(page)).campaign.feature).not.toBeNull()
  await expect(bubble).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('stall-to-chain:tutorial'))).toBe('done')
  expect(await page.evaluate(() => localStorage.getItem('stall-to-chain:music'))).toBe('on')
  await page.getByRole('button', { name: 'Звук' }).click()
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
  await expect(page.getByText('сходится', { exact: true })).toHaveCount(8)
  await expect(page.locator('.tile', { hasText: 'Вложил из кармана' })).toBeVisible()
  await closeWin(page)
})

test('архив чеков: после 35+ дней и перезагрузки чек первого дня находится, касса и остатки сходятся', async ({ page }) => {
  await skipTutorial(page)
  await page.goto('./')
  // день 1: поставка и оплаченная продажа игрока
  await openWin(page, 'Склад')
  await page.getByLabel('Заказать Вода 0,5 л', { exact: true }).fill('40')
  await page.getByLabel('Заказать Батон', { exact: true }).fill('30')
  await page.getByRole('button', { name: 'Заказать у поставщика' }).click()
  await closeWin(page)
  await truckParked(page)
  await page.locator('.truck').click()
  const firstDay = (await game(page)).ops.filter((o) => o.day === 1)
  const receipt = firstDay.find((o) => o.type === 'purchase')!
  expect(receipt).toBeDefined()
  // робот, чтобы точка жила до 40-го дня
  await openWin(page, 'Роботы')
  await page.locator('[data-tut="add-rule"]').click()
  await closeWin(page)
  await rewind(page, 30)
  await rewind(page, 7)
  let g = await game(page)
  expect(g.day).toBeGreaterThanOrEqual(36)
  expect(g.ops.some((o) => o.day === 1)).toBe(false)

  await page.waitForTimeout(500)
  await page.reload()
  await expect(page.locator('.world')).toBeVisible()
  await expect(page.locator('.welcome-win')).toBeVisible()
  await dismissModals(page)
  g = await game(page)
  expect(g.day).toBeGreaterThanOrEqual(36)

  // журнал: период «день 1» подгружает чеки из архива
  await openWin(page, 'Журнал')
  await page.getByRole('button', { name: 'Ещё фильтры' }).click()
  await page.getByLabel('С дня').fill('1')
  await page.getByLabel('По день').fill('1')
  await expect(page.locator('.arch-note')).toContainText('Из архива загружены дни 1–1')
  await page.getByLabel('Поиск по операциям').fill(`#${receipt.id}`)
  const row = page.locator('.receipts article').first()
  await expect(row).toBeVisible()
  await row.click()
  await expect(row).toContainText('Касса до')
  const digits = (await row.innerText()).replace(/\s/g, '')
  expect(digits).toContain(`${receipt.cashAfter - receipt.amount}₽→после:${receipt.cashAfter}₽`)
  await shot(page, '16-archive')

  // касса и остатки: архив + журнал = состояние игры, сверка без расхождений
  const check = await page.evaluate(async () => {
    const st = window.__game!()
    const req = indexedDB.open('stall-to-chain-archive')
    const db: IDBDatabase = await new Promise((res, rej) => {
      req.onsuccess = () => res(req.result)
      req.onerror = () => rej(req.error)
    })
    const all: { day: number; amount: number; cashAfter: number; storeId: string | null; lines: { productId: string; qty: number }[] }[][] = await new Promise((res) => {
      const r = db.transaction('days').objectStore('days').getAll()
      r.onsuccess = () => res(r.result)
    })
    db.close()
    const ops = [...all.flat().filter((o) => !st.ops.some((x) => x.id === (o as { id?: number }).id)).sort((a, b) => (a as { id: number }).id - (b as { id: number }).id), ...st.ops]
    let cash = st.initialCash
    let gaps = 0
    const stock: Record<string, number> = {}
    for (const o of ops) {
      if (o.cashAfter !== cash + o.amount) gaps++
      cash = o.cashAfter
      for (const l of o.lines) stock[`${o.storeId}|${l.productId}`] = (stock[`${o.storeId}|${l.productId}`] ?? 0) + l.qty
    }
    const stockOk = st.stores.every((s) => Object.entries(s.stock).every(([p, q]) => (stock[`${s.id}|${p}`] ?? 0) === q))
    return { count: ops.length, made: st.opsMade, gaps, cashOk: cash === st.cash, stockOk }
  })
  expect(check).toEqual({ count: check.made, made: check.made, gaps: 0, cashOk: true, stockOk: true })
  await closeWin(page)
  await openWin(page, 'Отчёт')
  await expect(page.getByText('расхождение')).toHaveCount(0)
})

test('клавиатура в окнах: фокус внутри, Tab по кругу, Escape и возврат на кнопку', async ({ page }) => {
  await skipTutorial(page)
  await page.goto('./')
  const dockBtn = page.locator('.dock-btn', { hasText: 'Журнал' })
  await dockBtn.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Журнал операций' })
  await expect(dialog).toBeVisible()
  const inside = () => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))
  expect(await inside()).toBe(true)
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press(i % 3 ? 'Tab' : 'Shift+Tab')
    expect(await inside()).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(dockBtn).toBeFocused()
  // копилка: тоже диалог, ставит игру на паузу
  const owner = page.locator('[data-tut="owner"]')
  await page.getByRole('button', { name: 'Играть' }).click()
  await owner.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Деньги владельца и кредит' })).toBeVisible()
  await expect(page.locator('.game')).toHaveClass(/is-paused/)
  expect(await inside()).toBe(true)
  await page.keyboard.press('Escape')
  await expect(owner).toBeFocused()
})

test('после перезагрузки время и скорость восстанавливаются, игра на паузе', async ({ page }) => {
  await skipTutorial(page)
  await page.goto('./')
  await page.getByRole('button', { name: 'Скорость ×4' }).click()
  await page.getByRole('button', { name: 'Играть' }).click()
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: 'Пауза' }).click()
  const time = await page.locator('.clock-time').innerText()
  expect(time).not.toBe('8:00')
  await page.reload()
  await expect(page.locator('.world')).toBeVisible()
  await expect(page.locator('.clock-time')).toHaveText(time)
  await expect(page.getByRole('button', { name: 'Скорость ×4' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Играть' })).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.locator('.clock-time')).toHaveText(time)
})

test.describe('телефон 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('приёмка поставки обычным тапом по грузовику: товар и деньги меняются ровно один раз', async ({ page }) => {
    await skipTutorial(page)
    await page.goto('./')
    await openWin(page, 'Склад')
    await page.getByLabel('Заказать Вода 0,5 л', { exact: true }).fill('40')
    await page.getByLabel('Заказать Батон', { exact: true }).fill('30')
    await page.getByRole('button', { name: 'Заказать у поставщика' }).click()
    await closeWin(page)
    // заказ сам по себе денег не списывает
    let g = await game(page)
    expect(g.cash).toBe(5000)
    expect(g.stores[0].stock.water).toBe(0)
    await truckParked(page)
    const truck = page.locator('.truck')
    const box = (await truck.boundingBox())!
    // грузовик целиком на экране и достаточно крупный для пальца
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
    expect(box.y + box.height).toBeLessThanOrEqual(844)
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    // обычный тап: без force, dispatchEvent и без «Склада»
    await truck.tap()
    await expect(truck).toHaveCount(0)
    g = await game(page)
    expect(g.cash).toBe(3250)
    expect(g.stores[0].stock.water).toBe(40)
    expect(g.stores[0].stock.bread).toBe(30)
    expect(g.ops.map((o) => o.type)).toEqual(['purchase', 'expense'])
    expect(g.deliveries).toHaveLength(0)
    // второй тап в то же место ничего не принимает повторно
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
    await page.waitForTimeout(300)
    const again = await game(page)
    expect(again.cash).toBe(3250)
    expect(again.opsMade).toBe(2)
    expect(again.stores[0].stock.water).toBe(40)
    expect(again.stores[0].stock.bread).toBe(30)
  })
})

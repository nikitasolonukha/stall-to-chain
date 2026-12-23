import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'

// Кампания версии 2: старое сохранение, глава с конкурентом, события с выбором

const fixture = (name: string) => gunzipSync(readFileSync(new URL(`../src/fixtures/${name}`, import.meta.url))).toString('utf8')
const game = (page: Page) => page.evaluate(() => window.__game!())

/** Положить сохранение в IndexedDB так же, как его кладёт игра, и перезагрузить страницу */
async function loadSave(page: Page, json: string) {
  await page.addLocatorHandler(page.locator('.story-win'), async () => {
    await page.locator('.story-win').getByRole('button', { name: /Пропустить|Дальше/ }).first().click()
  })
  await page.addInitScript(() => {
    localStorage.setItem('stall-to-chain:tutorial', 'done')
    localStorage.setItem('stall-to-chain:music', 'off')
  })
  await page.goto('./')
  await expect(page.locator('.world')).toBeVisible()
  // новая игра сначала сохраняется сама; подложим сохранение после этого, иначе при перезагрузке
  // она досохранится поверх него
  await expect(page.getByText('сохранено', { exact: true })).toBeVisible()
  await page.evaluate(async (raw) => {
    const req = indexedDB.open('keyval-store')
    const db = await new Promise<IDBDatabase>((res, rej) => {
      req.onupgradeneeded = () => req.result.createObjectStore('keyval')
      req.onsuccess = () => res(req.result)
      req.onerror = () => rej(req.error)
    })
    await new Promise((res, rej) => {
      const tx = db.transaction('keyval', 'readwrite')
      tx.objectStore('keyval').put(JSON.parse(raw), 'stall-to-chain:v1')
      tx.oncomplete = res
      tx.onerror = () => rej(tx.error)
    })
    localStorage.removeItem('stall-to-chain:pending')
  }, json)
  await page.reload()
  await expect(page.locator('.world')).toBeVisible()
}

const reconcileOk = async (page: Page) => {
  await page.locator('.dock-btn', { hasText: 'Отчёт' }).click()
  await expect(page.getByText('расхождение')).toHaveCount(0)
  await expect(page.getByText('сходится', { exact: true })).toHaveCount(8)
  await page.getByRole('button', { name: 'Закрыть окно' }).click()
}

test('старое сохранение версии 1 открывается: сеть попадает в главу 4, деньги и сверка на месте', async ({ page }) => {
  const raw = fixture('save-v1-day45.json.gz')
  const old = JSON.parse(raw)
  expect(old.schema).toBe(1)
  await loadSave(page, raw)
  const welcome = page.locator('.welcome-win')
  await expect(welcome).toContainText('С возвращением')
  await expect(welcome).toContainText('глава 4')
  await expect(welcome).toContainText('Копейка')
  const g = await game(page)
  expect(g.schema).toBe(2)
  expect(g.day).toBe(old.day)
  expect(g.cash).toBe(old.cash)
  expect(g.stores).toHaveLength(4)
  expect(g.campaign.chapter).toBe(4)
  expect(g.campaign.rival).not.toBeNull()
  await welcome.locator('.gbtn.green').click()
  await reconcileOk(page)
  // и после перезагрузки остаётся версией 2 — повторной миграции нет
  await page.waitForTimeout(600)
  await page.reload()
  await expect(page.locator('.welcome-win')).toBeVisible()
  expect((await game(page)).campaign.rival!.announced).toBe(g.campaign.rival!.announced)
})

test('новая глава: окно «глава пройдена», конкурент на улице, событие с выбором через журнал', async ({ page }) => {
  await loadSave(page, fixture('save-v2-ch3.json.gz'))
  // порядок окон: сначала возвращение, потом пройденная глава
  await page.locator('.welcome-win .gbtn.green').click()
  const chapter = page.locator('.chapter-win')
  // сохранение собрано движком без интерфейса: окна глав 1 и 2 ещё не показаны — они идут по очереди
  for (const n of [1, 2]) {
    await expect(chapter).toContainText(`Глава ${n}`)
    await chapter.locator('.gbtn.green').click()
  }
  await expect(chapter).toContainText('Глава 3')
  await expect(chapter).toContainText('Конкурент')
  await chapter.locator('.gbtn.green').click()
  await expect(chapter).toHaveCount(0)
  let g = await game(page)
  expect(g.campaign.chapter).toBe(4)
  const rival = g.campaign.rival!
  expect(rival).not.toBeNull()

  // в окне «Развитие» — блок конкурента; пока он не открылся, карту купить нельзя
  await page.locator('.dock-btn', { hasText: 'Развитие' }).click()
  const box = page.locator('.rival-quest')
  await expect(box).toContainText('Копейка')
  await expect(box.getByRole('button', { name: /Карта лояльности/ })).toBeDisabled()
  await page.getByRole('button', { name: 'Закрыть окно' }).click()

  // перематываем, пока перемотка не остановится на событии с выбором
  let ev = null
  for (let i = 0; i < 12 && !ev; i++) {
    await page.locator('.dock-btn', { hasText: 'Перемотка' }).click()
    await page.locator('.sim-card', { has: page.locator('b:text-is("7")') }).click()
    await page.getByRole('button', { name: 'Закрыть окно' }).click()
    if (await page.locator('.event-win').isVisible()) ev = (await game(page)).campaign.events[0]
  }
  expect(ev).not.toBeNull()
  const before = await game(page)
  const choices = page.locator('.event-win .event-choice')
  await expect(choices.first()).toBeVisible()
  await choices.first().click()
  await expect(page.locator('.event-win')).toHaveCount(0)
  g = await game(page)
  expect(g.campaign.events.find((e) => e.uid === ev!.uid)).toBeUndefined()
  expect(g.campaign.decisions.length).toBe(before.campaign.decisions.length + 1)

  // конкурент открылся: дискаунтер стоит на улице рядом со своей точкой
  if (g.day >= rival.opens) {
    const idx = g.stores.findIndex((s) => s.id === rival.storeId)
    await page.locator('.store-chips button').nth(idx).click()
    await expect(page.locator('.rival-shop')).toBeVisible()
  }
  await reconcileOk(page)
})

test('финал: глава 7 пройдена — итоги кампании, дальше свободная игра', async ({ page }) => {
  await loadSave(page, fixture('save-v2-final.json.gz'))
  await page.locator('.welcome-win .gbtn.green').click()
  const fin = page.locator('.chapter-win')
  await expect(fin).toContainText('Глава 7')
  await expect(fin).toContainText('От ларька до сети')
  await expect(fin).toContainText('Стоимость сети')
  await expect(fin).toContainText('свободная игра')
  await fin.getByRole('button', { name: 'Дальше' }).click()
  await expect(fin).toHaveCount(0)
  await expect(page.locator('.hud')).toContainText('все главы')
  const g = await game(page)
  expect(g.campaign.chapter).toBe(8)
  expect(g.campaign.cities).toHaveLength(3)
  // свободная игра: день идёт дальше, филиалы приносят доход операцией журнала
  await page.locator('.dock-btn', { hasText: 'Перемотка' }).click()
  await page.locator('.sim-card', { has: page.locator('b:text-is("1")') }).click()
  await page.getByRole('button', { name: 'Закрыть окно' }).click()
  const after = await game(page)
  expect(after.day).toBe(g.day + 1)
  expect(after.ops.some((o) => o.day === g.day && o.note?.startsWith('Прибыль филиала'))).toBe(true)
  await reconcileOk(page)
})

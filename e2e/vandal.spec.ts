// Находки вандал-тестера части 3: каждая проверяется в настоящем браузере
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'

const fixture = (name: string) => gunzipSync(readFileSync(new URL(`../src/fixtures/${name}`, import.meta.url))).toString('utf8')

test.use({ viewport: { width: 390, height: 844 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('stall-to-chain:tutorial', 'done')
      localStorage.setItem('stall-to-chain:music', 'off')
    } catch {
      // в тесте с запретом хранилища
    }
  })
})

async function putSave(page: Page, value: unknown) {
  await page.evaluate(async (value) => {
    const req = indexedDB.open('keyval-store')
    const db = await new Promise<IDBDatabase>((res, rej) => {
      req.onupgradeneeded = () => req.result.createObjectStore('keyval')
      req.onsuccess = () => res(req.result)
      req.onerror = () => rej(req.error)
    })
    await new Promise((res, rej) => {
      const tx = db.transaction('keyval', 'readwrite')
      tx.objectStore('keyval').put(value, 'stall-to-chain:v1')
      tx.oncomplete = res
      tx.onerror = () => rej(tx.error)
    })
    localStorage.removeItem('stall-to-chain:pending')
  }, value)
}

const day = (page: Page) => page.evaluate(() => window.__game().day)

test('«Назад» в браузере закрывает окно, а не уводит из игры', async ({ page }) => {
  test.setTimeout(30_000)
  await page.addLocatorHandler(page.locator('.event-win'), async () => {
    await page.waitForTimeout(450)
    await page.locator('.event-win .event-choice').last().click()
  })
  await page.goto('/')
  await page.locator('.world').waitFor()
  await page.locator('.dock').getByRole('button', { name: 'Склад' }).click()
  await expect(page.locator('.gwin')).toBeVisible()
  await page.evaluate(() => history.back())
  await expect(page.locator('.gwin')).toHaveCount(0)
  await expect(page.locator('.world')).toBeVisible()
  // крестик тоже работает, и после него «Назад» снова не нужен дважды
  await page.locator('.dock').getByRole('button', { name: 'Отчёт' }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.gwin')).toHaveCount(0)
  expect(page.url()).toContain('localhost')
})

test('без localStorage (Safari с запретом cookie) игра открывается', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError') } })
  })
  await page.goto('/')
  await expect(page.locator('.world')).toBeVisible()
  expect(errors).toEqual([])
})

test('разовый сбой чтения IndexedDB не стирает сохранение', async ({ page }) => {
  await page.goto('/')
  await page.locator('.save.saved').waitFor({ state: 'attached' })
  await putSave(page, JSON.parse(fixture('save-v2-ch3.json.gz')))
  // при следующей загрузке первые три чтения падают, как в Safari при обрыве связи с хранилищем
  await page.addInitScript(() => {
    if (sessionStorage.getItem('broken-read-done')) return
    sessionStorage.setItem('broken-read-done', '1')
    const orig = IDBObjectStore.prototype.get
    let left = 3
    IDBObjectStore.prototype.get = function (this: IDBObjectStore, ...a: Parameters<typeof orig>) {
      if (left-- > 0) throw new DOMException('Connection to Indexed Database server lost', 'UnknownError')
      return orig.apply(this, a)
    }
  })
  await page.reload()
  await page.locator('.world').waitFor()
  await expect(page.locator('.toast', { hasText: 'не открылось' })).toBeVisible()
  await page.waitForTimeout(4000)
  // следующая загрузка без сбоя: игра на месте
  await page.reload()
  await page.locator('.world').waitFor()
  await expect.poll(() => day(page)).toBe(42)
})

test('испорченное сохранение: не белый экран, копия отложена', async ({ page }) => {
  await page.goto('/')
  await page.locator('.save.saved').waitFor({ state: 'attached' })
  const bad = JSON.parse(fixture('save-v2-ch3.json.gz'))
  bad.stores = []
  await putSave(page, bad)
  await page.reload()
  await expect(page.locator('.world')).toBeVisible()
  await expect(page.locator('.toast', { hasText: 'копия отложена' })).toBeVisible()
  const copy = await page.evaluate(async () => {
    const req = indexedDB.open('keyval-store')
    const db = await new Promise<IDBDatabase>((res) => (req.onsuccess = () => res(req.result)))
    return new Promise((res) => {
      const r = db.transaction('keyval').objectStore('keyval').get('stall-to-chain:v1:unreadable')
      r.onsuccess = () => res(r.result ? (r.result as { day: number }).day : null)
    })
  })
  expect(copy).toBe(42)
})

test('сто кликов по «Закрыть день» в одной задаче закрывают один день', async ({ page }) => {
  await page.addLocatorHandler(page.locator('.event-win'), async () => {
    await page.waitForTimeout(450)
    await page.locator('.event-win .event-choice').last().click()
  })
  await page.goto('/')
  await page.locator('.world').waitFor()
  const before = await day(page)
  await page.evaluate(() => {
    const el = document.querySelector<HTMLButtonElement>('[data-tut="end-day"]')!
    for (let i = 0; i < 100; i++) el.click()
  })
  await page.waitForTimeout(500)
  expect(await day(page)).toBe(before + 1)
})

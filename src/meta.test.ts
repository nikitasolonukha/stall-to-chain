import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// превью ссылки в Telegram: заголовок, описание и картинка 1200×630
it('у страницы есть теги превью и картинка', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  for (const tag of ['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card']) expect(html, tag).toContain(tag)
  expect(existsSync(new URL('../public/og.png', import.meta.url))).toBe(true)
  const png = readFileSync(new URL('../public/og.png', import.meta.url))
  expect(png.readUInt32BE(16)).toBe(1200)
  expect(png.readUInt32BE(20)).toBe(630)
})

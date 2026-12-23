// Сюжет в настоящей игре: все сцены показываются ботам новичка и осторожного, концовки разные.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { BOTS, Run } from './bots'
import { SCENES } from '../src/engine/story'

const SEEDS = Array.from({ length: 24 }, (_, i) => 1000 + i * 37)

it('все сцены проходимы, концовок больше одной', () => {
  const seen = new Map<string, number>()
  const endings: Record<string, number> = {}
  const lines: string[] = []
  for (const name of ['новичок', 'осторожный']) {
    for (const s of SEEDS) {
      const r = new Run(s)
      BOTS.find((b) => b.name === name)!.play(r, 450)
      // боты останавливаются на финале; концовка — следующим днём, как у игрока
      for (let i = 0; i < 3 && !r.g.campaign.story?.ending; i++) r.liveDay(2)
      for (const id of r.scenes) seen.set(id, (seen.get(id) ?? 0) + 1)
      const e = r.g.campaign.story?.ending ?? 'нет'
      endings[e] = (endings[e] ?? 0) + 1
      lines.push(`${name} ${s}: сцен ${r.scenes.length}, концовка ${e}`)
    }
  }
  const missing = SCENES.filter((sc) => !seen.has(sc.id)).map((sc) => sc.id)
  writeFileSync('sim/out/story.md', `Концовки: ${JSON.stringify(endings)}\nНе показаны ни разу: ${missing.join(', ') || 'нет'}\nСцены: ${JSON.stringify(Object.fromEntries(seen))}\n\n${lines.join('\n')}\n`)
  expect(missing).toEqual([])
  expect(Object.keys(endings).filter((k) => k !== 'нет').length).toBeGreaterThanOrEqual(2)
})

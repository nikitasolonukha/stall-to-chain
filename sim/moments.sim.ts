// Ритм: награда, сцена или выбор — не реже раза в 90 с в первые 10 минут и раза в 3–4 минуты дальше.
// Момент: решение (событие, сцена, рост), новый уровень, достижение, выполненная цель.
import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { BOTS, Run } from './bots'
import { levelInfo } from '../src/engine/progress'

const SEEDS = Array.from({ length: 24 }, (_, i) => 1000 + i * 37)
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]

it('ритм наград', () => {
  const rows: string[] = []
  for (const name of ['новичок', 'осторожный']) {
    const first10: number[] = []
    const after: number[] = []
    const p90: number[] = []
    for (const s of SEEDS) {
      const r = new Run(s)
      const moments: number[] = []
      const orig = r.after.bind(r)
      let lv = 1
      let ach = 0
      let stars = 0
      r.after = () => {
        orig()
        const g = r.g
        const l = levelInfo(g).level
        const a = Object.keys(g.campaign.achievements).length
        if (l > lv || a > ach || g.campaign.stars > stars) moments.push(r.sec)
        lv = l
        ach = a
        stars = g.campaign.stars
      }
      BOTS.find((b) => b.name === name)!.play(r, 450)
      const all = [...new Set([0, ...moments, ...r.decisions])].sort((x, y) => x - y)
      let g10 = 0
      let gAfter = 0
      const gaps: number[] = []
      for (let i = 1; i < all.length; i++) {
        const gap = all[i] - all[i - 1]
        gaps.push(gap)
        if (all[i - 1] < 600) g10 = Math.max(g10, gap)
        else gAfter = Math.max(gAfter, gap)
      }
      first10.push(g10)
      after.push(gAfter)
      p90.push([...gaps].sort((x, y) => x - y)[Math.floor(gaps.length * 0.95)])
    }
    rows.push(`| ${name} | ${med(first10).toFixed(0)} с (худшее ${Math.max(...first10).toFixed(0)}) | ${(med(after) / 60).toFixed(1)} мин (худшее ${(Math.max(...after) / 60).toFixed(1)}) | ${(med(p90) / 60).toFixed(1)} мин |`)
  }
  writeFileSync('sim/out/moments.md', `Самая длинная пауза без награды, сцены или выбора (24 зерна, медиана)\n\n| бот | первые 10 минут | дальше | 95% пауз короче |\n|---|---|---|---|\n${rows.join('\n')}\n`)
})

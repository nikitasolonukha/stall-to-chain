// Нет ли одного выбора, который всегда лучше: сильная игра в 9 вариантах (путь главы 6 × ответ конкуренту),
// стоимость сети на 160-й день. npm run bots -- sim/variants.sim.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { makeBest, Run } from './bots'
import { networkValue } from '../src/engine/regions'
import type { PathId } from '../src/engine/types'

const SEEDS = Array.from({ length: 24 }, (_, i) => 1000 + i * 37)
const DAY = 160
const PATHS: PathId[] = ['brand', 'delivery', 'premium']
const RIVALS = ['war', 'loyalty', 'buyout'] as const

it('варианты сильной игры', () => {
  const wins = new Map<string, number>()
  const pathWins = new Map<string, number>()
  const rivalWins = new Map<string, number>()
  const sums = new Map<string, number[]>()
  for (const seed of SEEDS) {
    let bestName = ''
    let bestV = -Infinity
    for (const p of PATHS)
      for (const rv of RIVALS) {
        const name = `${p}/${rv}`
        const r = new Run(seed)
        r.minDay = DAY
        makeBest(p, rv, name).play(r, DAY)
        const v = networkValue(r.g)
        sums.set(name, [...(sums.get(name) ?? []), v])
        if (v > bestV) {
          bestV = v
          bestName = name
        }
      }
    wins.set(bestName, (wins.get(bestName) ?? 0) + 1)
    const [p, rv] = bestName.split('/')
    pathWins.set(p, (pathWins.get(p) ?? 0) + 1)
    rivalWins.set(rv, (rivalWins.get(rv) ?? 0) + 1)
  }
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
  const fmt = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · ')
  const text = [
    `Зёрна: ${SEEDS.length}, стоимость сети на ${DAY}-й день, сильная игра.`,
    '',
    `Медиана по вариантам: ${[...sums].map(([k, v]) => `${k} ${Math.round(med(v) / 1000).toLocaleString('ru-RU')} тыс.`).join(' · ')}`,
    `Победы вариантов: ${fmt(wins)}`,
    `Победы путей: ${fmt(pathWins)}`,
    `Победы ответов конкуренту: ${fmt(rivalWins)}`,
  ].join('\n')
  process.stdout.write('\n' + text + '\n')
  mkdirSync('sim/out', { recursive: true })
  writeFileSync('sim/out/variants.md', text + '\n')
})

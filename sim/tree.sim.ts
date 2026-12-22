// Ветки дерева: «лучший» бот тратит очки сначала в одной ветке. Каждая ветка должна выигрывать хотя бы в части зёрен.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { BOTS, Run } from './bots'
import { networkValue } from '../src/engine/regions'
import { buyUpgrade, haggle, haggleReady, has, pointsLeft, toggleNight, UPGRADES, type Branch } from '../src/engine/tree'

const SEEDS = Array.from({ length: 24 }, (_, i) => 1000 + i * 37)

function treeRun(seed: number, branch: Branch): number {
  const r = new Run(seed)
  const orig = r.after.bind(r)
  const order = [...UPGRADES.filter((u) => u.branch === branch), ...UPGRADES.filter((u) => u.branch !== branch)]
  r.after = () => {
    orig()
    const g = r.g
    while (pointsLeft(g) > 0) {
      const u = order.find((x) => !has(g, x.id) && (!x.needs || has(g, x.needs)) && x.cost <= pointsLeft(g))
      if (!u || !buyUpgrade(g, u.id).ok) break
      r.decide()
    }
    if (has(g, 't_night')) for (const s of g.stores) if (!g.campaign.night?.includes(s.id)) toggleNight(g, s.id)
    if (haggleReady(g)) haggle(g)
  }
  BOTS.find((b) => b.name === 'лучший')!.play(r, 120)
  return r.value120 ?? networkValue(r.g)
}

it('каждая ветка дерева выигрывает в части зёрен', () => {
  const wins: Record<string, number> = { trade: 0, team: 0, city: 0 }
  const rows: string[] = []
  for (const s of SEEDS) {
    const v = (['trade', 'team', 'city'] as Branch[]).map((b) => [b, treeRun(s, b)] as const)
    const best = [...v].sort((a, b) => b[1] - a[1])[0][0]
    wins[best]++
    rows.push(`${s}: ${v.map(([b, x]) => `${b} ${Math.round(x / 1000)}`).join(' · ')} → ${best}`)
  }
  writeFileSync('sim/out/tree.md', `Победы веток (стоимость сети на 120-й день): ${JSON.stringify(wins)}\n\n${rows.join('\n')}\n`)
  for (const b of Object.keys(wins)) expect(wins[b], b).toBeGreaterThan(0)
})

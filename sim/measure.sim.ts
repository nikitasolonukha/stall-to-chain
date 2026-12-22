// Замер: все боты на 24 зёрнах. npm run bots → таблица в консоли и в sim/out/<LABEL>.md
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { BOTS, runBot, type RunResult } from './bots'

const SEEDS = Array.from({ length: 24 }, (_, i) => 1000 + i * 37)
const MAX_DAYS = Number(process.env.MAX_DAYS ?? 200)

const med = (a: number[]) => {
  if (!a.length) return NaN
  const s = [...a].sort((x, y) => x - y)
  return s[Math.floor(s.length / 2)]
}
const f1 = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : '—')

it('замер ботов', () => {
  const rows: string[] = []
  const all: RunResult[] = []
  const keys = new Set<string>()
  for (const bot of BOTS) {
    const rs = SEEDS.map((s) => runBot(bot, s, MAX_DAYS))
    all.push(...rs)
    for (const r of rs) for (const m of r.milestones) keys.add(m.key)
  }
  const ms = [...keys]
  rows.push(`| бот | ${ms.map((k) => `${k}: день / мин`).join(' | ')} | всего мин | решений в мин | макс. пауза без решений, мин | минус в кассе | тупик | капитал | сверка |`)
  rows.push(`|${'---|'.repeat(ms.length + 7)}`)
  for (const bot of BOTS) {
    const rs = all.filter((r) => r.bot === bot.name)
    const cells = ms.map((k) => {
      const hit = rs.map((r) => r.milestones.find((m) => m.key === k)).filter(Boolean) as { day: number; sec: number }[]
      if (!hit.length) return '—'
      return `${med(hit.map((h) => h.day))} / ${f1(med(hit.map((h) => h.sec / 60)))}${hit.length < rs.length ? ` (${hit.length}/${rs.length})` : ''}`
    })
    rows.push(
      `| ${bot.name} | ${cells.join(' | ')} | ${f1(med(rs.map((r) => r.minutes)))} | ${(med(rs.map((r) => r.decisions / r.minutes))).toFixed(2)} | ${f1(med(rs.map((r) => r.maxGapMin)))} | ${rs.filter((r) => r.bankrupt).length}/${rs.length} | ${rs.filter((r) => r.stuck).length} | ${Math.round(med(rs.map((r) => r.netWorth))).toLocaleString('ru-RU')} | ${rs.every((r) => r.reconcileOk) ? 'да' : 'НЕТ'} |`,
    )
  }
  // кто «выиграл» зерно: самая дорогая сеть на 120-й день
  const wins = new Map<string, number>()
  for (const seed of SEEDS) {
    const rs = all.filter((r) => r.seed === seed).sort((a, b) => b.value120 - a.value120)
    wins.set(rs[0].bot, (wins.get(rs[0].bot) ?? 0) + 1)
  }
  rows.push('', `Стоимость сети на 120-й день, медиана: ${BOTS.map((b) => `${b.name} ${Math.round(med(all.filter((r) => r.bot === b.name).map((r) => r.value120)) / 1000).toLocaleString('ru-RU')} тыс.`).join(' · ')}`)
  rows.push(`Победы по зёрнам (самая дорогая сеть на 120-й день): ${[...wins].map(([k, v]) => `${k} ${v}`).join(' · ')}`)
  const text = `Зёрна: ${SEEDS.length} (${SEEDS[0]}…${SEEDS.at(-1)}), предел ${MAX_DAYS} дней. Медианы; в скобках — сколько прогонов дошли.\n\n${rows.join('\n')}\n`
  process.stdout.write('\n' + text)
  mkdirSync('sim/out', { recursive: true })
  writeFileSync(`sim/out/${process.env.LABEL ?? 'last'}.md`, text)
})

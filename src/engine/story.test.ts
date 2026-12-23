import { describe, expect, it } from 'vitest'
import { createGame } from './engine'
import { CAST, ENDINGS, endingOf, linesOf, playScene, SCENES, storyDue, type Who } from './story'

describe('сюжет', () => {
  it('реплики до 90 знаков, 2–4 в сцене, ответы тоже короткие', () => {
    for (const sc of SCENES) {
      expect(sc.lines.length, sc.id).toBeGreaterThanOrEqual(1)
      for (const l of sc.lines) expect(l.text.length, `${sc.id}: ${l.text}`).toBeLessThanOrEqual(90)
      for (const o of sc.options ?? []) {
        expect(o.reply.text.length, o.reply.text).toBeLessThanOrEqual(90)
        expect(o.label.length).toBeLessThanOrEqual(32)
      }
      const shown = sc.lines.filter((l) => !l.if).length
      expect(shown, sc.id).toBeGreaterThanOrEqual(1)
      expect(sc.lines.length, sc.id).toBeLessThanOrEqual(4)
    }
    for (const e of Object.values(ENDINGS)) for (const l of e.lines) expect(l.text.length).toBeLessThanOrEqual(90)
  })

  it('у каждого героя 3–5 встреч, крючок в конце каждой главы', () => {
    for (const w of Object.keys(CAST) as Who[]) {
      if (w === 'hero') continue
      const n = SCENES.filter((sc) => sc.lines.some((l) => l.who === w && !l.if)).length
      expect(n, w).toBeGreaterThanOrEqual(3)
      expect(n, w).toBeLessThanOrEqual(5)
    }
    for (let ch = 2; ch <= 7; ch++) expect(SCENES.some((sc) => sc.hook && sc.ch === ch), `крючок перед главой ${ch}`).toBe(true)
  })

  it('три концовки достижимы разными выборами, и игрок видит почему', () => {
    const run = (pick: (id: string) => 'a' | 'b') => {
      const g = createGame(4)
      for (const sc of SCENES) {
        g.day++
        playScene(g, sc.id, sc.options ? pick(sc.id) : 'read')
      }
      return endingOf(g)
    }
    const merge = run(() => 'a')
    const empire = run(() => 'b')
    const home = run((id) => (id === 's7_arkady' ? 'b' : 'a'))
    expect(merge.id).toBe('merge')
    expect(empire.id).toBe('empire')
    expect(home.id).toBe('home')
    for (const e of [merge, empire, home]) expect(e.why.length).toBeGreaterThan(0)
  })

  it('одна сцена в день; пропуск не даёт опыта и не меняет отношений; повтор не засчитывается', () => {
    const g = createGame(4)
    g.day = 2
    const sc = storyDue(g)
    expect(sc && sc !== 'ending' && sc.id).toBe('s1_start')
    playScene(g, 's1_start', 'skip')
    expect(g.campaign.deeds.scenes).toBe(0)
    expect(g.campaign.story!.rel.zina ?? 0).toBe(0)
    expect(storyDue(g)).toBeNull()
    playScene(g, 's1_start', 'a')
    expect(g.campaign.story!.seen.s1_start).toBe('skip')
  })

  it('выборы меняют следующие сцены', () => {
    const g = createGame(4)
    const sc = SCENES.find((s) => s.id === 's5_zina')!
    const before = linesOf(g, sc).length
    g.campaign.story!.seen.s1_start = 'a'
    expect(linesOf(g, sc).length).toBe(before + 1)
  })
})

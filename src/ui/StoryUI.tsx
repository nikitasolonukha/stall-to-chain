import { useState } from 'react'
import { CAST, ENDINGS, endingOf, linesOf, playScene, SCENE_BY_ID, type Line, type Scene, type Who } from '../engine/story'
import type { GameState } from '../engine/types'
import { Face } from '../game/Face'
import { play } from '../game/sfx'
import { act } from '../store'
import { useDialog } from './useDialog'

function Say({ l }: { l: Line }) {
  const c = CAST[l.who]
  return (
    <div className={`say ${l.who === 'hero' ? 'me' : ''}`}>
      <Face who={c.face} size={44} />
      <div>
        <b>{c.name}</b>
        <p>{l.text}</p>
      </div>
    </div>
  )
}

/** Сцена сюжета: 2–4 реплики, иногда выбор. Можно пропустить — перечитать потом в «Прогрессе» */
export function StoryModal({ game, scene }: { game: GameState; scene: Scene | 'ending' }) {
  const ref = useDialog<HTMLDivElement>()
  const [reply, setReply] = useState<{ line: Line; id: 'a' | 'b' } | null>(null)
  const id = scene === 'ending' ? 'ending' : scene.id
  const done = (choice: 'a' | 'b' | 'read' | 'skip') => act((g) => playScene(g, id, choice), { quiet: true })
  if (scene === 'ending') {
    const e = endingOf(game)
    const end = ENDINGS[e.id]
    return (
      <div className="overlay">
        <div className="gwin story-win" role="dialog" aria-modal="true" aria-labelledby="story-title" ref={ref}>
          <h2 id="story-title">Концовка: «{end.title}»</h2>
          {end.lines.map((l, i) => (
            <Say key={i} l={l} />
          ))}
          <div className="story-why">
            <b>Почему такая концовка</b>
            <ul>
              {e.why.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
            <small>Всего концовок три. Другие выборы в сценах — другая концовка в новой игре.</small>
          </div>
          <button className="gbtn green" data-autofocus onClick={() => done('read')}>
            Дальше
          </button>
        </div>
      </div>
    )
  }
  const lines = linesOf(game, scene)
  return (
    <div className="overlay">
      <div className="gwin story-win" role="dialog" aria-modal="true" aria-labelledby="story-title" ref={ref}>
        <h2 id="story-title">{scene.title}</h2>
        {lines.map((l, i) => (
          <Say key={i} l={l} />
        ))}
        {reply && <Say l={reply.line} />}
        <div className="story-actions">
          {reply ? (
            <button className="gbtn green" data-autofocus onClick={() => done(reply.id)}>
              Дальше
            </button>
          ) : scene.options ? (
            <>
              {scene.options.map((o) => (
                <button
                  key={o.id}
                  className="gbtn green"
                  onClick={() => {
                    play('pick')
                    setReply({ line: o.reply, id: o.id })
                  }}
                >
                  {o.label}
                </button>
              ))}
            </>
          ) : (
            <button className="gbtn green" data-autofocus onClick={() => done('read')}>
              Дальше
            </button>
          )}
          {!reply && (
            <button className="linkish" onClick={() => done('skip')}>
              Пропустить
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** История в «Прогрессе»: герои, отношения, все показанные сцены — перечитать */
export function StoryPanel({ game }: { game: GameState }) {
  const st = game.campaign.story
  if (!st) return null
  const label = (v: number) => (v >= 3 ? 'друзья' : v >= 1 ? 'хорошо' : v <= -1 ? 'холодно' : 'знакомы')
  const met = (w: Who) => st.order.some((id) => SCENE_BY_ID[id]?.lines.some((l) => l.who === w))
  return (
    <>
      <section className="quest">
        <h3 className="sec-title">Герои</h3>
        <ul className="cast">
          {(Object.keys(CAST) as Who[])
            .filter((w) => w !== 'hero')
            .map((w) =>
              met(w) ? (
                <li key={w}>
                  <Face who={CAST[w].face} size={40} />
                  <span>
                    <b>{CAST[w].name}</b>
                    <small>
                      {CAST[w].about}. Отношения: {label(st.rel[w] ?? 0)}
                    </small>
                  </span>
                </li>
              ) : (
                <li key={w} className="muted">
                  <span className="face-lock">?</span>
                  <span>
                    <b>Ещё не встретились</b>
                  </span>
                </li>
              ),
            )}
        </ul>
      </section>
      {st.ending && (
        <section className="quest">
          <h3 className="sec-title">Концовка: «{ENDINGS[st.ending as keyof typeof ENDINGS].title}»</h3>
          {ENDINGS[st.ending as keyof typeof ENDINGS].lines.map((l, i) => (
            <Say key={i} l={l} />
          ))}
        </section>
      )}
      {st.order.length === 0 && <p className="small muted">Первая встреча — в первый же день, после обеда.</p>}
      {[...st.order].reverse().map((id) => {
        const sc = SCENE_BY_ID[id]
        if (!sc) return null
        const pick = st.seen[id]
        const opt = sc.options?.find((o) => o.id === pick)
        return (
          <details key={id} className="story-past">
            <summary>
              Глава {sc.ch}: {sc.title}
              {pick === 'skip' ? ' · пропущено' : opt ? ` · «${opt.label}»` : ''}
            </summary>
            {linesOf(game, sc).map((l, i) => (
              <Say key={i} l={l} />
            ))}
            {opt && <Say l={opt.reply} />}
          </details>
        )
      })}
    </>
  )
}

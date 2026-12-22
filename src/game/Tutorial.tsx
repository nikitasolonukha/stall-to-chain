import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ActionResult, GameState, StageId } from '../engine/types'
import { act } from '../store'
import { quickOrder } from '../ui/fill'
import { Mascot, UiIcon } from './icons'

/** Что знает обучение о текущем положении дел */
export interface TutCtx {
  game: GameState
  win: string | null
  running: boolean
  /** сколько операций и поставок было, когда начался шаг: считаем только новые */
  opsAtStart: number
  deliveriesAtStart: number
}

export interface TutStep {
  /** CSS-селектор подсвечиваемого объекта; без него пузырь висит сверху по центру */
  target?: string
  /** Строка или функция от этапа: обучение можно запустить и в магазине, и в сети */
  title: string | ((stage: StageId) => string)
  text: string | ((stage: StageId) => string)
  /** Шаг выполнен, когда условие стало верным (игрок что-то сделал). Без условия — кнопка «Дальше» */
  done?: (c: TutCtx) => boolean
  /** Выполнить шаг кликом по подсвеченному объекту */
  click?: boolean
  /** Текст, пока подсвечивать нечего (например, покупатель ещё не пришёл) */
  waiting?: string
  /** Останавливать игровое время на этом шаге */
  pause?: boolean
  /** остановить время, как только цель появилась на экране, и ждать нажатия */
  freeze?: boolean
  /** шаг про открытое окно: пузырь не прячется, пока окно открыто */
  inWin?: boolean
  /** кнопка прямо в пузыре: действие за игрока одним нажатием */
  action?: { label: string; run: (g: GameState, storeId: string) => ActionResult }
}

// opsAtStart — счётчик созданных операций на старте обучения (журнал сворачивается, поэтому не индекс)
const hasPlayerOp = (c: TutCtx, type: string) => {
  const fresh = c.game.opsMade - c.opsAtStart
  return fresh > 0 && c.game.ops.slice(-fresh).some((o) => o.source === 'player' && o.type === type)
}

// Четыре шага до первой продажи — 10–15 секунд. Остальное игра объясняет, когда оно впервые нужно
// (подсказка над улицей, мигающая кнопка): склад, роботы, развитие, перемотка.
export const TUTORIAL: TutStep[] = [
  {
    target: '.world-box',
    title: (st) => (st === 'stall' ? 'Это ваш ларёк' : 'Это ваша точка'),
    text: (st) =>
      st === 'stall'
        ? 'Полки пустые, в кассе 5 000 ₽. Закажем товар на 2 дня — помощник сам посчитает, сколько чего взять.'
        : 'Закажем товар на 2 дня — помощник сам посчитает, сколько чего взять.',
    action: { label: 'Заказать товар', run: quickOrder },
    done: (c) => c.game.deliveries.length > c.deliveriesAtStart || hasPlayerOp(c, 'purchase') || Object.values(c.game.stores[0].stock).some((n) => n > 0),
    pause: true,
  },
  {
    target: '.truck',
    title: 'Приехал поставщик',
    text: 'Нажмите на грузовик — товар встанет на полки.',
    done: (c) => !c.game.deliveries.some((d) => d.status === 'arrived'),
    waiting: 'Грузовик едет…',
    pause: true,
  },
  {
    target: '[data-tut="play"]',
    title: 'Открываемся!',
    text: 'Нажмите ▶ — начнётся день, придут покупатели.',
    done: (c) => c.running,
  },
  {
    target: '.customer',
    title: 'Первый покупатель',
    text: 'Над ним корзина — что он хочет. Нажмите на покупателя, чтобы продать.',
    done: (c) => hasPlayerOp(c, 'sale') || hasPlayerOp(c, 'missed'),
    freeze: true,
    waiting: 'Идёт первый покупатель…',
  },
]

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

function useTargetRect(selector: string | undefined): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null)
  useLayoutEffect(() => {
    if (!selector) {
      setRect(null)
      return
    }
    let raf = 0
    let last = ''
    // объект может быть за краем панели или окна — прокручиваем к нему
    document.querySelector(selector)?.scrollIntoView({ block: 'center', inline: 'center' })
    const tick = () => {
      const el = document.querySelector(selector)
      const r = el?.getBoundingClientRect()
      const next = r && r.width > 0 ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
      const key = next ? `${Math.round(next.x)},${Math.round(next.y)},${Math.round(next.w)},${Math.round(next.h)}` : ''
      if (key !== last) {
        last = key
        setRect(next)
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [selector])
  return rect
}

export function Tutorial({ step, index, total, onNext, onSkip, musicOn, onMusic, stage, storeId }: { step: TutStep; index: number; total: number; onNext: () => void; onSkip: () => void; musicOn: boolean; onMusic: () => void; stage: StageId; storeId: string }) {
  const title = typeof step.title === 'function' ? step.title(stage) : step.title
  const text = typeof step.text === 'function' ? step.text(stage) : step.text
  const rect = useTargetRect(step.target)
  const bubble = useRef<HTMLDivElement>(null)
  const [bh, setBh] = useState(160)

  // Шаг «нажмите на подсвеченное»: ловим клик по объекту и идём дальше
  useEffect(() => {
    if (!step.click || !step.target) return
    const sel = step.target
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest?.(sel)) setTimeout(onNext, 50)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [step, onNext])

  useLayoutEffect(() => {
    if (bubble.current) setBh(bubble.current.offsetHeight)
  })

  const pad = 8
  const vw = window.innerWidth
  const vh = window.innerHeight
  // подсветка не выходит за края экрана
  const hole = rect
    ? (() => {
        const x = Math.max(3, rect.x - pad)
        const y = Math.max(3, rect.y - pad)
        const r = Math.min(vw - 3, rect.x + rect.w + pad)
        const b = Math.min(vh - 3, rect.y + rect.h + pad)
        return { x, y, w: r - x, h: b - y }
      })()
    : null
  const needAction = !!step.done || !!step.click
  const bw = Math.min(380, vw - 24)

  // Пузырь ставим под объектом, если не влезает — над ним, если и так нет — поверх, в нижней части экрана
  let pos: { left: number; top: number }
  if (hole) {
    const below = hole.y + hole.h + 16
    const above = hole.y - 16 - bh
    const top = below + bh < vh - 8 ? below : above > 8 ? above : Math.max(8, vh - bh - 12)
    const left = Math.max(12, Math.min(vw - bw - 12, hole.x + hole.w / 2 - bw / 2))
    pos = { left, top }
  } else {
    pos = { left: Math.max(12, vw / 2 - bw / 2), top: 90 }
  }

  return (
    <div className="tut" aria-live="polite">
      {hole ? (
        <>
          {/* четыре затемняющие полосы вокруг «окна»: клики по ним не проходят, а по объекту в окне — проходят */}
          <div className="tut-dim" style={{ left: 0, top: 0, width: vw, height: Math.max(0, hole.y) }} />
          <div className="tut-dim" style={{ left: 0, top: hole.y + hole.h, width: vw, height: Math.max(0, vh - hole.y - hole.h) }} />
          <div className="tut-dim" style={{ left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h }} />
          <div className="tut-dim" style={{ left: hole.x + hole.w, top: hole.y, width: Math.max(0, vw - hole.x - hole.w), height: hole.h }} />
          <div className={`tut-ring ${needAction ? 'act' : ''}`} style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} />

        </>
      ) : (
        step.pause && <div className="tut-dim" style={{ inset: 0 }} />
      )}
      <div className="tut-bubble" ref={bubble} style={{ left: pos.left, top: pos.top, width: bw }} role="dialog" aria-label={`Обучение: ${title}`}>
        <div className="tut-head">
          <Mascot size={46} />
          <div>
            <span className="tut-count">
              Обучение · {index + 1} из {total}
            </span>
            <b>{title}</b>
          </div>
          {/* панель под затемнением, поэтому музыку можно выключить прямо отсюда */}
          <button className="tut-music" onClick={onMusic} aria-pressed={musicOn} title={musicOn ? 'Выключить звук (M)' : 'Включить звук (M)'} aria-label="Звук">
            <UiIcon name={musicOn ? 'music' : 'mute'} size={22} />
          </button>
        </div>
        <p>{!rect && step.waiting ? step.waiting : text}</p>
        <div className="tut-actions">
          <button className="tut-skip" onClick={onSkip}>
            Пропустить обучение
          </button>
          {step.action ? (
            <button className="gbtn green" onClick={() => act((g) => step.action!.run(g, storeId))} autoFocus>
              {step.action.label}
            </button>
          ) : needAction ? (
            <span className="tut-do">
              <UiIcon name="hand" size={20} /> нажмите на подсвеченное
              <button className="tut-skip" onClick={onNext} title="Пропустить этот шаг">
                дальше
              </button>
            </span>
          ) : (
            <button className="gbtn green" onClick={onNext} autoFocus>
              {index + 1 === total ? 'Начать игру' : 'Дальше ▶'}
            </button>
          )}
        </div>
      </div>
      {hole && needAction && !step.action && (
        <div className="tut-hand" style={{ left: hole.x + hole.w / 2 - 10, top: hole.y + hole.h / 2 - 4 }}>
          <UiIcon name="hand" size={48} />
        </div>
      )}
    </div>
  )
}

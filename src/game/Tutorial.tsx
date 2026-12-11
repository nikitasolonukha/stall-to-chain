import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { GameState, StageId } from '../engine/types'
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
}

// opsAtStart — счётчик созданных операций на старте обучения (журнал сворачивается, поэтому не индекс)
const hasPlayerOp = (c: TutCtx, type: string) => {
  const fresh = c.game.opsMade - c.opsAtStart
  return fresh > 0 && c.game.ops.slice(-fresh).some((o) => o.source === 'player' && o.type === type)
}

export const TUTORIAL: TutStep[] = [
  {
    target: '.world-box',
    title: (st) => (st === 'stall' ? 'Это ваш ларёк' : st === 'shop' ? 'Это ваш магазин' : 'Это точка вашей сети'),
    text: (st) =>
      st === 'stall'
        ? 'Здесь вы торгуете. К прилавку подходят покупатели, на полках виден товар. Если это новая игра, у вас 5 000 ₽ и пустые полки. Пройдём первый день вместе.'
        : 'Здесь вы торгуете. К прилавку подходят покупатели, на полках виден товар. Повторим, где что находится, на вашей текущей игре.',
    pause: true,
  },
  {
    target: '[data-tut="cash"]',
    title: 'Касса бизнеса',
    text: 'Деньги магазина. Из них вы платите поставщику, аренду и зарплату. Выручка от покупателей тоже падает сюда.',
    pause: true,
  },
  {
    target: '[data-tut="owner"]',
    title: 'Копилка владельца',
    text: 'Ваши личные деньги. Нажмите на неё, когда захотите забрать часть прибыли себе. Только помните: на закупки их уже не потратить.',
    pause: true,
  },
  {
    target: '[data-tut="level"]',
    title: 'Уровень',
    text: (st) =>
      st === 'chain'
        ? 'Полоса показывает, сколько точек в сети и когда можно открыть следующую. Она растёт от прибыли, дней работы и свободных денег.'
        : `Полоса показывает путь до ${st === 'stall' ? 'магазина' : 'сети'}. Она растёт от выручки, дней работы и свободных денег. Заполнится — можно расти.`,
    pause: true,
  },
  {
    target: '[data-win="stock"]',
    title: 'Откройте склад',
    text: 'Товар закупают на складе. Нажмите «Склад».',
    done: (c) => c.win === 'stock',
    pause: true,
  },
  {
    target: '.pcard',
    inWin: true,
    title: 'Карточка товара',
    text: 'Сверху — сколько лежит на полке. «Спрос» — сколько штук берут в день. Кнопками − и + меняются цена и количество в заказе.',
    pause: true,
  },
  {
    target: '[data-tut="fill"]',
    inWin: true,
    title: 'Помощник посчитает',
    text: 'Нажмите — помощник сам впишет, сколько каждого товара взять, чтобы хватило на 2 дня. Деньги на аренду он оставит.',
    click: true,
    done: (c) => c.game.deliveries.length > c.deliveriesAtStart || hasPlayerOp(c, 'purchase'),
    pause: true,
  },
  {
    target: '[data-tut="order"]',
    inWin: true,
    title: 'Заказать',
    text: 'Внизу видна сумма заказа. Нажмите «Заказать у поставщика». Деньги спишутся, только когда примете товар.',
    done: (c) => c.game.deliveries.length > c.deliveriesAtStart || hasPlayerOp(c, 'purchase'),
    pause: true,
  },
  {
    target: '.gwin-close',
    inWin: true,
    title: 'Закройте окно',
    text: 'Пока окно открыто, время стоит. Закройте его крестиком.',
    done: (c) => c.win === null,
    pause: true,
  },
  {
    target: '.truck',
    title: 'Приехал поставщик',
    text: 'Нажмите на грузовик — товар встанет на полки, а касса оплатит поставку. Если не нажать, через час примет помощник.',
    done: (c) => !c.game.deliveries.some((d) => d.status === 'arrived'),
    waiting: 'Ждём грузовик…',
    pause: true,
  },
  {
    target: '[data-tut="play"]',
    title: 'Открываемся!',
    text: 'Нажмите ▶ — часы пойдут с 8:00 до 22:00, начнут приходить покупатели. Кнопки ×2 и ×4 ускоряют время.',
    done: (c) => c.running,
  },
  {
    target: '.customer',
    title: 'Первый покупатель',
    text: 'Время остановилось, покупатель ждёт вас. Над ним корзина: что он хочет купить. Нажмите на покупателя — продадите сразу, над кассой выскочит монетка. В обычной игре продавец обслуживает и сам, но только тех, кто дошёл до прилавка, и медленнее вас.',
    done: (c) => hasPlayerOp(c, 'sale') || hasPlayerOp(c, 'missed'),
    freeze: true,
    waiting: 'Ждём первого покупателя… Он придёт справа и встанет у прилавка, время замрёт.',
  },
  {
    target: '.ticker',
    title: 'Лента событий',
    text: 'Тут коротко всё, что случилось: продажи, поставки, расходы. Нажмите на ленту, и откроется полный журнал.',
    pause: true,
  },
  {
    target: '[data-win="auto"]',
    title: 'Роботы',
    text: 'Здесь собирают роботов, которые каждый вечер сами заказывают товар. Первый робот доступен уже в ларьке — так полки не опустеют.',
    pause: true,
  },
  {
    target: '[data-win="ops"]',
    title: 'Журнал',
    text: 'Каждая продажа, поставка и расход с поиском и фильтрами. У каждой записи видно, сколько стало в кассе и на полке.',
    pause: true,
  },
  {
    target: '[data-win="report"]',
    title: 'Отчёт',
    text: 'Сколько заработали и на что потратили. Печати «сходится» подтверждают, что касса и полки совпадают с журналом.',
    pause: true,
  },
  {
    target: '[data-win="adapt"]',
    title: 'Прогноз',
    text: 'Помощник учится: каждый вечер уточняет, сколько какого товара у вас спрашивают. Чем дольше играете, тем точнее заказы.',
    pause: true,
  },
  {
    target: '[data-win="growth"]',
    title: 'Развитие',
    text: 'Карта роста: ларёк → магазин → сеть. Показывает, что осталось сделать до следующего уровня.',
    pause: true,
  },
  {
    target: '[data-win="sim"]',
    title: 'Перемотка',
    text: 'Промотать сразу 7, 30 или 90 дней. Удобно, когда роботы настроены.',
    pause: true,
  },
  {
    target: '[data-tut="end-day"]',
    title: 'Конец дня',
    text: 'В 22:00 магазин закроется и покажет итоги дня. Можно закрыть и раньше этой кнопкой.',
    pause: true,
  },
  {
    target: '[data-tut="help"]',
    title: 'Готово!',
    text: 'Забудете, что где, — нажмите «Обучение», и я покажу ещё раз. Удачной торговли!',
    pause: true,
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

export function Tutorial({ step, index, total, onNext, onSkip, musicOn, onMusic, stage }: { step: TutStep; index: number; total: number; onNext: () => void; onSkip: () => void; musicOn: boolean; onMusic: () => void; stage: StageId }) {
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
          <button className="tut-music" onClick={onMusic} aria-pressed={musicOn} title={musicOn ? 'Выключить музыку (M)' : 'Включить музыку (M)'} aria-label="Музыка">
            <UiIcon name={musicOn ? 'music' : 'mute'} size={22} />
          </button>
        </div>
        <p>{!rect && step.waiting ? step.waiting : text}</p>
        <div className="tut-actions">
          <button className="tut-skip" onClick={onSkip}>
            Пропустить обучение
          </button>
          {needAction ? (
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
      {hole && needAction && (
        <div className="tut-hand" style={{ left: hole.x + hole.w / 2 - 10, top: hole.y + hole.h / 2 - 4 }}>
          <UiIcon name="hand" size={48} />
        </div>
      )}
    </div>
  )
}

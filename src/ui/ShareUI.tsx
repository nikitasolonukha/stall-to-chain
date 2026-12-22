import { useEffect, useState } from 'react'
import { networkValue } from '../engine/regions'
import type { GameState } from '../engine/types'
import { UiIcon } from '../game/icons'
import { toast } from '../store'
import { useDialog } from './useDialog'
import { challengeUrl, DAILY_DAYS, dailyBest, drawCard, nickname, resultOf, shareCard, todayKey, type Challenge } from './share'
import { rub } from './format'

export const AUTHOR_URL = 'https://t.me/solonflowai'

/** Окно «Поделиться»: картинка 9:16 и ссылка-вызов другу */
export function ShareModal({ game, title, onClose }: { game: GameState; title?: string; onClose: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose)
  const [img, setImg] = useState<string | null>(null)
  const [cv, setCv] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    let alive = true
    void drawCard(resultOf(game), title).then((c) => {
      if (!alive) return
      setCv(c)
      setImg(c.toDataURL('image/png'))
    })
    return () => {
      alive = false
    }
  }, [game, title])
  const link = challengeUrl({ seed: game.seed, day: game.day, value: networkValue(game), name: nickname(game), mods: game.mods })
  const invite = async () => {
    const text = `Мой магазин на ${game.day}-й день стоит ${rub(networkValue(game))}. Тот же город, те же события — обгонишь?`
    try {
      if (navigator.share) await navigator.share({ title: 'От ларька до сети', text, url: link })
      else {
        await navigator.clipboard.writeText(`${text} ${link}`)
        toast('good', 'Ссылка скопирована — отправьте её другу')
      }
    } catch {
      // отменил
    }
  }
  return (
    <div className="overlay">
      <div className="gwin share-win" role="dialog" aria-modal="true" aria-labelledby="share-title" ref={ref}>
        <header className="gwin-head">
          <UiIcon name="star" size={30} />
          <h2 id="share-title">Поделиться</h2>
          <button className="gwin-close" onClick={onClose} aria-label="Закрыть окно">
            ×
          </button>
        </header>
        <div className="gwin-body share-body">
          {img ? <img className="share-preview" src={img} alt="Карточка результата для сторис" /> : <div className="share-preview loading">Рисуем карточку…</div>}
          <div className="share-actions">
            <button className="gbtn green" disabled={!cv} onClick={() => cv && void shareCard(cv, `От ларька до сети: ${SITE_TEXT}`).then((r) => r === 'downloaded' && toast('good', 'Картинка сохранена'))}>
              Картинка для сторис
            </button>
            <button className="gbtn" onClick={() => void invite()}>
              Вызвать друга
            </button>
            <p className="small muted">По ссылке друг начнёт в том же городе с теми же событиями и увидит, обогнал ли вас к {game.day}-му дню.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
const SITE_TEXT = 'stall-to-chain.vercel.app'

/** Полоса вызова: чей результат догоняем и как идём */
export function ChallengeBar({ game, ch }: { game: GameState; ch: Challenge }) {
  const mine = networkValue(game)
  return (
    <div className="mode-bar" role="status">
      <b>Вызов от «{ch.name}»</b>
      <span>
        к {ch.day}-му дню: {rub(ch.value)} · у вас сейчас {rub(mine)} (день {game.day})
      </span>
      <a className="linkish" href="./">
        к своей игре
      </a>
    </div>
  )
}

export function DailyBar({ game, date }: { game: GameState; date: string }) {
  const best = dailyBest(date)
  return (
    <div className="mode-bar" role="status">
      <b>Испытание дня {date.split('-').reverse().slice(0, 2).join('.')}</b>
      <span>
        день {Math.min(game.day, DAILY_DAYS)} из {DAILY_DAYS}
        {best !== null ? ` · лучший результат ${rub(best)}` : ''}
      </span>
      <a className="linkish" href="./">
        к своей игре
      </a>
    </div>
  )
}

/** Итог вызова или испытания: сравнение и что дальше */
export function ModeResult({ game, title, text, onShare, onAgain, onContinue }: { game: GameState; title: string; text: string; onShare: () => void; onAgain: () => void; onContinue?: () => void }) {
  const ref = useDialog<HTMLDivElement>()
  return (
    <div className="overlay">
      <div className="gwin levelup" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="levelup-burst">
          <UiIcon name="star" size={64} />
        </div>
        <h2>{title}</h2>
        <p>{text}</p>
        <p className="small muted">Прозвище по стилю игры: {nickname(game)}</p>
        <div className="share-actions">
          <button className="gbtn green" onClick={onShare}>
            Поделиться
          </button>
          {onContinue && (
            <button className="gbtn" onClick={onContinue}>
              Играть дальше
            </button>
          )}
          <button className="gbtn" onClick={onAgain}>
            Сыграть ещё раз
          </button>
          <a className="gbtn" href="./">
            К своей игре
          </a>
        </div>
      </div>
    </div>
  )
}

/** Раздел «Поделиться и испытания» в окне «Развитие» */
export function ShareSection({ onShare }: { onShare: () => void }) {
  const date = todayKey()
  const best = dailyBest(date)
  return (
    <section className="quest share-quest">
      <h3 className="sec-title">
        <UiIcon name="star" size={26} /> Поделиться и испытания
      </h3>
      <div className="share-actions">
        <button className="gbtn green" onClick={onShare}>
          Карточка и вызов другу
        </button>
        <a className="gbtn" href="./?daily=1">
          Испытание дня: 7 дней, 5–8 минут{best !== null ? ` · ваш лучший ${rub(best)}` : ''}
        </a>
        <a className="gbtn" href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
          Написать автору
        </a>
      </div>
      <p className="small muted">Испытание дня — один и тот же старт у всех сегодня. Ваша игра при этом не трогается.</p>
    </section>
  )
}

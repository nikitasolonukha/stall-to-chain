import { useState } from 'react'
import { MAX_SIM_DAYS, simulateDays } from '../engine/engine'
import type { GameState } from '../engine/types'
import { UiIcon } from '../game/icons'
import { act } from '../store'
import { rub } from './format'

export function SimTab({ game, onDone }: { game: GameState; onDone: () => void }) {
  const [last, setLast] = useState<{ days: number; ops: number; cashBefore: number; cashAfter: number } | null>(null)
  const run = (days: number) => {
    const ops = game.ops.length
    const cashBefore = game.cash
    const r = act((g) => simulateDays(g, days))
    if (r?.ok) setLast({ days, ops: game.ops.length - ops, cashBefore, cashAfter: game.cash })
  }
  return (
    <div className="tab-body">
      <p className="lead">
        Перемотка проигрывает целые дни без анимации: покупатели приходят и обслуживаются, аренда списывается, правила автоматики заказывают товар,
        прогноз спроса учится. Так можно быстро получить большой поток операций и сверить итоги. Ваши цены и правила действуют как обычно.
      </p>
      <div className="sim-grid">
        {[1, 7, 30, 90, MAX_SIM_DAYS].map((d) => (
          <button key={d} className="sim-card" onClick={() => run(d)}>
            <UiIcon name="ff" size={34} />
            <b>{d}</b>
            <span>{d === 1 ? 'день' : d < 5 ? 'дня' : 'дней'}</span>
          </button>
        ))}
      </div>
      {game.rules.length === 0 && (
        <p className="sum-line warn">Правил автозаказа нет: при перемотке никто не будет пополнять полки, и покупатели начнут уходить ни с чем.</p>
      )}
      {last && (
        <div className="card">
          <b>Прошло {last.days} дн.</b> Создано {last.ops.toLocaleString('ru-RU')} операций. Касса: {rub(last.cashBefore)} → {rub(last.cashAfter)}.
          <div className="row-actions" style={{ marginTop: 8 }}>
            <button className="gbtn green" onClick={onDone}>
              Сверить итоги в отчёте
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

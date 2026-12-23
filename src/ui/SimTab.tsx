import { useState } from 'react'
import { MAX_SIM_DAYS, simulateDays } from '../engine/engine'
import type { GameState } from '../engine/types'
import { UiIcon } from '../game/icons'
import { act } from '../store'
import { plural, rub } from './format'
import { Advisor } from './kit'

export function SimTab({ game, onDone }: { game: GameState; onDone: () => void }) {
  const [last, setLast] = useState<{ days: number; ops: number; cashBefore: number; cashAfter: number; message: string; warnings: string[] } | null>(null)
  const run = (days: number) => {
    const ops = game.opsMade
    const msgId = game.messages.at(-1)?.id ?? 0
    const cashBefore = game.cash
    const r = act((g) => simulateDays(g, days, { stops: true }), { quiet: true, now: true })
    // предупреждения за прогон: что роботы не смогли заказать, когда касса подошла к нулю
    const warnings = [...new Set(game.messages.filter((m) => m.id > msgId && m.kind !== 'info' && m.kind !== 'good').map((m) => m.text))].slice(-5)
    if (r?.ok) setLast({ days, ops: game.opsMade - ops, cashBefore, cashAfter: game.cash, message: r.message ?? '', warnings })
  }
  return (
    <div className="tab-body">
      <Advisor id="sim" title="Машина времени">
        Нажмите на карточку — игра проиграет столько дней сразу, без анимации: покупатели придут, аренда спишется, роботы закажут товар, прогноз
        научится. Перемотка не решает за вас: она остановится, когда придёт событие с выбором, откроется рост или закончится глава.
      </Advisor>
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
          <b>{last.message.includes('остановлена') ? 'Перемотка остановилась.' : `Прошло ${last.days} дн.`}</b>
          {last.message.includes('остановлена') && <p className="sum-line">{last.message.replace(/^Прошло \d+ из \d+ дн\. — /, '')}</p>} {plural(last.ops, 'Создана', 'Создано', 'Создано')} {last.ops.toLocaleString('ru-RU')} {plural(last.ops, 'операция', 'операции', 'операций')}. Касса: {rub(last.cashBefore)} → {rub(last.cashAfter)}.
          {last.warnings.map((w) => (
            <p key={w} className={`sum-line ${w.includes('минус') ? 'bad' : 'warn'}`}>
              {w}
            </p>
          ))}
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

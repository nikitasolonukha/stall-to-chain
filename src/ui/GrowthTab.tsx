import { STAGE_INFO, STAGE_ORDER, stageRank } from '../engine/catalog'
import { openStore, openStoreChecks, upgradeChecks, upgradeToShop, type Check } from '../engine/engine'
import type { GameState } from '../engine/types'
import { act } from '../store'

export function GrowthTab({ game, onStoreOpened }: { game: GameState; onStoreOpened: (id: string) => void }) {
  const up = upgradeChecks(game)
  const open = openStoreChecks(game)
  const cur = stageRank(game.stage)

  return (
    <div className="tab-body">
      <ol className="stages">
        {STAGE_ORDER.map((s, i) => (
          <li key={s} className={i < cur ? 'done' : i === cur ? 'current' : 'next'}>
            <div className="stage-head">
              <span className="stage-num">{i + 1}</span>
              <strong>{STAGE_INFO[s].title}</strong>
              {i === cur && <span className="tag">сейчас</span>}
              {game.stageDays[s] && <span className="muted small">с дня {game.stageDays[s]}</span>}
            </div>
            <ul className="perks">
              {STAGE_INFO[s].perks.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            {s === 'shop' && game.stage === 'stall' && (
              <Conditions title="Чтобы перестроить ларёк в магазин" checks={up} action="Перестроить за 20 000 ₽" onAction={() => act((g) => upgradeToShop(g))} />
            )}
            {s === 'chain' && game.stage !== 'stall' && (
              <Conditions
                title={game.stage === 'chain' ? 'Открыть ещё одну точку' : 'Чтобы открыть вторую точку и стать сетью'}
                checks={open}
                action="Открыть точку за 45 000 ₽"
                onAction={() => {
                  const r = act((g) => openStore(g)) as ReturnType<typeof openStore> | undefined
                  if (r?.ok && r.storeId) onStoreOpened(r.storeId)
                }}
              />
            )}
          </li>
        ))}
      </ol>
      <p className="muted small">
        Зачем расти: у ларька маленький склад и мало покупателей, доход упирается в потолок. Магазин даёт больше товаров и поток, но аренда и зарплата
        съедят прибыль, если склад пустует. Сеть даёт скидку поставщика, но каждая новая точка стартует с пустым складом и своим, пока неизвестным, спросом.
      </p>
    </div>
  )
}

function Conditions({ title, checks, action, onAction }: { title: string; checks: Check[]; action: string; onAction: () => void }) {
  const ready = checks.every((c) => c.ok)
  return (
    <div className="conditions">
      <div className="small">
        <b>{title}</b>
      </div>
      <ul>
        {checks.map((c) => (
          <li key={c.label} className={c.ok ? 'ok' : 'no'}>
            <span className="mark" aria-hidden>
              {c.ok ? '✓' : '·'}
            </span>
            {c.label}: {c.current} / нужно {c.target}
          </li>
        ))}
      </ul>
      <button className="btn primary" disabled={!ready} onClick={onAction}>
        {action}
      </button>
    </div>
  )
}

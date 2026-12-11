import { STAGE_INFO, STAGE_ORDER, stageRank } from '../engine/catalog'
import { OPEN_STORE } from '../engine/catalog'
import { nextStoreName, openStore, openStoreChecks, upgradeChecks, upgradeToShop, type Check } from '../engine/engine'
import type { GameState, StageId } from '../engine/types'
import { UiIcon, type UiIconName } from '../game/icons'
import { checkRatio } from '../game/progress'
import { act } from '../store'
import { Advisor } from './kit'

const STAGE_ICON: Record<StageId, UiIconName> = { stall: 'store', shop: 'store', chain: 'chain' }

export function GrowthTab({ game, onStoreOpened }: { game: GameState; onStoreOpened: (id: string) => void }) {
  const cur = stageRank(game.stage)
  const goal =
    game.stage === 'stall'
      ? { title: 'Перестроить ларёк в магазин', checks: upgradeChecks(game), action: 'Перестроить за 20 000 ₽', run: () => act((g) => upgradeToShop(g)) }
      : {
          title:
            game.stage === 'chain'
              ? `Следующая точка: ${nextStoreName(game) ?? ''} (${game.stores.length + 1} из ${OPEN_STORE.maxStores})`
              : `Открыть вторую точку — ${nextStoreName(game)} — и стать сетью`,
          checks: openStoreChecks(game).filter((c) => !(game.stage === 'chain' && (c.label === 'Есть магазин' || c.label === 'Точек в сети'))),
          action: `Открыть ${nextStoreName(game) ?? 'точку'} за 45 000 ₽`,
          run: () => {
            const r = act((g) => openStore(g)) as ReturnType<typeof openStore> | undefined
            if (r?.ok && r.storeId) onStoreOpened(r.storeId)
          },
        }
  const ready = goal.checks.every((c) => c.ok)

  return (
    <div className="tab-body">
      <Advisor id="growth" title="Карта развития">
        Ларёк → магазин → сеть. Каждый уровень даёт больше товаров и покупателей, но и расходы выше. Внизу — что осталось сделать до следующего шага:
        когда все полосы заполнятся, загорится зелёная кнопка. Денег нужно с запасом: на ремонт и ещё на 3 дня новой аренды и зарплаты, чтобы после стройки было на что закупить товар.
      </Advisor>

      <div className="roadmap">
        {STAGE_ORDER.map((s, i) => {
          const state = i < cur ? 'done' : i === cur ? 'current' : 'locked'
          return (
            <div key={s} className={`node ${state}`}>
              <div className="node-badge">
                <UiIcon name={state === 'locked' ? 'lock' : STAGE_ICON[s]} size={46} />
                {state === 'done' && (
                  <span className="node-check">
                    <UiIcon name="check" size={24} />
                  </span>
                )}
              </div>
              <b className="node-title">{STAGE_INFO[s].title}</b>
              <span className="small muted">{state === 'current' ? 'вы здесь' : state === 'done' ? `пройден, с дня ${game.stageDays[s]}` : 'впереди'}</span>
              <ul className="perks">
                {STAGE_INFO[s].perks.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>

      {game.stores.length > 1 && (
        <section className="store-list">
          <h3 className="sec-title">
            <UiIcon name="chain" size={26} /> Точки сети: {game.stores.length} из {OPEN_STORE.maxStores}
          </h3>
          <ul>
            {game.stores.map((s, i) => (
              <li key={s.id}>
                <span className="chip-num">{i + 1}</span>
                <b>{s.name}</b>
                <span className="small muted">с дня {s.openedDay}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {game.stage === 'chain' && !nextStoreName(game) ? (
        <section className="quest ready">
          <h3 className="sec-title">
            <UiIcon name="star" size={26} /> Сеть собрана
          </h3>
          <p>Открыты все {OPEN_STORE.maxStores} точки. Дальше — держать полки полными, настраивать роботов и цены, чтобы каждая точка приносила прибыль.</p>
        </section>
      ) : (
      <section className={`quest ${ready ? 'ready' : ''}`}>
        <h3 className="sec-title">
          <UiIcon name="flag" size={26} /> {goal.title}
        </h3>
        <div className="quest-list">
          {goal.checks.map((c) => (
            <Condition key={c.label} c={c} />
          ))}
        </div>
        <button className="gbtn green big" disabled={!ready} onClick={goal.run}>
          {goal.action}
        </button>
      </section>
      )}

      <p className="muted small">
        Зачем расти: у ларька маленький склад и мало покупателей, доход упирается в потолок. Магазин даёт больше товаров и поток, но аренда и зарплата
        съедят прибыль, если склад пустует. Сеть даёт скидку поставщика, а каждая новая точка открывается со стартовым завозом на 2 дня по прогнозу; дальше её склад нужно пополнять, а спрос у неё свой и поначалу неизвестный.
      </p>
    </div>
  )
}

function Condition({ c }: { c: Check }) {
  const pct = Math.round(checkRatio(c) * 100)
  return (
    <div className={`cond ${c.ok ? 'ok' : ''}`}>
      <UiIcon name={c.ok ? 'check' : 'star'} size={28} />
      <div className="cond-body">
        <div className="cond-head">
          <b>{c.label}</b>
          <span className="small">
            {c.current} / нужно {c.target}
          </span>
        </div>
        <span className="cond-bar">
          <span style={{ width: `${pct}%` }} />
        </span>
      </div>
    </div>
  )
}

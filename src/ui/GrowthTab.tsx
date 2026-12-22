import { ShareSection } from './ShareUI'
import { StoreGrowthSection, TreeSection } from './ProgressUI'
import { useState } from 'react'
import { DISTRICTS, KIND_CONFIG, STAGE_INFO, STAGE_ORDER, stageRank } from '../engine/catalog'
import { extraDistrictSlot, maxStores, storeCost } from '../engine/city'
import { nextStoreName, openStore, openStoreChecks, storeSites, upgradeChecks, upgradeToShop, type Check } from '../engine/engine'
import type { DistrictId, GameState, StageId } from '../engine/types'
import { num, rub } from './format'
import { UiIcon, type UiIconName } from '../game/icons'
import { checkRatio } from '../game/progress'
import { act } from '../store'
import { Advisor } from './kit'
import { ChapterSection, CitySection, DecisionsList, PathSection, RegionSection, RivalSection } from './CampaignUI'

const STAGE_ICON: Record<StageId, UiIconName> = { stall: 'store', shop: 'store', chain: 'chain' }

export function GrowthTab({ game, storeId, onStoreOpened, onShare }: { game: GameState; storeId: string; onStoreOpened: (id: string) => void; onShare: () => void }) {
  const cur = stageRank(game.stage)
  // последнее место главы 3 — только в новом районе: участки там, где уже есть точки, не предлагаем
  const lastSlot = extraDistrictSlot(game) && game.stores.length + 1 >= maxStores(game)
  const sites = storeSites(game).filter((d) => !lastSlot || !game.stores.some((s) => (s.district ?? 'yard') === d))
  const [pickedSite, setSite] = useState<DistrictId>('yard')
  const site = sites.includes(pickedSite) ? pickedSite : sites[0]
  const goal =
    game.stage === 'stall'
      ? { title: 'Перестроить ларёк в магазин', checks: upgradeChecks(game), action: 'Перестроить за 20 000 ₽', run: () => act((g) => upgradeToShop(g)) }
      : {
          title:
            game.stage === 'chain'
              ? `Следующая точка: ${nextStoreName(game, site) ?? ''} (${game.stores.length + 1} из ${maxStores(game)})`
              : `Открыть вторую точку — ${nextStoreName(game, site)} — и стать сетью`,
          checks: openStoreChecks(game).filter((c) => !(game.stage === 'chain' && (c.label === 'Есть магазин' || c.label === 'Точек в сети'))),
          action: `Открыть ${nextStoreName(game, site) ?? 'точку'} за ${num(storeCost(game))} ₽`,
          run: () => {
            const r = act((g) => openStore(g, site)) as ReturnType<typeof openStore> | undefined
            if (r?.ok && r.storeId) onStoreOpened(r.storeId)
          },
        }
  const ready = goal.checks.every((c) => c.ok)

  return (
    <div className="tab-body">
      <Advisor id="growth" title="Карта развития">
        Сверху — глава: что сделать, чтобы пройти её, цель дня и недели за звёзды. Ниже карта: ларёк → магазин → сеть. Каждый уровень даёт больше товаров и покупателей, но и расходы выше. Внизу — что осталось сделать до следующего шага:
        когда все полосы заполнятся, загорится зелёная кнопка. Денег нужно с запасом: на ремонт и ещё на 3 дня новой аренды и зарплаты, чтобы после стройки было на что закупить товар.
      </Advisor>

      <ChapterSection game={game} />
      <StoreGrowthSection game={game} storeId={storeId} />
      <TreeSection game={game} storeId={storeId} />
      <RivalSection game={game} />
      <RegionSection game={game} />
      <PathSection game={game} />
      <CitySection game={game} />
      <ShareSection onShare={onShare} />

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
            <UiIcon name="chain" size={26} /> Точки сети: {game.stores.length} из {maxStores(game)}
          </h3>
          <ul>
            {game.stores.map((s, i) => (
              <li key={s.id}>
                <span className="chip-num">{i + 1}</span>
                <b>{s.name}</b>
                <span className="small muted">
                  {DISTRICTS[s.district ?? 'yard'].title.toLowerCase()} · с дня {s.openedDay}
                </span>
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
          <p>Открыты все {maxStores(game)} {maxStores(game) < 5 ? 'точки района' : 'точек'}. Дальше — держать полки полными, настраивать роботов и цены, чтобы каждая точка приносила прибыль.</p>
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
        {lastSlot && <p className="small">Все точки в одном районе, а глава просит второй: последнее место — только в новом районе.</p>}
        {game.stage !== 'stall' && <SitePicker sites={sites} value={site} onChange={setSite} />}
        <button className="gbtn green big" disabled={!ready} onClick={goal.run}>
          {goal.action}
        </button>
      </section>
      )}

      <DecisionsList game={game} />

      <p className="muted small">
        Зачем расти: у ларька маленький склад и мало покупателей, доход упирается в потолок. Магазин даёт больше товаров и поток, но аренда и зарплата
        съедят прибыль, если склад пустует. Сеть даёт скидку поставщика, а каждая новая точка открывается со стартовым завозом на 2 дня по прогнозу; дальше её склад нужно пополнять, а спрос у неё свой и поначалу неизвестный.
      </p>
    </div>
  )
}

/** Три участка для новой точки: район меняет поток, аренду, спрос по категориям и выходные */
function SitePicker({ sites, value, onChange }: { sites: DistrictId[]; value: DistrictId; onChange: (d: DistrictId) => void }) {
  const mark = (k: number) => (k >= 1.15 ? 'up' : k <= 0.85 ? 'down' : '')
  return (
    <div className="sites" role="radiogroup" aria-label="Участок для новой точки">
      {sites.map((id) => {
        const d = DISTRICTS[id]
        const strong = Object.entries(d.cats).filter(([, k]) => k >= 1.2).map(([c]) => c)
        const weak = Object.entries(d.cats).filter(([, k]) => k <= 0.8).map(([c]) => c)
        return (
          <button key={id} role="radio" aria-checked={value === id} className={`site ${value === id ? 'on' : ''}`} onClick={() => onChange(id)}>
            <b className="site-title">{d.title}</b>
            <span className="site-text">{d.text}</span>
            <span className="site-stats">
              <span className={mark(d.traffic)}>поток ×{num(d.traffic, 2)}</span>
              <span className={mark(2 - d.rent)}>аренда {rub(Math.round(KIND_CONFIG.shop.rent * d.rent))}</span>
              <span className={mark(d.weekend / 1.25)}>выходные ×{num(d.weekend, 2)}</span>
              <span className={mark(2 - d.elastic)}>к цене {d.elastic < 0.95 ? 'спокойны' : d.elastic > 1.05 ? 'чувствительны' : 'как обычно'}</span>
            </span>
            {(strong.length > 0 || weak.length > 0) && (
              <span className="site-cats">
                {strong.length > 0 && <span className="up">берут: {strong.join(', ').toLowerCase()}</span>}
                {weak.length > 0 && <span className="down">слабо: {weak.join(', ').toLowerCase()}</span>}
              </span>
            )}
          </button>
        )
      })}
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

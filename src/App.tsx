import { ls } from './ls'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { STAGE_INFO } from './engine/catalog'
import { WEEKDAYS, acceptDelivery, availableCash, deposit, endDay, fixedCosts, loanInterest, loanLimit, repayLoan, reserved, serveCustomer, takeLoan, weekdayIndex, withdraw } from './engine/engine'
import { LOAN_RATE, RESERVE_DAYS, stageRank } from './engine/catalog'
import type { Customer, Delivery, GameState, OpSource, StageId } from './engine/types'
import { UiIcon, type UiIconName } from './game/icons'
import { daySummary, stageProgress, tickCard, type DaySummary } from './game/progress'
import { music } from './game/music'
import { play, setSfx } from './game/sfx'
import { Confetti, FlyCoins, type Coin } from './game/Celebrate'
import { TUTORIAL, Tutorial } from './game/Tutorial'
import { DAY_END, DAY_START, WALK_MS, World, type Leaving } from './game/World'
import { useDialog } from './ui/useDialog'
import { act, loadGame, newGame, selectSlot, takeOverTab, toast, useGame } from './store'
import { ChallengeBar, DailyBar, ModeResult, ShareModal } from './ui/ShareUI'
import { OwnerStrip, ProgressTab } from './ui/ProgressUI'
import { levelInfo, REWARDS } from './engine/progress'
import { hintTomorrow } from './engine/tree'
import { storyDue } from './engine/story'
import { StoryModal } from './ui/StoryUI'
import { PRODUCT_BY_ID } from './engine/catalog'
import { MODS } from './ui/CampaignUI'
import { DAILY_DAYS, dailySeed, decodeChallenge, saveDailyBest, todayKey } from './ui/share'
import { networkValue } from './engine/regions'
import { AdaptationTab } from './ui/AdaptationTab'
import { AutomationTab } from './ui/AutomationTab'
import { describeOp, num, rub } from './ui/format'
import { GrowthTab } from './ui/GrowthTab'
import { OpsTab, opIcon } from './ui/OpsTab'
import { ProductsTab } from './ui/ProductsTab'
import { ReportTab } from './ui/ReportTab'
import { SimTab } from './ui/SimTab'
import { ackChapters } from './engine/campaign'
import { dayVerdict, stuckAdvice, type StuckAdvice } from './engine/advice'
import { setStorePriceLevel } from './engine/rival'
import { robotsExtraDay } from './engine/city'
import { ChapterModal, EventModal, GoalPill, WelcomeModal, chapterProgress } from './ui/CampaignUI'

type WinId = 'stock' | 'auto' | 'ops' | 'report' | 'adapt' | 'growth' | 'sim' | 'progress'
const DOCK: { id: WinId; label: string; short?: string; icon: UiIconName; title: string }[] = [
  { id: 'stock', label: 'Склад', icon: 'box', title: 'Склад, закупки и цены' },
  { id: 'auto', label: 'Роботы', icon: 'robot', title: 'Роботы: правила автозаказа' },
  { id: 'ops', label: 'Журнал', icon: 'book', title: 'Журнал операций' },
  { id: 'report', label: 'Отчёт', icon: 'chart', title: 'Отчёт и сверка' },
  { id: 'adapt', label: 'Прогноз', icon: 'brain', title: 'Адаптация: прогноз спроса' },
  { id: 'growth', label: 'Развитие', icon: 'flag', title: 'Развитие бизнеса' },
  { id: 'sim', label: 'Перемотка', short: 'Вперёд', icon: 'ff', title: 'Перемотка: много дней сразу' },
]

/** Игровых минут за реальную секунду на скорости ×1: день 8:00–22:00 (840 мин) длится 2 минуты */
/** Большая цель — всегда видна рядом с этапом: цель дня — на пару минут, глава — на сессию */
function bigGoal(g: GameState): string {
  const ch = g.campaign.chapter
  if (ch > 7) return g.mods?.plus ? 'новая игра+' : 'свободная игра'
  if (ch <= 3) return 'сеть района'
  if (ch <= 5) return 'сеть города'
  if (ch === 6) return 'свой путь'
  return 'три города'
}

/** Окно «Прогресс» открывается с полосы уровня, а не из дока */
const PROGRESS_WIN = { id: 'progress' as WinId, label: 'Прогресс', icon: 'star' as UiIconName, title: 'Прогресс владельца' }

const MIN_PER_SEC = 8.4 // день 8:00–22:00 — 100 с на ×1, 50 с на ×2, 25 с на ×4
/** Сколько игровых минут продавец тратит на одного покупателя */
const SERVICE_MIN = { stall: 11, shop: 4.5 }
/** Через сколько игровых минут помощник сам принимает приехавшую поставку */
const AUTO_ACCEPT_MIN = 60
/** Отметка в браузере, что обучение пройдено или пропущено */
const TUT_KEY = 'stall-to-chain:tutorial'
const MUSIC_KEY = 'stall-to-chain:music'

// Доля покупателей, пришедших к моменту t (0…1) дня: пики в обед и вечером
const ARRIVAL_CDF = (() => {
  const n = 200
  const w = Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n
    return 1 + 1.2 * Math.exp(-(((t - 0.32) / 0.07) ** 2)) + 1.5 * Math.exp(-(((t - 0.72) / 0.08) ** 2))
  })
  const total = w.reduce((a, b) => a + b, 0)
  let accum = 0
  return [0, ...w.map((x) => (accum += x) / total)]
})()
function arrivalShare(t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  const x = t * (ARRIVAL_CDF.length - 1)
  const i = Math.floor(x)
  return ARRIVAL_CDF[i] + (ARRIVAL_CDF[i + 1] - ARRIVAL_CDF[i]) * (x - i)
}

// Какая игра открыта: своя, вызов друга (?c=…) или испытание дня (?daily=1). Код из ссылки — чужие данные.
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')
const CHALLENGE = decodeChallenge(params.get('c'))
const BAD_LINK = params.has('c') && !CHALLENGE
const DAILY = !CHALLENGE && params.has('daily') ? todayKey() : null
if (CHALLENGE) selectSlot('challenge', { seed: CHALLENGE.seed, mods: CHALLENGE.mods })
else if (DAILY) selectSlot('daily', { seed: dailySeed(DAILY) })

export default function App() {
  const { game, rev, toasts, saveState, loaded, stale } = useGame()
  // после «Да/Нет» в «Заново» кнопки дока сдвигаются: второй клик двойного нажатия не должен попасть в соседнюю кнопку
  const dockLock = useRef(0)
  // второй тап двойного касания по кнопке итогов дня не должен попасть в кнопку меню под ней
  const tapLock = useRef({ t: 0, x: -999, y: -999 })
  const lastPointer = useRef({ x: -999, y: -999 })
  useEffect(() => {
    const on = (e: PointerEvent) => (lastPointer.current = { x: e.clientX, y: e.clientY })
    window.addEventListener('pointerdown', on, true)
    return () => window.removeEventListener('pointerdown', on, true)
  }, [])
  const lockTap = () => (tapLock.current = { t: performance.now(), ...lastPointer.current })
  const tapThrough = (e: { clientX: number; clientY: number }) =>
    performance.now() - tapLock.current.t < 400 && Math.hypot(e.clientX - tapLock.current.x, e.clientY - tapLock.current.y) < 40
  const [storeId, setStoreId] = useState('s1')
  const [win, setWin] = useState<WinId | null>(() => (new URLSearchParams(location.search).get('win') as WinId) || null)
  // системная «Назад» на телефоне закрывает окно, а не уводит из игры: открытое окно — запись в истории
  useEffect(() => {
    const st = history.state as { gw?: number } | null
    if (win && !st?.gw) history.pushState({ ...(st ?? {}), gw: 1 }, '')
    else if (!win && st?.gw) history.back()
  }, [win])
  useEffect(() => {
    const onPop = () => {
      if (!(history.state as { gw?: number } | null)?.gw) setWin(null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const [running, setRunning] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [minute, setMinute] = useState(DAY_START)
  const [leaving, setLeaving] = useState<Leaving[]>([])
  const [summary, setSummary] = useState<DaySummary | null>(null)
  const [stuckHidden, setStuckHidden] = useState(0)
  const [share, setShare] = useState(false)
  const [modeSeen, setModeSeen] = useState(false)
  const [coins, setCoins] = useState<Coin[]>([])
  const [burst, setBurst] = useState(0)
  const [bump, setBump] = useState(false)
  const coinId = useRef(1)
  const lastTap = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const onDown = (e: PointerEvent) => (lastTap.current = { x: e.clientX, y: e.clientY })
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [])
  /** монета из точки нажатия в кассу */
  const flyCoin = useCallback(() => {
    const from = lastTap.current
    const to = document.querySelector('[data-tut="cash"]')?.getBoundingClientRect()
    if (!from || !to) return
    const c = { id: coinId.current++, x: from.x, y: from.y, dx: to.x + 28 - from.x, dy: to.y + to.height / 2 - from.y }
    setCoins((l) => [...l.slice(-6), c])
    setTimeout(() => {
      setCoins((l) => l.filter((x) => x.id !== c.id))
      setBump(true)
      setTimeout(() => setBump(false), 360)
    }, 700)
  }, [])
  const [levelUp, setLevelUp] = useState<StageId | null>(null)
  const [wallet, setWallet] = useState<MoneyTab | null>(null)
  const [confirmNew, setConfirmNew] = useState(false)
  const [musicOn, setMusicOn] = useState(() => ls.getItem(MUSIC_KEY) !== 'off')
  useEffect(() => {
    ls.setItem(MUSIC_KEY, musicOn ? 'on' : 'off')
    setSfx(musicOn)
    if (!musicOn) {
      music.stop()
      return
    }
    // браузер включает звук только после первого касания страницы
    const go = () => music.start()
    go()
    window.addEventListener('pointerdown', go)
    window.addEventListener('keydown', go)
    return () => {
      window.removeEventListener('pointerdown', go)
      window.removeEventListener('keydown', go)
    }
  }, [musicOn])
  // клавиша M включает и выключает музыку откуда угодно, кроме полей ввода
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') && !(e.target instanceof HTMLInputElement) && !e.ctrlKey && !e.metaKey && !e.altKey) setMusicOn((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const [tut, setTut] = useState<number | null>(null)
  const tutChecked = useRef(false)
  // «решу позже»: событие прячется до конца дня (вечером выберется вариант по умолчанию)
  const [laterUid, setLaterUid] = useState<number | null>(null)
  const [welcome, setWelcome] = useState(false)

  const clockDay = useRef(0)
  const startLens = useRef<Record<string, number>>({})
  const acc = useRef<Record<string, number>>({})
  const seen = useRef<Record<number, number>>({})
  const minuteRef = useRef(minute)
  minuteRef.current = minute
  const prevStage = useRef<StageId | null>(null)
  const prevStores = useRef(0)
  const prevStars = useRef<number | null>(null)
  const prevLevel = useRef<number | null>(null)
  const leaveKey = useRef(1)

  useEffect(() => {
    loadGame()
  }, [])

  // Новый день (после закрытия или перемотки) — часы снова на 8:00.
  // Сразу после загрузки — время и скорость, на которых игрок остановился; игра при этом на паузе.
  const arrivedAt = useRef<Record<string, number>>({})
  if (loaded && clockDay.current !== game.day) {
    const restored = clockDay.current === 0 ? readClock(game) : null
    clockDay.current = game.day
    startLens.current = {}
    acc.current = {}
    seen.current = {}
    // покупатели, которых обслужил «Закрыть день» или перемотка, иначе копились бы тут всю игру
    arrivedAt.current = {}
    if (restored) {
      if (minute !== restored.minute) setMinute(restored.minute)
      if (speed !== restored.speed) setSpeed(restored.speed)
    } else if (minute !== DAY_START) setMinute(DAY_START)
  }
  useEffect(() => {
    if (loaded && clockDay.current === game.day) writeClock(game, minute, speed)
  }, [loaded, game, game.day, minute, speed])

  useEffect(() => {
    if (!loaded) return
    // окно «Новый уровень» только при росте: после «Заново» этап становится ниже, и праздновать нечего
    if (prevStage.current && stageRank(game.stage) > stageRank(prevStage.current)) {
      setLevelUp(game.stage)
      setWin(null)
      play('fanfare')
      setBurst((b) => b + 1)
    }
    prevStage.current = game.stage
    // новая точка сети (кроме первого перехода, у него своё окно) и новая звезда — праздник и звук
    if (prevStores.current && game.stores.length > prevStores.current && game.stage === 'chain' && game.stores.length > 2) {
      play('fanfare')
      setBurst((b) => b + 1)
    }
    prevStores.current = game.stores.length
    if (prevStars.current !== null && game.campaign.stars > prevStars.current) play('star')
    prevStars.current = game.campaign.stars
    // новый уровень владельца: короткий праздник без окна — игра не останавливается
    const lv = levelInfo(game).level
    if (prevLevel.current !== null && lv > prevLevel.current) {
      const r = REWARDS[lv]
      play('level')
      setBurst((b) => b + 1)
      toast('good', `Уровень ${lv}! ${r.title}. ${r.text}`)
    }
    prevLevel.current = lv
  }, [loaded, game.stage, rev])

  // Новичку обучение включается само; кто прошёл или пропустил — больше не видит
  useEffect(() => {
    if (!loaded || tutChecked.current) return
    tutChecked.current = true
    if (ls.getItem(TUT_KEY) !== 'done' && game.day === 1 && game.ops.length === 0) setTut(0)
    // вернулся к начатой игре: показываем, что было, что важно сейчас и ближайшую цель
    else if (game.day >= 2) setWelcome(true)
  }, [loaded, game])
  const endTutorial = useCallback(() => {
    ls.setItem(TUT_KEY, 'done')
    setTut(null)
  }, [])
  const nextTut = useCallback(() => setTut((t) => (t === null ? null : t + 1)), [])
  // точка отсчёта шага: при повторном обучении старые продажи и поставки не засчитываются
  const tutBase = useRef({ ops: 0, deliveries: 0 })
  useEffect(() => {
    tutBase.current = { ops: gameRef.current.opsMade, deliveries: gameRef.current.deliveries.length }
  }, [tut])
  useEffect(() => {
    if (tut === null) return
    if (tut >= TUTORIAL.length) return endTutorial()
    const step = TUTORIAL[tut]
    if (step.done?.({ game, win, running, opsAtStart: tutBase.current.ops, deliveriesAtStart: tutBase.current.deliveries })) nextTut()
  }, [tut, rev, win, running, game, endTutorial, nextTut])
  const tutStep = tut !== null && tut < TUTORIAL.length ? TUTORIAL[tut] : null

  const store = game.stores.find((s) => s.id === storeId) ?? game.stores[0]
  const storeIndex = game.stores.indexOf(store)

  /** Сколько покупателей уже пришло и ждёт в точке к текущему времени */
  const waitingCount = useCallback(
    (g: GameState, sid: string, m: number) => {
      const st = g.stores.find((s) => s.id === sid)!
      if (startLens.current[sid] === undefined) startLens.current[sid] = st.queue.length
      const total = startLens.current[sid]
      const served = total - st.queue.length
      const arrived = Math.ceil(total * arrivalShare((m - DAY_START) / (DAY_END - DAY_START)))
      return Math.max(0, Math.min(st.queue.length, arrived - served))
    },
    [],
  )

  const serve = useCallback((sid: string, c: Customer, source: OpSource) => {
    act((g) => serveCustomer(g, sid, c.id, source), { quiet: true, now: source === 'player' })
    delete arrivedAt.current[c.id]
    const g = gameRef.current
    const op = g.ops[g.ops.length - 1]
    if (sid !== storeRef.current) return
    const item: Leaving = { key: leaveKey.current++, customer: c, happy: op.type === 'sale', amount: op.amount, missed: (op.missed ?? []).map((m) => m.productId) }
    if (source === 'player') {
      if (op.type === 'sale') {
        play('coin')
        flyCoin()
      } else play('sad')
    }
    setLeaving((l) => [...l.slice(-5), item])
    setTimeout(() => setLeaving((l) => l.filter((x) => x.key !== item.key)), 1700)
  }, [flyCoin])
  const gameRef = useRef(game)
  /** когда покупатель появился на улице (настоящее время), чтобы дать ему дойти */
  gameRef.current = game
  const storeRef = useRef(store.id)
  storeRef.current = store.id

  // повторные клики в той же задаче (скрипт, залипшая кнопка) не закрывают по дню на каждый
  const closing = useRef(0)
  const finishDay = useCallback(() => {
    const g = gameRef.current
    const day = g.day
    if (performance.now() - closing.current < 400) return
    closing.current = performance.now()
    setRunning(false)
    act((x) => endDay(x, 'sim'), { quiet: true, now: true })
    setSummary(daySummary(gameRef.current, day))
  }, [])

  // Игровой цикл: время, приход покупателей, работа продавца
  // в обучении первый покупатель замирает у прилавка, пока игрок на него не нажмёт
  const tutFreeze = !!tutStep?.freeze && loaded && waitingCount(game, store.id, minute) > 0
  // событие с выбором и «глава пройдена» показываются, когда не открыто другое окно
  const pendingEv = game.campaign.events.find((e) => e.uid !== laterUid) ?? null
  // вызов и испытание дня: итог, когда дошли до нужного дня
  const modeOver = loaded && ((CHALLENGE && game.day >= CHALLENGE.day) || (DAILY && game.day > DAILY_DAYS))
  const modeDone =
    modeOver && !summary && !modeSeen
      ? CHALLENGE
        ? networkValue(game) >= CHALLENGE.value
          ? { title: `Вы обогнали «${CHALLENGE.name}»!`, text: `К ${CHALLENGE.day}-му дню у вас ${rub(networkValue(game))}, у друга было ${rub(CHALLENGE.value)}.` }
          : { title: `«${CHALLENGE.name}» пока впереди`, text: `К ${CHALLENGE.day}-му дню у вас ${rub(networkValue(game))}, у друга было ${rub(CHALLENGE.value)}. Тот же город — попробуйте другой путь.` }
        : { title: 'Испытание дня пройдено', text: `7 дней позади. Стоимость вашей сети — ${rub(networkValue(game))}. Завтра будет новый старт.` }
      : null
  useEffect(() => {
    if (!modeOver) return
    if (DAILY) {
      saveDailyBest(DAILY, Math.round(networkValue(gameRef.current)))
      setRunning(false)
    }
  }, [modeOver])
  useEffect(() => {
    if (loaded && BAD_LINK) toast('bad', 'Ссылка-вызов повреждена — открыта ваша игра')
  }, [loaded])
  const calm = !win && !summary && !levelUp && !welcome && !wallet && !tutStep && !modeDone && !share
  const showEvent = calm && !!pendingEv
  const chapterDone = game.campaign.justFinished[0] ?? null
  const showChapter = calm && !showEvent && chapterDone !== null
  // сцена сюжета — когда нет события и окна главы; в испытании дня сюжета нет
  // сцена — в середине дня: утром решение по событию, днём разговор, вечером итоги
  const scene = loaded && !DAILY && (minute >= 14 * 60 || (game.campaign.story?.lastDay ?? 0) < game.day - 2) ? storyDue(game) : null
  const showStory = calm && !showEvent && !showChapter && !tutStep && !!scene
  // любое окно, включая копилку, ставит день на паузу: деньги считают спокойно, касса не меняется под руками
  const paused = !running || win !== null || wallet !== null || summary !== null || levelUp !== null || !!tutStep?.pause || tutFreeze || welcome || showEvent || showChapter || showStory || !!modeDone || share || !!(DAILY && game.day > DAILY_DAYS)
  useEffect(() => {
    if (paused || !loaded) return
    const id = setInterval(() => {
      const g = gameRef.current
      const dm = (MIN_PER_SEC * speed) / 10
      const m = Math.min(DAY_END, minuteRef.current + dm)
      // Поставку, которую игрок не принял за час, принимает помощник
      for (const d of [...g.deliveries]) {
        if (d.status !== 'arrived') continue
        seen.current[d.id] ??= m
        if (m - seen.current[d.id] >= AUTO_ACCEPT_MIN) act((x) => acceptDelivery(x, d.id, 'sim'), { quiet: true, now: false })
      }
      for (const st of g.stores) {
        const svc = SERVICE_MIN[st.kind]
        acc.current[st.id] = (acc.current[st.id] ?? 0) + dm
        let w = waitingCount(g, st.id, m)
        if (w === 0) acc.current[st.id] = Math.min(acc.current[st.id], svc)
        // продавец обслуживает только того, кто уже дошёл до прилавка
        const now = performance.now()
        for (let i = 0; i < w; i++) arrivedAt.current[st.queue[i].id] ??= now
        while (w > 0 && acc.current[st.id] >= svc) {
          // после каждой продажи состояние новое: берём текущую очередь, а не снимок начала шага
          const first = gameRef.current.stores.find((x) => x.id === st.id)!.queue[0]
          const since = arrivedAt.current[first.id] ?? now
          if ((now - since) * speed < WALK_MS) {
            acc.current[st.id] = Math.min(acc.current[st.id], svc)
            break
          }
          acc.current[st.id] -= svc
          serve(st.id, first, 'sim')
          w--
        }
      }
      setMinute(m)
      if (m >= DAY_END) finishDay()
    }, 100)
    return () => clearInterval(id)
  }, [paused, loaded, speed, serve, finishDay, waitingCount])

  const waiting = useMemo(() => (loaded ? store.queue.slice(0, waitingCount(game, store.id, minute)) : []), [loaded, store, minute, rev, waitingCount, game]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!loaded) return <div className="loading">Загружаем сохранение…</div>

  const progress = stageProgress(game)
  const chapter = chapterProgress(game)
  const res = reserved(game)
  const hh = Math.floor(minute / 60)
  const mm = String(Math.floor(minute % 60)).padStart(2, '0')
  const night = minute > DAY_START + (DAY_END - DAY_START) * 0.85
  const hasStock = Object.values(store.stock).some((q) => q > 0)
  const storeDeliveries = game.deliveries.filter((d) => d.storeId === store.id)
  const arrived = storeDeliveries.some((d) => d.status === 'arrived')
  const playerSold = game.ops.some((o) => o.type === 'sale' && o.source === 'player')

  // Подсказка новичку: одна, самая важная на сейчас
  let coach: { text: string; target: 'stock' | 'truck' | 'customer' | 'play' | 'auto' | 'growth' | 'money'; tone?: 'bad' } | null = null
  const fixed = fixedCosts(game)
  const free = availableCash(game)
  if (game.cash < 0)
    coach = { text: `Касса в минусе: новые заказы не пройдут, а аренда и зарплата (${rub(fixed)} в день) списываются дальше. Нажмите на копилку — вложите свои деньги или возьмите кредит.`, target: 'money', tone: 'bad' }
  else if (free < fixed && game.day > 1)
    coach = { text: `Денег меньше, чем на день аренды и зарплаты (${rub(fixed)}). Продайте остатки, снизьте закупки или пополните кассу через копилку.`, target: 'money', tone: 'bad' }
  else if (!hasStock && storeDeliveries.length === 0) coach = { text: 'Полки пустые. Откройте «Склад» и закажите товар у поставщика.', target: 'stock' }
  else if (arrived) coach = { text: 'Приехал поставщик! Нажмите на грузовик — товар встанет на полки, деньги спишутся. Через час помощник примет сам.', target: 'truck' }
  else if (!running && !playerSold) coach = { text: 'Нажмите ▶ — начнётся день, придут покупатели.', target: 'play' }
  else if (waiting.length > 0 && !playerSold) coach = { text: 'Нажмите на покупателя, чтобы продать ему корзину. Помощник тоже обслуживает, но медленнее.', target: 'customer' }
  else if (progress.ready && game.stage !== 'chain') coach = { text: `Можно расти: «${progress.next}». Откройте «Развитие».`, target: 'growth' }
  else if (game.stores.length > 1 && !game.rules.some((r) => r.enabled && (r.storeId === '*' || r.storeId === store.id)))
    coach = { text: `В «${store.name}» нет робота-закупщика: стартовый завоз кончится за пару дней. В «Роботах» выберите «Вся сеть», и правило будет пополнять все точки.`, target: 'auto' }
  else if (game.rules.length === 0 && game.day >= 2) coach = { text: 'Совет: в «Роботах» настройте автозаказ, чтобы полки не пустели.', target: 'auto' }

  // застрял на два дня: причина и два выхода; карточку можно закрыть до завтра
  const stuck = !coach && calm && game.day !== stuckHidden ? stuckAdvice(game) : null
  const stuckExit = (id: StuckAdvice['exits'][number]['id']) => {
    setStuckHidden(game.day)
    if (id === 'prices100') act((g) => {
      for (const st of g.stores) setStorePriceLevel(g, st.id, 1)
      return { ok: true, message: 'Цены во всех точках — 100% от рекомендованных, с завтра покупателей станет больше' }
    })
    else if (id === 'robots') {
      if (game.rules.some((r) => r.enabled)) act((g) => robotsExtraDay(g))
      else setWin('auto')
    } else if (id === 'stock') setWin('stock')
    else if (id === 'loan') setWallet('loan')
    else setWin('growth')
  }

  const ticker = game.ops.filter((o) => o.storeId === store.id || o.storeId === null).slice(-4).reverse()
  const storeName = (id: string | null) => (id ? (game.stores.find((s) => s.id === id)?.name ?? id) : 'компания')
  const winDef = [...DOCK, PROGRESS_WIN].find((d) => d.id === win)

  return (
    <div className={`game ${paused ? 'is-paused' : ''}`}>
      {/* ───── верхний HUD ───── */}
      <header className="hud">
        <button className={`hud-card level ${progress.ready ? 'ready' : ''}`} onClick={() => setWin('growth')} title="Развитие бизнеса" data-tut="level">
          <UiIcon name="store" size={30} />
          <span className="level-text">
            <span className="level-row">
              <span className="level-name">{STAGE_INFO[game.stage].title}</span> <small className="big-goal">→ {bigGoal(game)}</small>
            </span>
            <span className="level-bar">
              <span style={{ width: `${progress.ready ? 100 : chapter.pct}%` }} />
            </span>
            <span className="level-sub">
              {progress.ready && !progress.done ? `можно: ${progress.next}` : chapter.done ? `★ ${game.campaign.stars} · все главы` : `глава ${chapter.n} · ${chapter.pct}% · ★ ${game.campaign.stars}`}
            </span>
          </span>
        </button>

        <div className="hud-card clock">
          <UiIcon name={night ? 'moon' : 'sun'} size={28} />
          <div className="clock-text">
            <span className="clock-time">
              {hh}:{mm}
            </span>
            <span className="clock-day">
              День {game.day} · {WEEKDAYS[weekdayIndex(game.day)]}
            </span>
          </div>
          <div className="clock-buttons">
            <button className={`round ${coach?.target === 'play' ? 'pulse' : ''}`} data-tut="play" onClick={() => setRunning(!running)} aria-label={running ? 'Пауза' : 'Играть'} title={running ? 'Пауза' : 'Играть'}>
              <UiIcon name={running ? 'pause' : 'play'} size={22} />
            </button>
            {[1, 2, 4].map((s) => (
              <button key={s} className={`speed ${speed === s ? 'on' : ''}`} onClick={() => setSpeed(s)} aria-label={`Скорость ×${s}`} aria-pressed={speed === s}>
                ×{s}
              </button>
            ))}
            <button className="speed end" data-tut="end-day" onClick={finishDay} title="Закрыть день: оставшихся покупателей обслужит помощник" aria-label="Закрыть день">
              <UiIcon name="moon" size={18} />
              <span className="end-text">Закрыть день</span>
            </button>
          </div>
        </div>

        <div className="hud-money">
          <div data-tut="cash" className={`hud-card money ${game.cash < 0 ? 'neg' : ''} ${bump ? 'bump' : ''}`} title={`Касса бизнеса. Свободно ${rub(availableCash(game))}${res ? `, ${rub(res)} ждут оплаты поставок` : ''}`}>
            <UiIcon name="coin" size={30} />
            <span>
              <span className="money-big">{rub(game.cash)}</span>
              <span className="money-small">{res ? `свободно ${rub(availableCash(game))}` : 'касса бизнеса'}</span>
            </span>
          </div>
          <button
            data-tut="owner"
            className={`hud-card money owner ${coach?.target === 'money' ? 'pulse' : ''}`}
            onClick={() => setWallet(wallet ? null : game.cash < 0 ? (game.ownerWallet > 0 ? 'in' : 'loan') : 'out')}
            title="Деньги владельца и кредит"
          >
            <UiIcon name="piggy" size={30} />
            <span>
              <span className="money-big">{rub(game.ownerWallet)}</span>
              <span className="money-small">{game.loan > 0 ? `в кармане · долг ${rub(game.loan)}` : 'в кармане владельца'}</span>
            </span>
          </button>
          {wallet && <MoneyPopover game={game} tab={wallet} onTab={setWallet} onClose={() => setWallet(null)} />}
          <span className={`save ${saveState}`} title="Прогресс сохраняется в браузере">
            {saveState === 'saving' ? 'сохраняю…' : saveState === 'error' ? 'не сохранилось' : 'сохранено'}
          </span>
        </div>
      </header>

      {game.stores.length > 1 && (
        <nav className="store-chips" aria-label="Точки сети">
          {game.stores.map((s, i) => (
            <button key={s.id} className={s.id === store.id ? 'on' : ''} onClick={() => setStoreId(s.id)}>
              <span className="chip-num">{i + 1}</span>
              {s.name}
            </button>
          ))}
        </nav>
      )}

      {/* ───── мир ───── */}
      {saveState === 'error' && (
        <div className="mode-bar save-bad" role="alert">
          <b>Игра сейчас не сохраняется.</b> Браузер не дал доступ к хранилищу — перезагрузите страницу.
        </div>
      )}
      <OwnerStrip game={game} onOpen={() => setWin('progress')} />
      {CHALLENGE && <ChallengeBar game={game} ch={CHALLENGE} />}
      {DAILY && <DailyBar game={game} date={DAILY} />}
      {!CHALLENGE && !DAILY && MODS.some((m) => game.mods?.[m.id]) && (
        <div className="mode-bar" role="status">
          <b>Условие прохождения:</b> {MODS.filter((m) => game.mods?.[m.id]).map((m) => `${m.title.toLowerCase()} — ${m.text}`).join('; ')}
        </div>
      )}
      <main className="world-box">
        <World
          game={game}
          store={store}
          storeIndex={storeIndex}
          minute={minute}
          waiting={waiting}
          leaving={leaving}
          hint={coach?.target === 'truck' ? 'truck' : coach?.target === 'customer' ? 'customer' : null}
          speed={speed}
          onServe={(c) => serve(store.id, c, 'player')}
          onAccept={(d: Delivery) => {
            const r = act((g) => acceptDelivery(g, d.id, 'player'))
            if (r?.ok) play('truck')
          }}
        />
        {coach && calm && !showEvent && (
          <div className={`coach ${coach.tone === 'bad' ? 'bad' : ''}`} role="status">
            <span className="coach-face" aria-hidden>
              !
            </span>
            {coach.text}
          </div>
        )}
        {stuck && !showEvent && (
          <div className="coach stuck" role="status">
            <span className="coach-face" aria-hidden>
              ?
            </span>
            <div>
              {stuck.reason}
              <div className="stuck-exits">
                {stuck.exits.map((e) => (
                  <button key={e.id} className="gbtn small green" onClick={() => stuckExit(e.id)}>
                    {e.label}
                  </button>
                ))}
                <button className="linkish" onClick={() => setStuckHidden(game.day)}>
                  не сейчас
                </button>
              </div>
            </div>
          </div>
        )}
        {!running && !coach && !stuck && <div className="paused-badge">пауза · нажмите ▶</div>}
        {!tutStep && <GoalPill game={game} onOpen={() => setWin('growth')} />}
        {laterUid !== null && game.campaign.events.some((e) => e.uid === laterUid) && calm && (
          <button className="event-pill" onClick={() => setLaterUid(null)} title="Вернуться к событию">
            <span className="coach-face" aria-hidden>
              !
            </span>
            Решение ждёт
          </button>
        )}
      </main>
      <button className="ticker" onClick={() => setWin('ops')} title="Открыть журнал операций">
        <span className="ticker-head">
          <b>Последние события</b>
          <span>весь журнал ›</span>
        </span>
        <span className="ticker-cards">
          {ticker.map((op) => {
            const c = tickCard(op)
            return (
              <span key={op.id} className={`tcard ${c.tone}`} title={describeOp(op, storeName)}>
                <span className="tcard-icon">
                  <UiIcon name={opIcon(op)} size={22} />
                </span>
                <span className="tcard-text">
                  <small>{c.title}</small>
                  <b>{c.amount}</b>
                  <em>{c.detail}</em>
                </span>
              </span>
            )
          })}
          {ticker.length === 0 && <span className="tcard empty">Здесь появятся продажи, поставки и расходы</span>}
        </span>
      </button>

      {/* ───── панель действий ───── */}
      <nav className="dock" aria-label="Меню игры">
        {DOCK.map((d) => {
          const badge = d.id === 'stock' && arrived ? '!' : d.id === 'growth' && progress.ready ? '!' : d.id === 'auto' && game.rules.length ? String(game.rules.length) : null
          const pulse = coach?.target === d.id
          return (
            <button key={d.id} data-win={d.id} className={`dock-btn ${pulse ? 'pulse' : ''}`} onClick={(e) => { if (!tapThrough(e)) setWin(d.id) }}>
              <UiIcon name={d.icon} size={34} />
              {d.short ? (
                <>
                  <span className="label-full">{d.label}</span>
                  <span className="label-short" aria-hidden>
                    {d.short}
                  </span>
                </>
              ) : (
                <span>{d.label}</span>
              )}
              {badge && <span className="badge">{badge}</span>}
            </button>
          )
        })}
        <span className="dock-spacer" />
        <button
          className={`dock-btn small${musicOn ? '' : ' off'}`}
          aria-pressed={musicOn}
          onClick={() => setMusicOn(!musicOn)}
          title={musicOn ? 'Выключить музыку и звуки' : 'Включить музыку и звуки'}
        >
          <UiIcon name={musicOn ? 'music' : 'mute'} size={26} />
          <span>Звук</span>
        </button>
        <button className="dock-btn small" data-tut="help" onClick={() => { if (Date.now() - dockLock.current < 600) return; setWin(null); setTut(0) }} title="Показать обучение ещё раз">
          <UiIcon name="help" size={26} />
          <span>Обучение</span>
        </button>
        {confirmNew ? (
          <span className="dock-confirm">
            Начать заново?
            <button className="gbtn red small" onClick={() => { dockLock.current = Date.now(); newGame(undefined, game.mods?.plus ? { plus: true } : undefined, game.legacy); setStoreId('s1'); setConfirmNew(false); setRunning(false); if (ls.getItem(TUT_KEY) !== 'done') setTut(0) }}>
              Да
            </button>
            <button className="gbtn small" onClick={() => { dockLock.current = Date.now(); setConfirmNew(false) }}>
              Нет
            </button>
          </span>
        ) : (
          <button className="dock-btn small" onClick={() => { if (Date.now() - dockLock.current >= 600) setConfirmNew(true) }} title="Новая игра">
            <UiIcon name="restart" size={26} />
            <span>Заново</span>
          </button>
        )}
      </nav>

      {stale && (
        <div className="stale-cover" role="alertdialog" aria-modal="true" aria-labelledby="stale-title">
          <div className="stale-card">
            <h2 id="stale-title">Игра открыта в другой вкладке</h2>
            <p>Чтобы две вкладки не затирали прогресс друг друга, играть можно только в одной. Здесь игра остановлена, всё сохранено.</p>
            <button className="gbtn green" onClick={() => { setRunning(false); void takeOverTab() }}>Играть в этой вкладке</button>
          </div>
        </div>
      )}

      {/* ───── окна ───── */}
      {win && winDef && (
        <Modal title={winDef.title} icon={winDef.icon} onClose={() => setWin(null)}>
          {win === 'stock' && <ProductsTab game={game} store={store} />}
          {win === 'ops' && <OpsTab game={game} rev={rev} />}
          {win === 'report' && <ReportTab game={game} rev={rev} />}
          {win === 'auto' && <AutomationTab key={store.id} game={game} storeId={store.id} />}
          {win === 'adapt' && <AdaptationTab game={game} storeId={store.id} />}
          {win === 'growth' && <GrowthTab game={game} storeId={store.id} onStoreOpened={(id) => { setStoreId(id); setWin(null) }} onShare={() => { setWin(null); setShare(true) }} />}
          {win === 'sim' && <SimTab game={game} onDone={() => setWin('report')} />}
          {win === 'progress' && <ProgressTab game={game} />}
        </Modal>
      )}

      {summary && <DaySummaryModal verdict={dayVerdict(game, summary.day)} hint={hintTomorrow(game, store.id)} s={summary} onNext={() => { lockTap(); setSummary(null); setRunning(true) }} onClose={() => { lockTap(); setSummary(null) }} onReport={() => { setSummary(null); setWin('report') }} onMoney={(t) => { setSummary(null); setWallet(t) }} hasPocket={game.ownerWallet > 0} />}
      {share && <ShareModal game={game} onClose={() => setShare(false)} />}
      {modeDone && !share && (
        <ModeResult
          game={game}
          title={modeDone.title}
          text={modeDone.text}
          onShare={() => setShare(true)}
          onContinue={CHALLENGE ? () => setModeSeen(true) : undefined}
          onAgain={() => {
            setModeSeen(false)
            void newGame(game.seed, game.mods, game.legacy)
            setRunning(false)
          }}
        />
      )}
      <FlyCoins coins={coins} />
      <Confetti burst={burst} />
      {levelUp && <LevelUpModal stage={levelUp} onClose={() => setLevelUp(null)} />}
      {welcome && !tutStep && <WelcomeModal game={game} onClose={() => setWelcome(false)} onGoals={() => { setWelcome(false); setWin('growth') }} />}
      {showEvent && pendingEv && <EventModal key={pendingEv.uid} game={game} ev={pendingEv} onLater={() => setLaterUid(pendingEv.uid)} />}
      {showStory && scene && <StoryModal key={scene === 'ending' ? 'ending' : scene.id} game={game} scene={scene} />}
      {showChapter && chapterDone !== null && <ChapterModal game={game} n={chapterDone} onClose={() => act((g) => ackChapters(g), { quiet: true })} />}

      {tutStep && !summary && !levelUp && (win === null || tutStep.inWin) && <Tutorial step={tutStep} index={tut!} total={TUTORIAL.length} onNext={nextTut} onSkip={endTutorial} musicOn={musicOn} onMusic={() => setMusicOn(!musicOn)} stage={game.stage} storeId={store.id} />}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}

function Modal({ title, icon, onClose, children }: { title: string; icon: UiIconName; onClose: () => void; children: React.ReactNode }) {
  const ref = useDialog<HTMLElement>(onClose)
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="gwin" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="gwin-head">
          <UiIcon name={icon} size={30} />
          <h2>{title}</h2>
          <span className="gwin-note">игра на паузе</span>
          <button className="gwin-close" onClick={onClose} aria-label="Закрыть окно">
            <UiIcon name="close" size={22} />
          </button>
        </header>
        <div className="gwin-body">{children}</div>
      </section>
    </div>
  )
}

function LevelUpModal({ stage, onClose }: { stage: StageId; onClose: () => void }) {
  const ref = useDialog<HTMLDivElement>(onClose)
  return (
        <div className="overlay">
          <div className="gwin levelup" role="dialog" aria-modal="true" aria-label="Новый уровень" ref={ref}>
            <div className="levelup-burst">
              <UiIcon name="store" size={64} />
            </div>
            <h2>Новый уровень: {STAGE_INFO[stage].title}!</h2>
            <ul>
              {STAGE_INFO[stage].perks.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <p className="muted small">
              {stage === 'chain' ? 'Новая точка открылась со стартовым завозом на 2 дня по прогнозу. Дальше пополняйте её склад сами или роботами.' : 'Новых товаров на складе пока нет — закажите их на «Складе».'}
            </p>
            <button className="gbtn green big" onClick={() => onClose()}>
              Отлично!
            </button>
          </div>
        </div>
  )
}

type MoneyTab = 'out' | 'in' | 'loan'

// Часы дня живут в интерфейсе; чтобы перезагрузка не возвращала 8:00, запоминаем их рядом с сохранением
const CLOCK_KEY = 'stall-to-chain:clock'
function readClock(game: GameState): { minute: number; speed: number } | null {
  try {
    const c = JSON.parse(ls.getItem(CLOCK_KEY) ?? 'null') as { id: string; day: number; minute: number; speed: number } | null
    if (!c || c.id !== game.archiveId || c.day !== game.day) return null
    const minute = Math.min(DAY_END - 1, Math.max(DAY_START, Number(c.minute) || DAY_START))
    return { minute, speed: [1, 2, 4].includes(c.speed) ? c.speed : 1 }
  } catch {
    return null
  }
}
function writeClock(game: GameState, minute: number, speed: number) {
  ls.setItem(CLOCK_KEY, JSON.stringify({ id: game.archiveId, day: game.day, minute: Math.floor(minute), speed }))
}

/** Деньги владельца и банка: забрать себе, вложить обратно, взять или погасить кредит. Всё пишется в журнал. */
function MoneyPopover({ game, tab, onTab, onClose }: { game: GameState; tab: MoneyTab; onTab: (t: MoneyTab) => void; onClose: () => void }) {
  const free = availableCash(game)
  const fixed = fixedCosts(game)
  const room = Math.max(0, loanLimit(game) - game.loan)
  const suggest = tab === 'out' ? Math.floor(Math.max(0, free - fixed * RESERVE_DAYS) / 2 / 100) * 100 : tab === 'in' ? Math.min(game.ownerWallet, Math.max(fixed * 3, -game.cash + fixed * 2)) : Math.min(room, Math.ceil(Math.max(fixed * 3, -game.cash + fixed * 3) / 1000) * 1000)
  const [sum, setSum] = useState(String(Math.max(0, Math.round(suggest)) || 100))
  useEffect(() => setSum(String(Math.max(0, Math.round(suggest)) || 100)), [tab]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = Number(sum) || 0
  const afterDays = (cash: number) => (fixed > 0 ? Math.floor(cash / fixed) : 99)
  const ref = useDialog<HTMLDivElement>(onClose)
  const run = (fn: () => ReturnType<typeof withdraw> | void) => {
    const r = fn()
    if (r?.ok) onClose()
  }
  return (
    <div className="popover money-pop" role="dialog" aria-modal="true" aria-label="Деньги владельца и кредит" ref={ref}>
      <div className="small muted money-pause">Игра на паузе, пока открыта копилка</div>
      <div className="money-tabs" role="tablist">
        {([['out', 'Забрать'], ['in', 'Вложить'], ['loan', 'Кредит']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => onTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'out' && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => act((g) => withdraw(g, n))) }}>
          <div className="small">Забрать деньги из кассы себе. Это не расход бизнеса, но на закупки останется меньше. Свободно {rub(free)}.</div>
          {n > 0 && (
            <div className={`small ${afterDays(free - n) < RESERVE_DAYS ? 'warn-text' : ''}`}>
              После этого денег хватит на {Math.max(0, afterDays(free - n))} дн. аренды и зарплаты ({rub(fixed)} в день)
              {afterDays(free - n) < RESERVE_DAYS ? ' — опасно: касса может уйти в минус.' : '.'}
            </div>
          )}
          <div className="row">
            <input type="number" min={1} value={sum} onChange={(e) => setSum(e.target.value)} aria-label="Сумма" autoFocus />
            <button className="gbtn green" type="submit">Забрать</button>
            <button className="gbtn" type="button" onClick={onClose}>Отмена</button>
          </div>
        </form>
      )}
      {tab === 'in' && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => act((g) => deposit(g, n))) }}>
          <div className="small">
            Вернуть свои деньги в кассу бизнеса. Это не выручка: в отчёте отдельная строка «из кармана». В кармане {rub(game.ownerWallet)}.
          </div>
          {game.ownerWallet <= 0 && <div className="small warn-text">В кармане пусто. Если касса в минусе, возьмите кредит во вкладке «Кредит».</div>}
          <div className="row">
            <input type="number" min={1} value={sum} onChange={(e) => setSum(e.target.value)} aria-label="Сумма" autoFocus />
            <button className="gbtn green" type="submit" disabled={game.ownerWallet <= 0}>Вложить</button>
            <button className="gbtn" type="button" onClick={onClose}>Отмена</button>
          </div>
        </form>
      )}
      {tab === 'loan' && (
        <form onSubmit={(e) => { e.preventDefault(); run(() => act((g) => takeLoan(g, n))) }}>
          <div className="small">
            Банк даёт до {rub(loanLimit(game))} на этом этапе под {LOAN_RATE * 100}% в день — проценты списываются каждый вечер как расход.
            {game.loan > 0 ? ` Долг сейчас ${rub(game.loan)}, проценты ${rub(loanInterest(game))} в день.` : ' Долга нет.'} Можно взять ещё {rub(room)}.
          </div>
          <div className="row">
            <input type="number" min={1} value={sum} onChange={(e) => setSum(e.target.value)} aria-label="Сумма" autoFocus />
            <button className="gbtn green" type="submit" disabled={room <= 0}>Взять</button>
            {game.loan > 0 && (
              <button className="gbtn" type="button" onClick={() => run(() => act((g) => repayLoan(g, Math.min(game.loan, n))))}>
                Погасить
              </button>
            )}
          </div>
          {game.loan > 0 && free >= 1 && (
            <button className="linkish" type="button" onClick={() => run(() => act((g) => repayLoan(g, Math.min(game.loan, Math.floor(free)))))}>
              погасить сколько можно ({rub(Math.max(0, Math.min(game.loan, Math.floor(free))))})
            </button>
          )}
        </form>
      )}
    </div>
  )
}

function DaySummaryModal({ s, verdict, hint, onNext, onClose, onReport, onMoney, hasPocket }: { s: DaySummary; verdict: ReturnType<typeof dayVerdict>; hint: ReturnType<typeof hintTomorrow>; onNext: () => void; onClose: () => void; onReport: () => void; onMoney: (t: MoneyTab) => void; hasPocket: boolean }) {
  // Escape закрывает итоги, но не запускает новый день: игра остаётся на паузе
  const ref = useDialog<HTMLDivElement>(onClose)
  return (
    <div className="overlay">
      <div className="gwin summary" role="dialog" aria-modal="true" aria-label={`Итоги дня ${s.day}`} ref={ref}>
        <header className="gwin-head">
          <UiIcon name="moon" size={30} />
          <h2>Итоги дня {s.day}</h2>
        </header>
        <div className="gwin-body">
          <div className="sum-grid">
            <div className="sum-cell big">
              <span>Выручка</span>
              <b className="pos">+{rub(s.revenue)}</b>
            </div>
            <div className="sum-cell big">
              <span>Результат дня</span>
              <b className={s.result >= 0 ? 'pos' : 'neg'}>{s.result >= 0 ? '+' : ''}{rub(s.result)}</b>
            </div>
            <div className="sum-cell">
              <span>Закупки</span>
              <b>−{rub(s.purchases)}</b>
            </div>
            <div className="sum-cell">
              <span>Аренда, зарплата, доставка{s.loan > 0 ? ', проценты' : ''}</span>
              <b>−{rub(s.opex)}</b>
            </div>
            {s.investments > 0 && (
              <div className="sum-cell">
                <span>Вложения в рост</span>
                <b>−{rub(s.investments)}</b>
              </div>
            )}
            <div className="sum-cell">
              <span>Довольных покупателей</span>
              <b>{s.served}</b>
            </div>
            <div className="sum-cell">
              <span>Ушли ни с чем</span>
              <b className={s.missedCustomers ? 'neg' : ''}>{s.missedCustomers}</b>
            </div>
          </div>
          {verdict && (
            <p className="sum-verdict">
              <b>{verdict.helped}</b> {verdict.hurt} <b>{verdict.tomorrow}</b>
            </p>
          )}
          {hint.length > 0 && <p className="sum-line">Завтра спросят: {hint.map((h) => `${PRODUCT_BY_ID[h.productId].name} ~${h.qty}`).join(', ')}.</p>}
          {s.missedUnits.length > 0 && (
            <p className="sum-line warn">Не хватило: {s.missedUnits.map((m) => `${m.name} ${m.qty} шт.`).join(', ')}. Закажите больше или настройте автозаказ.</p>
          )}
          {s.autoOrders > 0 && <p className="sum-line">Роботы заказали {s.autoUnits} шт. — привезут утром.</p>}
          {s.forecastMoves.length > 0 && (
            <p className="sum-line">
              Прогноз спроса уточнился: {s.forecastMoves.map((m) => `${m.name} ${num(m.before)} → ${num(m.after)}`).join(', ')}.
            </p>
          )}
          {s.warnings.map((w) => (
            <p key={w.text} className={`sum-line ${w.kind === 'bad' ? 'bad' : 'warn'}`}>
              {w.text}
            </p>
          ))}
          <p className={`sum-line ${s.cash < 0 || s.runway < RESERVE_DAYS ? 'bad' : 'muted'}`}>
            В кассе {rub(s.cash)}.{' '}
            {s.cash >= 0 && `Свободных денег хватит на ${s.runway} дн. аренды и зарплаты (${rub(s.fixed)} в день).`}
            {s.loan > 0 && ` Долг по кредиту ${rub(s.loan)}.`}
          </p>
          {(s.cash < 0 || s.runway < 1) && (
            <div className="sum-rescue">
              <b>Как выбраться:</b>
              <button className="gbtn green small" onClick={() => onMoney(hasPocket ? 'in' : 'loan')}>
                {hasPocket ? 'Вложить из кармана' : 'Взять кредит'}
              </button>
              {hasPocket && (
                <button className="gbtn small" onClick={() => onMoney('loan')}>
                  Взять кредит
                </button>
              )}
            </div>
          )}
          <div className="sum-actions">
            <button className="gbtn" onClick={onReport}>
              Подробный отчёт
            </button>
            <button className="gbtn green big" onClick={onNext} autoFocus>
              Следующий день ▶
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

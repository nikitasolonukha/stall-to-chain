// Сюжет: бабушкин ларёк, который должен стать сетью. Шесть героев, сцены по 2–4 реплики,
// выборы меняют отношения и следующие сцены, три концовки. Сцены не трогают деньги и товар.
// Каждую можно пропустить и перечитать в окне «Прогресс».

import { LAST_CHAPTER } from './campaign'
import type { GameState } from './types'

export type Who = 'zina' | 'liza' | 'valya' | 'gosha' | 'arkady' | 'hero'

export const CAST: Record<Who, { name: string; face: 'mentor' | 'seller' | 'valya' | 'supplier' | 'rival' | 'hero'; about: string }> = {
  zina: { name: 'Зинаида Петровна', face: 'mentor', about: 'Тридцать лет заведовала гастрономом. Знала бабушку. Знает всех' },
  liza: { name: 'Лиза', face: 'seller', about: 'Первая продавщица. Учится на экономиста, считает быстрее кассы' },
  valya: { name: 'Баба Валя', face: 'valya', about: 'Постоянная покупательница. Приходит каждый день, всё видит' },
  gosha: { name: 'Гоша', face: 'supplier', about: 'Оптовик. Шутит про накладные. Надеемся, что шутит' },
  arkady: { name: 'Аркадий Копейкин', face: 'rival', about: 'Хозяин дискаунтеров «Копейка». Хочет всю улицу' },
  hero: { name: 'Вы', face: 'hero', about: 'Получили бабушкин ларёк и решили сделать из него сеть' },
}

type Rel = Partial<Record<Who, number>>

export interface Line {
  who: Who
  text: string
  /** реплика звучит, только если условие верно — так выборы меняют следующие сцены */
  if?: (s: GameState) => boolean
}

export interface Option {
  id: 'a' | 'b'
  label: string
  rel: Rel
  reply: Line
  flag?: string
}

export interface Scene {
  id: string
  /** в какой главе показывается */
  ch: number
  title: string
  when: (s: GameState) => boolean
  lines: Line[]
  options?: [Option, Option]
  /** крючок: последняя сцена главы, зовёт в следующую */
  hook?: boolean
}

const rel = (s: GameState, w: Who) => s.campaign.story?.rel[w] ?? 0
const chose = (s: GameState, id: string, opt: string) => s.campaign.story?.seen[id] === opt
const since = (s: GameState, ch: number) => s.day - (s.campaign.chapterStart[ch] ?? s.day)

export const SCENES: Scene[] = [
  {
    id: 's1_start',
    ch: 1,
    title: 'Бабушкин ларёк',
    when: () => true,
    lines: [
      { who: 'zina', text: '«Ты от Нины? Глаза её. Она тут тридцать лет торговала и ни разу не обсчитала».' },
      { who: 'hero', text: '«Хочу, чтобы её ларёк стал сетью. Ну, или хотя бы не закрылся».' },
      { who: 'zina', text: '«Сеть — это много ларьков, которые не закрылись. Помочь?»' },
    ],
    options: [
      { id: 'a', label: 'Да, учите', rel: { zina: 1 }, reply: { who: 'zina', text: '«Первое правило: товар должен быть на полке, а не в голове».' } },
      { id: 'b', label: 'Разберусь, спасибо', rel: {}, reply: { who: 'zina', text: '«Разберёшься — заходи. Я на скамейке у остановки, с 1987 года».' } },
    ],
  },
  {
    id: 's1_valya',
    ch: 1,
    title: 'Баба Валя',
    when: (s) => !!s.campaign.regulars?.valya,
    lines: [
      { who: 'valya', text: '«Молоко свежее? В прошлый раз было вчерашнее. Шучу. Его тогда вообще не было».' },
      { who: 'hero', text: '«Сегодня есть. И завтра будет».' },
      { who: 'valya', text: '«Посмотрим. Я тут каждый день. Я всё вижу».' },
    ],
  },
  {
    id: 's1_gosha',
    ch: 1,
    title: 'Накладная',
    when: (s) => s.day >= 2,
    lines: [
      { who: 'gosha', text: '«Гоша, развожу товар. Распишись тут. И тут. И вот тут, на всякий случай».' },
      { who: 'hero', text: '«А это что за графа: "настроение получателя"?»' },
      { who: 'gosha', text: '«Для статистики. Пиши "отличное", у нас план».' },
    ],
    options: [
      { id: 'a', label: 'Пишу «отличное»', rel: { gosha: 1 }, reply: { who: 'gosha', text: '«Вот это клиент! Тебе молоко первым буду возить».' } },
      { id: 'b', label: 'Пишу «посмотрим»', rel: {}, reply: { who: 'gosha', text: '«"Посмотрим". Красиво. Так и передам начальству».' } },
    ],
  },
  {
    id: 's1_zina',
    ch: 1,
    title: 'Совет со скамейки',
    when: (s) => s.day >= 5,
    lines: [
      { who: 'zina', text: '«Видела, как ты закупаешь. Хлеба много, воды мало. Жарко же будет».' },
      { who: 'hero', text: '«Вы следите за моими накладными?»' },
      { who: 'zina', text: '«Я слежу за всей улицей. Привычка с гастронома».' },
    ],
    options: [
      { id: 'a', label: 'Спасибо, учту', rel: { zina: 1 }, reply: { who: 'zina', text: '«Учти. И зонтик купи. Я не про товар, я про тебя».' } },
      { id: 'b', label: 'Посчитаю по-своему', rel: { zina: -1 }, reply: { who: 'zina', text: '«Считай. Нина тоже считала. Потом всё равно спрашивала меня».' } },
    ],
  },
  {
    id: 's1_valya2',
    ch: 1,
    title: 'Сдача',
    when: (s) => s.day >= 8 && !!s.campaign.story?.seen.s1_valya,
    lines: [
      { who: 'valya', text: '«Вчера сдачи на рубль больше вышло. Вот, возвращаю».' },
      { who: 'hero', text: '«Спасибо, баба Валя. Честно — даже не видно было».' },
      { who: 'valya', text: '«Я заметила. Я всё замечаю. Особенно цены на гречку».' },
    ],
  },
  {
    id: 's1_hook',
    ch: 2,
    title: 'Рулетка',
    hook: true,
    when: () => true,
    lines: [
      { who: 'zina', text: '«Ларёк окупается. Пора думать о стенах: зимой под навесом не наторгуешь».', if: (s) => s.stage === 'stall' },
      { who: 'zina', text: '«Стены есть — уже хорошо. Зимой под навесом не наторгуешь».', if: (s) => s.stage !== 'stall' },
      { who: 'hero', text: '«А кто это напротив меряет рулеткой тротуар?»' },
      { who: 'zina', text: '«Не знаю. Но рулетку я бы у него отобрала».' },
    ],
  },
  {
    id: 's2_liza',
    ch: 2,
    title: 'Продавец',
    when: (s) => s.stage !== 'stall',
    lines: [
      { who: 'liza', text: '«Я Лиза. Учусь на экономиста, считаю быстрее кассы. Возьмёте?»' },
      { who: 'hero', text: '«Возьму. Что тебе нужно?»' },
      { who: 'liza', text: '«Чтобы хватало на проездной и кофе. Много кофе».' },
    ],
    options: [
      { id: 'a', label: 'Кофе за мой счёт', rel: { liza: 2 }, reply: { who: 'liza', text: '«Тогда я буду считать ещё быстрее. Опасно быстро».' } },
      { id: 'b', label: 'Как договорились', rel: {}, reply: { who: 'liza', text: '«Честно. Мне нравится. Где тут фартук?»' } },
    ],
  },
  {
    id: 's2_gosha',
    ch: 2,
    title: 'Оптовик',
    when: (s) => s.stage !== 'stall' && since(s, 2) >= 4,
    lines: [
      { who: 'gosha', text: '«Гоша, оптовая база. Есть вода без накладной. Дешевле на треть. Вопросы?»' },
      { who: 'hero', text: '«Один. Почему без накладной?»' },
      { who: 'gosha', text: '«Потому что дешевле на треть. Я же сказал».' },
    ],
    options: [
      { id: 'a', label: 'Только с накладной', rel: { gosha: -1, zina: 1 }, reply: { who: 'gosha', text: '«Скука. Но правильная скука. Ладно, будут тебе бумажки».' } },
      { id: 'b', label: 'Гоша, ты шутишь?', rel: { gosha: 1 }, reply: { who: 'gosha', text: '«Шучу, конечно. Проверял тебя. Накладная будет, и скидка тоже».' } },
    ],
  },
  {
    id: 's2_hook',
    ch: 3,
    title: 'Сосед',
    hook: true,
    when: () => true,
    lines: [
      { who: 'arkady', text: '«Аркадий Копейкин, сеть "Копейка". Красивое у вас место».' },
      { who: 'hero', text: '«Спасибо. Не продаётся».' },
      { who: 'arkady', text: '«А я и не спрашивал. Пока».' },
    ],
  },
  {
    id: 's3_liza',
    ch: 3,
    title: 'Вторая точка',
    when: (s) => s.stores.length >= 2,
    lines: [
      { who: 'liza', text: '«Во второй точке бардак. Дайте её мне — через неделю будет порядок».' },
      { who: 'liza', text: '«Я уже сделала таблицу. Она цветная», — добавляет Лиза.', if: (s) => rel(s, 'liza') >= 2 },
    ],
    options: [
      { id: 'a', label: 'Бери, ты управляющая', rel: { liza: 2 }, reply: { who: 'liza', text: '«Порядок будет через шесть дней. Я оптимистка».' } },
      { id: 'b', label: 'Рано, присмотрю лично', rel: { liza: -1 }, reply: { who: 'liza', text: '«Ладно. Но таблицу я всё равно сделаю».' } },
    ],
  },
  {
    id: 's3_arkady',
    ch: 3,
    title: 'Предложение',
    when: (s) => s.stores.length >= 3,
    lines: [
      { who: 'arkady', text: '«Куплю ваши точки. Хорошие деньги. Ну, нормальные. Ну, деньги».' },
      { who: 'zina', text: 'Зинаида Петровна с лавочки громко кашляет. Очень громко.', if: (s) => rel(s, 'zina') >= 1 },
    ],
    options: [
      { id: 'a', label: 'Не продаётся', rel: { arkady: -1, zina: 1 }, reply: { who: 'arkady', text: '«Тогда увидимся. Я открываюсь напротив».' } },
      { id: 'b', label: 'Сколько?', rel: { arkady: 1 }, reply: { who: 'arkady', text: '«Вот это разговор. Подумайте. Я открываюсь напротив в любом случае».' } },
    ],
  },
  {
    id: 's3_hook',
    ch: 4,
    title: 'Вывеска напротив',
    hook: true,
    when: () => true,
    lines: [
      { who: 'valya', text: '«Напротив вывеска "Копейка". Говорят, молоко там совсем дешёвое».' },
      { who: 'hero', text: '«А у нас — свежее».' },
      { who: 'valya', text: '«Свежее — хорошо. Дешёвое — тоже хорошо. Я подумаю».' },
    ],
  },
  {
    id: 's4_valya',
    ch: 4,
    title: 'Давление',
    when: (s) => !!s.campaign.rival && s.day >= s.campaign.rival.opens,
    lines: [
      { who: 'valya', text: '«Была в "Копейке". Дёшево. Но продавец даже не спросил, как моё давление».' },
      { who: 'valya', text: '«А мне тут однажды молоко уступили. Я помню», — она грозит пальцем.', if: (s) => !!s.campaign.regulars?.valya?.yes },
    ],
    options: [
      { id: 'a', label: 'Скидка пенсионерам с утра', rel: { valya: 2 }, reply: { who: 'valya', text: '«Вот! И давление сразу лучше. Соседкам скажу».' } },
      { id: 'b', label: 'Как давление, баба Валя?', rel: { valya: 1 }, reply: { who: 'valya', text: '«Сто сорок на девяносто. Спасибо, что спрашиваешь».' } },
    ],
  },
  {
    id: 's4_arkady',
    ch: 4,
    title: 'Капитуляция',
    when: (s) => !!s.campaign.rival?.closed,
    lines: [
      { who: 'arkady', text: '«Ладно. Вы победили. Я, правда, не понял как».' },
      { who: 'arkady', text: '«И ещё вы тогда спросили "сколько". Я запомнил».', if: (s) => chose(s, 's3_arkady', 'b') },
    ],
    options: [
      { id: 'a', label: 'Иди ко мне закупщиком', rel: { arkady: 2 }, reply: { who: 'arkady', text: '«Закупщиком? Я? …Во сколько начинать?»' } },
      { id: 'b', label: 'Удачи в другом районе', rel: { arkady: -1 }, reply: { who: 'arkady', text: '«Я вернусь. С рулеткой побольше».' } },
    ],
  },
  {
    id: 's4_hook',
    ch: 5,
    title: 'Брат Гоши',
    hook: true,
    when: () => true,
    lines: [
      { who: 'gosha', text: '«Слышал, ты город берёшь. Мой брат держит оптовую базу. Большую».', if: (s) => rel(s, 'gosha') >= 0 },
      { who: 'gosha', text: '«Ты меня тогда с накладными обидел. Но брат — не я. У него база».', if: (s) => rel(s, 'gosha') < 0 },
      { who: 'hero', text: '«Насколько большую?»' },
      { who: 'gosha', text: '«У неё свой почтовый индекс».' },
    ],
  },
  {
    id: 's5_gosha',
    ch: 5,
    title: 'Свои',
    when: (s) => since(s, 5) >= 5,
    lines: [
      { who: 'gosha', text: '«Брат даёт скидку своим. Ты свой?»' },
      { who: 'hero', text: '«Смотря что значит "свой"».' },
    ],
    options: [
      { id: 'a', label: 'Свой, если без шуток', rel: { gosha: 2 }, reply: { who: 'gosha', text: '«Какие шутки. Всё по бумагам. Почти всё. Шучу!»' } },
      { id: 'b', label: 'Я сам по себе', rel: { gosha: -1 }, reply: { who: 'gosha', text: '«Самостоятельность. Брат такое уважает. Издалека».' } },
    ],
  },
  {
    id: 's5_zina',
    ch: 5,
    title: 'Тетрадь',
    when: (s) => s.stores.length >= 6,
    lines: [
      { who: 'zina', text: '«Ухожу на пенсию. Окончательно. Вот бабушкина тетрадь: все поставщики с 1994-го».' },
      { who: 'hero', text: '«Половина из них давно закрылась».' },
      { who: 'zina', text: '«Зато видно, кто не платил. Это тоже знание».' },
      { who: 'zina', text: '«Учёба пошла впрок. Нина бы гордилась. Немножко. Она была строгая».', if: (s) => chose(s, 's1_start', 'a') },
    ],
  },
  {
    id: 's5_hook',
    ch: 6,
    title: 'Развилка',
    hook: true,
    when: () => true,
    lines: [
      { who: 'liza', text: '«Я посчитала. Можно быть дешевле всех, быстрее всех или лучше всех».' },
      { who: 'hero', text: '«А всем сразу?»' },
      { who: 'liza', text: '«Можно. В сказке. Выбирайте путь».' },
    ],
  },
  {
    id: 's6_liza',
    ch: 6,
    title: 'Партнёр',
    when: (s) => !!s.campaign.path,
    lines: [
      { who: 'liza', text: '«Хороший выбор. Я бы выбрала так же. Ну, почти».' },
      { who: 'liza', text: '«Вторая точка, кстати, лучшая в сети. Это я так, к слову».', if: (s) => chose(s, 's3_liza', 'a') },
    ],
    options: [
      { id: 'a', label: 'Ты партнёр, а не продавец', rel: { liza: 2 }, reply: { who: 'liza', text: '«Тогда мне нужен кабинет. Можно без окна. С кофеваркой».' } },
      { id: 'b', label: 'Спасибо, Лиза', rel: {}, reply: { who: 'liza', text: '«Пожалуйста. Таблицы сами себя не заполнят».' } },
    ],
  },
  {
    id: 's6_hook',
    ch: 7,
    title: 'Другие города',
    hook: true,
    when: () => true,
    lines: [
      { who: 'arkady', text: '«Говорят, вы идёте в другие города. Я там уже был. Там тоже пьют молоко».' },
      { who: 'hero', text: '«И?»' },
      { who: 'arkady', text: '«И у меня есть предложение. Позже. Я люблю паузы».' },
    ],
  },
  {
    id: 's7_arkady',
    ch: 7,
    title: 'Слияние',
    when: (s) => (s.campaign.cities?.length ?? 0) >= 1,
    lines: [
      { who: 'arkady', text: '«Объединимся? Ваши люди, мои склады. Название обсудим. Можно "Копейка"».' },
      { who: 'arkady', text: '«Я, между прочим, хороший закупщик. Вы сами говорили».', if: (s) => chose(s, 's4_arkady', 'a') },
    ],
    options: [
      { id: 'a', label: 'Объединяемся, название наше', rel: { arkady: 3 }, flag: 'merge', reply: { who: 'arkady', text: '«Название ваше. Логотип мой. По рукам».' } },
      { id: 'b', label: 'Нет, мы сами', rel: { arkady: -1 }, reply: { who: 'arkady', text: '«Сами так сами. Буду покупать у вас молоко. Назло».' } },
    ],
  },
  {
    id: 's7_valya',
    ch: 7,
    title: 'Своё',
    when: (s) => (s.campaign.cities?.length ?? 0) >= 2,
    lines: [
      { who: 'valya', text: '«Внучка в другом городе спрашивает, где я беру такое молоко».' },
      { who: 'hero', text: '«И что вы ей сказали?»' },
      { who: 'valya', text: '«Сказала: у своих. А она: так это же у нас за углом. Твоя точка».' },
    ],
  },
]

export const SCENE_BY_ID: Record<string, Scene> = Object.fromEntries(SCENES.map((s) => [s.id, s]))

// ───────────────────────── концовки ─────────────────────────

export type EndingId = 'merge' | 'home' | 'empire'

export const ENDINGS: Record<EndingId, { title: string; lines: Line[] }> = {
  merge: {
    title: 'Объединение',
    lines: [
      { who: 'arkady', text: '«Сеть "Наша Копейка". Звучит. Я же говорил, что название обсудим».' },
      { who: 'liza', text: '«Я посчитала: вместе мы больше всех в области. И кофе у нас общий».' },
      { who: 'hero', text: 'Бывший соперник отвечает за склады. Бабушкин ларёк — на логотипе.' },
    ],
  },
  home: {
    title: 'Свой район',
    lines: [
      { who: 'valya', text: '«Все наши ходят только к тебе. Даже те, у кого давление в норме».' },
      { who: 'zina', text: '«Сеть — это много ларьков, которые не закрылись. Я же говорила».' },
      { who: 'hero', text: 'У каждой точки свои постоянные покупатели, а Лиза ведёт таблицу на весь город.' },
    ],
  },
  empire: {
    title: 'Империя',
    lines: [
      { who: 'hero', text: 'Точки в трёх городах, оптовые цены и счёт, который считает себя сам.' },
      { who: 'arkady', text: '«Ну вы даёте. Даже я так не умею. Можно мне в "Копейку" ваш логотип?»' },
      { who: 'hero', text: 'Знакомых лиц у прилавка меньше. Зато вывеска видна из космоса.' },
    ],
  },
}

export function people(s: GameState): number {
  return rel(s, 'zina') + rel(s, 'liza') + rel(s, 'valya')
}

/** Какая концовка и почему — понятным языком */
export function endingOf(s: GameState): { id: EndingId; why: string[] } {
  const why: string[] = []
  const merge = chose(s, 's7_arkady', 'a')
  if (merge && rel(s, 'arkady') >= 3) {
    why.push('Вы согласились на слияние с Аркадием.')
    if (chose(s, 's4_arkady', 'a')) why.push('Позвали его закупщиком, когда он проиграл, — он это запомнил.')
    return { id: 'merge', why }
  }
  if (merge) why.push('Аркадий не поверил в слияние: вы его слишком часто отшивали.')
  if (people(s) >= 5) {
    why.push(`Отношения с Зинаидой Петровной, Лизой и Бабой Валей — ${people(s)} из 5 нужных и больше.`)
    if (rel(s, 'liza') >= 4) why.push('Лиза стала партнёром.')
    if (rel(s, 'valya') >= 2) why.push('Баба Валя привела соседок.')
    return { id: 'home', why }
  }
  why.push(`С людьми вокруг — ${Math.max(0, people(s))} из 5 нужных для «Своего района»: вы решали больше цифрами, чем разговорами.`)
  return { id: 'empire', why }
}

// ───────────────────────── когда показывать ─────────────────────────

/** Следующая сцена, которую пора показать: одна в игровой день, только текущей главы */
export function storyDue(s: GameState): Scene | 'ending' | null {
  const st = s.campaign.story
  if (!st) return null
  if (st.lastDay === s.day && s.day > 0) return null
  const ch = s.campaign.chapter
  if (ch > LAST_CHAPTER) return st.seen.ending ? null : 'ending'
  return SCENES.find((x) => x.ch === ch && !st.seen[x.id] && x.when(s)) ?? null
}

/** Показать сцену: выбор (a/b), «read» для сцены без выбора, «skip» — пропустить без выбора */
export function playScene(s: GameState, id: string, choice: 'a' | 'b' | 'read' | 'skip'): void {
  const st = s.campaign.story
  if (!st || st.seen[id]) return
  st.seen[id] = choice
  st.lastDay = s.day
  st.order.push(id)
  if (id === 'ending') {
    st.ending = endingOf(s).id
    return
  }
  const sc = SCENE_BY_ID[id]
  const opt = sc?.options?.find((o) => o.id === choice)
  if (opt) {
    for (const [w, d] of Object.entries(opt.rel)) st.rel[w] = (st.rel[w] ?? 0) + (d ?? 0)
    s.campaign.deeds.scenes++
  }
}

export function newStory(): NonNullable<GameState['campaign']['story']> {
  return { seen: {}, rel: {}, order: [], lastDay: 0, ending: null }
}

/** Реплики сцены с учётом прошлых выборов */
export function linesOf(s: GameState, sc: Scene): Line[] {
  return sc.lines.filter((l) => !l.if || l.if(s))
}

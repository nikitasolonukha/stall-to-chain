// Поделиться: карточка результата 9:16 для сторис, ссылка-вызов другу и испытание дня.
// Всё в браузере, без сервера. Данные из чужой ссылки проверяются как чужие: числа в пределах, имя — только буквы.

import { ls } from '../ls'
import { CHAPTERS } from '../engine/campaign'
import { PATHS } from '../engine/path'
import { networkValue } from '../engine/regions'
import type { GameMods, GameState } from '../engine/types'

export const SITE = 'stall-to-chain.vercel.app'

// ───────────── прозвище по стилю игры ─────────────

export function nickname(g: GameState): string {
  const c = g.campaign
  const a = c.achievements
  if (a.rival_buy) return 'Поглотитель'
  if (a.rival_out) return 'Гроза дискаунтеров'
  if (a.loyal) return 'Друг покупателя'
  if (c.path === 'premium') return 'Премиальный'
  if (c.path === 'delivery') return 'Король доставки'
  if (c.path === 'brand') return 'Своя марка'
  const taken = c.decisions.filter((d) => d.kind === 'wholesale' && d.active).length
  if (taken >= 3) return 'Король опта'
  if (g.rules.length >= 2) return 'Робомагнат'
  const yes = Object.values(c.regulars).filter((r) => r.yes).length
  if (yes >= 2) return 'Свой человек на районе'
  return g.stage === 'stall' ? 'Хозяин ларька' : g.stage === 'shop' ? 'Лавочник' : 'Сетевик'
}

export interface Result {
  day: number
  value: number
  stores: number
  chapter: string
  path: string | null
  nick: string
}

export function resultOf(g: GameState): Result {
  const ch = CHAPTERS.find((x) => x.n === Math.min(g.campaign.chapter, CHAPTERS.length))
  return {
    day: g.day,
    value: Math.round(networkValue(g)),
    stores: g.stores.length,
    chapter: g.campaign.chapter > CHAPTERS.length ? 'Кампания пройдена' : `Глава ${ch?.n}: ${ch?.title}`,
    path: g.campaign.path ? PATHS[g.campaign.path].title : null,
    nick: nickname(g),
  }
}

const money = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} млн ₽` : `${Math.round(n).toLocaleString('ru-RU').replace(/\s/g, ' ')} ₽`)

// ───────────── карточка 1080×1920 ─────────────

export async function drawCard(r: Result, title = 'Моя сеть'): Promise<HTMLCanvasElement> {
  const W = 1080
  const H = 1920
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const x = cv.getContext('2d')!
  try {
    await Promise.all(['800 90px Rubik', '700 60px Rubik', '500 44px Rubik'].map((f) => document.fonts.load(f)))
  } catch {
    // шрифт не успел — нарисуем системным
  }
  const ink = '#3b2a1a'
  // небо и улица
  const sky = x.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#6fb6e8')
  sky.addColorStop(0.55, '#bfe3f7')
  sky.addColorStop(0.55, '#d9ccb0')
  sky.addColorStop(1, '#c7b896')
  x.fillStyle = sky
  x.fillRect(0, 0, W, H)
  x.lineWidth = 8
  x.strokeStyle = ink
  x.lineJoin = 'round'
  // ларёк с полосатым навесом
  const bx = 240
  const by = 700
  x.fillStyle = '#f3e3c3'
  x.fillRect(bx, by + 120, 600, 340)
  x.strokeRect(bx, by + 120, 600, 340)
  for (let i = 0; i < 6; i++) {
    x.fillStyle = i % 2 ? '#fff4dc' : '#e2553e'
    x.beginPath()
    x.moveTo(bx - 30 + i * 110, by + 120)
    x.lineTo(bx - 30 + (i + 1) * 110, by + 120)
    x.lineTo(bx - 30 + (i + 1) * 110, by + 40)
    x.lineTo(bx - 30 + i * 110, by + 40)
    x.closePath()
    x.fill()
    x.stroke()
  }
  x.fillStyle = '#8a5a36'
  x.fillRect(bx + 20, by + 380, 560, 50)
  x.strokeRect(bx + 20, by + 380, 560, 50)
  // солнце
  x.fillStyle = '#ffd54a'
  x.beginPath()
  x.arc(930, 330, 70, 0, Math.PI * 2)
  x.fill()
  x.stroke()
  // текст
  const card = (y: number, h: number) => {
    x.fillStyle = '#fff4dc'
    x.beginPath()
    x.roundRect(70, y, W - 140, h, 36)
    x.fill()
    x.stroke()
  }
  x.textAlign = 'center'
  x.fillStyle = ink
  x.font = '800 84px Rubik, sans-serif'
  x.fillText('От ларька до сети', W / 2, 150)
  x.font = '700 52px Rubik, sans-serif'
  x.fillText(title, W / 2, 380)
  card(1220, 560)
  x.fillStyle = ink
  x.textAlign = 'left'
  x.font = '800 96px Rubik, sans-serif'
  x.fillText(money(r.value), 120, 1350)
  x.font = '500 40px Rubik, sans-serif'
  x.fillStyle = '#6b5a4a'
  x.fillText('стоимость сети', 124, 1400)
  x.fillStyle = ink
  x.font = '700 50px Rubik, sans-serif'
  x.fillText(`День ${r.day} · точек ${r.stores}`, 120, 1500)
  x.fillText(r.chapter, 120, 1580, W - 240)
  if (r.path) x.fillText(`Путь: ${r.path}`, 120, 1660)
  // прозвище — плашкой
  x.textAlign = 'center'
  x.font = '800 60px Rubik, sans-serif'
  const nw = x.measureText(r.nick).width + 80
  x.fillStyle = '#f5b700'
  x.beginPath()
  x.roundRect(W / 2 - nw / 2, 500, nw, 100, 50)
  x.fill()
  x.stroke()
  x.fillStyle = ink
  x.fillText(r.nick, W / 2, 572)
  x.font = '700 44px Rubik, sans-serif'
  x.fillText(`Сыграй: ${SITE}`, W / 2, 1850)
  return cv
}

/** Отдать картинку: системное «Поделиться» на телефоне, иначе скачать файл */
export async function shareCard(cv: HTMLCanvasElement, text: string): Promise<'shared' | 'downloaded'> {
  const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Картинка не собралась'))), 'image/png'))
  const file = new File([blob], 'stall-to-chain.png', { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text })
      return 'shared'
    } catch {
      // отменил — тогда просто скачаем
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'stall-to-chain.png'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  return 'downloaded'
}

// ───────────── ссылка-вызов ─────────────

export interface Challenge {
  seed: number
  day: number
  value: number
  name: string
  mods?: GameMods
  /** испытание дня: дата */
  date?: string
}

const b64 = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))

/** Имя из чужой ссылки: только буквы, цифры, пробел и дефис, до 16 знаков */
export function cleanName(s: unknown): string {
  if (typeof s !== 'string') return 'Друг'
  const t = s.normalize('NFC').replace(/<[^>]*>?/g, '').replace(/[^\p{L}\p{N} \-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16)
  return t || 'Друг'
}

export function encodeChallenge(c: Challenge): string {
  return b64(JSON.stringify({ v: 1, s: c.seed, d: c.day, w: Math.round(c.value), n: cleanName(c.name), m: c.mods, t: c.date }))
}

/** Разобрать код из ссылки. null — испорчен или подделан: игра откроется как обычно */
export function decodeChallenge(code: string | null): Challenge | null {
  if (!code || code.length > 400 || !/^[A-Za-z0-9_-]+$/.test(code)) return null
  try {
    const o = JSON.parse(unb64(code)) as Record<string, unknown>
    if (!o || typeof o !== 'object' || o.v !== 1) return null
    const int = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null)
    const seed = int(o.s, 1, 999_999_999)
    const day = int(o.d, 2, 2000)
    const value = typeof o.w === 'number' && Number.isFinite(o.w) && Math.abs(o.w) <= 1e12 ? Math.round(o.w) : null
    if (seed === null || day === null || value === null) return null
    const m = o.m && typeof o.m === 'object' ? (o.m as Record<string, unknown>) : null
    const mods: GameMods | undefined = m ? { rent: m.rent === true || undefined, oneSupplier: m.oneSupplier === true || undefined, noRobots: m.noRobots === true || undefined } : undefined
    const date = typeof o.t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.t) ? o.t : undefined
    return { seed, day, value, name: cleanName(o.n), mods, date }
  } catch {
    return null
  }
}

export function challengeUrl(c: Challenge): string {
  return `${location.origin}${location.pathname}?c=${encodeChallenge(c)}`
}

// ───────────── испытание дня ─────────────

export const DAILY_DAYS = 7

/** Дата берётся здесь, в интерфейсе; движок получает только зерно */
export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function dailySeed(date: string): number {
  let h = 2166136261
  for (const ch of date) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return (Math.abs(h) % 899_999_999) + 100_000
}

const BEST_KEY = 'stall-to-chain:daily-best'
export function dailyBest(date: string): number | null {
  try {
    const o = JSON.parse(ls.getItem(BEST_KEY) ?? '{}') as Record<string, number>
    return typeof o[date] === 'number' ? o[date] : null
  } catch {
    return null
  }
}
export function saveDailyBest(date: string, value: number) {
  const prev = dailyBest(date)
  if (prev !== null && prev >= value) return
  ls.setItem(BEST_KEY, JSON.stringify({ [date]: value }))
}

import { useState, type ReactNode } from 'react'
import { Mascot, UiIcon } from '../game/icons'

const TIP_KEY = (id: string) => `stall-to-chain:tip:${id}`

/** Советник-продавец сверху окна: объясняет, зачем это окно и что здесь делать. Можно свернуть. */
export function Advisor({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(() => localStorage.getItem(TIP_KEY(id)) !== 'hidden')
  const toggle = (v: boolean) => {
    setOpen(v)
    if (v) localStorage.removeItem(TIP_KEY(id))
    else localStorage.setItem(TIP_KEY(id), 'hidden')
  }
  if (!open)
    return (
      <button className="advisor-mini" onClick={() => toggle(true)} title="Показать подсказку">
        <UiIcon name="help" size={20} /> Что здесь?
      </button>
    )
  return (
    <div className="advisor">
      <Mascot size={58} />
      <div className="advisor-bubble">
        <b>{title}</b>
        <div>{children}</div>
      </div>
      <button className="gbtn small" onClick={() => toggle(false)}>
        Понятно
      </button>
    </div>
  )
}

export interface ChipOption<T extends string> {
  value: T
  label: ReactNode
  icon?: ReactNode
  disabled?: boolean
  title?: string
}

/** Ряд крупных кнопок-переключателей вместо выпадающего списка */
export function Chips<T extends string>({ value, options, onChange, label }: { value: T; options: ChipOption<T>[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="chips" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          className={`chip ${value === o.value ? 'on' : ''}`}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  )
}

/** Число с крупными кнопками − и + */
export function Stepper({ value, onChange, step = 1, min = 0, max = 9999, label, digits = 0 }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; label: string; digits?: number }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, Number(v.toFixed(digits || 0))))
  return (
    <span className="stepper">
      <button onClick={() => onChange(clamp(value - step))} disabled={value <= min} aria-label={`${label}: меньше`}>
        −
      </button>
      <input
        type="number"
        value={value}
        step={step}
        min={min}
        max={max}
        aria-label={label}
        onChange={(e) => e.target.value !== '' && onChange(clamp(Number(e.target.value)))}
      />
      <button onClick={() => onChange(clamp(value + step))} disabled={value >= max} aria-label={`${label}: больше`}>
        +
      </button>
    </span>
  )
}

/** Плитка-счёт: иконка, подпись, крупное число */
export function Tile({ icon, label, value, hint, tone, big }: { icon: ReactNode; label: string; value: string; hint?: string; tone?: 'pos' | 'neg'; big?: boolean }) {
  return (
    <div className={`tile ${big ? 'big' : ''} ${tone ?? ''}`}>
      <span className="tile-icon">{icon}</span>
      <span className="tile-text">
        <span className="tile-label">{label}</span>
        <b className={`tile-value ${tone ?? ''}`}>{value}</b>
        {hint && <span className="tile-hint">{hint}</span>}
      </span>
    </div>
  )
}

/** Переключатель «игровой вид / таблица» */
export function ViewSwitch<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <span className="seg" role="group" aria-label="Вид">
      {options.map((o) => (
        <button key={o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </span>
  )
}

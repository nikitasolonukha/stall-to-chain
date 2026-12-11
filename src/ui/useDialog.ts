import { useEffect, useRef, useState, type RefObject } from 'react'

// Клавиатура в диалогах: при открытии фокус уходит внутрь окна, Tab и Shift+Tab ходят по кругу
// только внутри, Escape закрывает верхнее окно, после закрытия фокус возвращается на кнопку, которая его открыла.

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
const stack: RefObject<HTMLElement | null>[] = []

function focusables(el: HTMLElement): HTMLElement[] {
  return [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement)
}

export function useDialog<T extends HTMLElement>(onEscape?: () => void): RefObject<T | null> {
  const ref = useRef<T>(null)
  const esc = useRef(onEscape)
  esc.current = onEscape
  // кнопку-источник запоминаем при первой отрисовке: к эффекту autoFocus внутри окна уже перехватит фокус
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))
  useEffect(() => {
    const el = ref.current
    if (!el) return
    stack.push(ref)
    // первым получает фокус элемент с data-autofocus, иначе первый интерактивный, иначе само окно
    const first = el.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(el)[0]
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
    if (!el.contains(document.activeElement)) (first ?? el).focus({ preventScroll: true })

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== ref) return
      if (e.key === 'Escape' && esc.current) {
        e.preventDefault()
        e.stopPropagation()
        esc.current()
        return
      }
      if (e.key !== 'Tab') return
      const list = focusables(el)
      if (!list.length) {
        e.preventDefault()
        el.focus()
        return
      }
      const i = list.indexOf(document.activeElement as HTMLElement)
      const outside = !el.contains(document.activeElement)
      if (e.shiftKey && (i <= 0 || outside)) {
        e.preventDefault()
        list[list.length - 1].focus()
      } else if (!e.shiftKey && (i === list.length - 1 || outside)) {
        e.preventDefault()
        list[0].focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      const at = stack.indexOf(ref)
      if (at >= 0) stack.splice(at, 1)
      // возвращаем фокус туда, откуда открыли окно, если та кнопка ещё на экране
      if (opener && opener.isConnected && (!document.activeElement || document.activeElement === document.body || el.contains(document.activeElement))) {
        opener.focus({ preventScroll: true })
      }
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return ref
}

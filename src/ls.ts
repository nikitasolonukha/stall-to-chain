// localStorage, который не роняет игру: в Safari с запретом cookie он бросает уже при обращении,
// а при переполнении — на записи. Тогда игра работает без него: подсказки и часы просто не запоминаются.
function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export const ls = {
  getItem(key: string): string | null {
    try {
      return store()?.getItem(key) ?? null
    } catch {
      return null
    }
  },
  /** false — не записалось */
  setItem(key: string, value: string): boolean {
    try {
      const s = store()
      if (!s) return false
      s.setItem(key, value)
      return true
    } catch {
      return false
    }
  },
  removeItem(key: string): void {
    try {
      store()?.removeItem(key)
    } catch {
      // нечего удалять
    }
  },
}

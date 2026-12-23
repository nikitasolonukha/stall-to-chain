import { Component, type ReactNode } from 'react'
import { get, set } from 'idb-keyval'
import { newGame } from './store'

/** Если игра всё же упала при отрисовке — не белый экран, а объяснение и выход: сохранение откладывается копией */
export class Crash extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null }
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) }
  }
  componentDidCatch(e: unknown) {
    console.error('Игра упала', e)
  }
  restart = async () => {
    const saved = await get('stall-to-chain:v1').catch(() => undefined)
    if (saved !== undefined) await set('stall-to-chain:v1:unreadable', saved).catch(() => undefined)
    await newGame()
    this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="crash" role="alert">
        <h1>Что-то сломалось</h1>
        <p>Игра не смогла открыть сохранение. Его копия будет отложена, а вы начнёте заново. Если повторится — напишите автору.</p>
        <button className="gbtn green" onClick={() => void this.restart()}>
          Начать заново
        </button>
        <button className="gbtn" onClick={() => location.reload()}>
          Попробовать ещё раз
        </button>
        <small>{this.state.error}</small>
      </div>
    )
  }
}

import { Component, type ReactNode } from 'react'
import { restartAfterCrash } from './store'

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
    await restartAfterCrash()
    this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="crash" role="alert">
        <h1>Что-то сломалось</h1>
        <p>В игре произошла ошибка. Можно попробовать ещё раз или начать заново: копия сохранения будет отложена. Если повторится — напишите автору.</p>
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

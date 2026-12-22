// Запасная копия при закрытии вкладки. Полное состояние поздней игры — 11–15 млн символов (чеки за 30 дней),
// в localStorage оно не влезает. Поэтому в копию идёт состояние без журнала и только операции,
// которых ещё нет в последнем удачном сохранении IndexedDB; при загрузке журнал собирается обратно.

import type { GameState, Operation } from './engine/types'

export interface Pending {
  t: number
  /** последняя операция того сохранения IndexedDB, к которому дописывается хвост */
  baseLastId: number
  /** первая операция журнала на момент копии: всё раньше свернулось в архив */
  firstId: number | null
  tail: Operation[]
  game: Omit<GameState, 'ops'> & { ops?: undefined }
}

export const lastOpId = (g: GameState): number => (g.ops.length ? g.ops[g.ops.length - 1].id : 0)

export function packPending(game: GameState, baseLastId: number, t: number): string {
  const tail = game.ops.filter((o) => o.id > baseLastId)
  const { ops: _ops, ...rest } = game
  void _ops
  const p: Pending = { t, baseLastId, firstId: game.ops[0]?.id ?? null, tail, game: rest }
  return JSON.stringify(p)
}

/** Собрать игру из основного сохранения и копии. null — копия не подходит к этому сохранению */
export function unpackPending(raw: string, saved: GameState | undefined): GameState | null {
  const p = JSON.parse(raw) as { baseLastId?: number; firstId?: number | null; tail?: Operation[]; game?: GameState }
  if (!p || typeof p !== 'object' || !p.game || typeof p.game !== 'object') return null
  // копия старого вида (версия 1): целое состояние
  if (p.baseLastId === undefined) return Array.isArray(p.game.ops) ? p.game : null
  if (!Array.isArray(p.tail)) return null
  const base = saved && Array.isArray(saved.ops) ? saved.ops : []
  // хвост дописывается только к той же игре и к сохранению не старше того, после которого сделана копия
  if (!saved || saved.archiveId !== p.game.archiveId || lastOpId(saved) < p.baseLastId) return null
  const first = p.firstId
  if (first === null || first === undefined) return { ...p.game, ops: [] }
  const ops: Operation[] = base.filter((o) => o.id >= first)
  const known = ops.length ? ops[ops.length - 1].id : 0
  for (const o of p.tail) if (o.id > known) ops.push(o)
  return { ...p.game, ops }
}

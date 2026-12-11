import { useMemo, useState } from 'react'
import { availableProducts } from '../engine/engine'
import { filterOps, type OpFilter } from '../engine/reports'
import type { GameState, Operation, OpSource, OpType } from '../engine/types'
import { CATEGORY_LABEL, OP_TYPE_LABEL, SOURCE_LABEL, opGoods, rub, signed } from './format'

const PAGE = 50

export function OpsTab({ game, rev }: { game: GameState; rev: number }) {
  const [f, setF] = useState<OpFilter>({ type: 'all', storeId: 'all', source: 'all', productId: 'all', fromDay: 1, toDay: 9999, search: '' })
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<number | null>(null)

  // Состояние меняется на месте, поэтому пересчёт привязан к номеру ревизии
  const found = useMemo(() => filterOps(game.ops, f), [rev, f]) // eslint-disable-line react-hooks/exhaustive-deps
  const totals = useMemo(() => {
    let money = 0
    let unitsIn = 0
    let unitsOut = 0
    for (const op of found) {
      money += op.amount
      for (const l of op.lines) {
        if (f.productId !== 'all' && l.productId !== f.productId) continue
        if (l.qty > 0) unitsIn += l.qty
        else unitsOut += -l.qty
      }
    }
    return { money, unitsIn, unitsOut }
  }, [found, f.productId])

  const pages = Math.max(1, Math.ceil(found.length / PAGE))
  const cur = Math.min(page, pages - 1)
  const shown = found.slice(cur * PAGE, cur * PAGE + PAGE)
  const set = (patch: Partial<OpFilter>) => {
    setF({ ...f, ...patch })
    setPage(0)
  }
  const storeName = (id: string | null) => (id ? (game.stores.find((s) => s.id === id)?.name ?? id) : 'вся компания')

  return (
    <div className="tab-body">
      <div className="filters">
        <input type="search" placeholder="Поиск: товар, №, примечание" value={f.search} onChange={(e) => set({ search: e.target.value })} aria-label="Поиск по операциям" />
        <select value={f.type} onChange={(e) => set({ type: e.target.value as OpType | 'all' })} aria-label="Тип операции">
          <option value="all">Все типы</option>
          {Object.entries(OP_TYPE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={f.storeId} onChange={(e) => set({ storeId: e.target.value })} aria-label="Магазин">
          <option value="all">Все магазины</option>
          {game.stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select value={f.productId} onChange={(e) => set({ productId: e.target.value })} aria-label="Товар">
          <option value="all">Все товары</option>
          {availableProducts(game).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select value={f.source} onChange={(e) => set({ source: e.target.value as OpSource | 'all' })} aria-label="Кто провёл">
          <option value="all">Кто угодно</option>
          {Object.entries(SOURCE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <label className="day-range">
          дни
          <input type="number" min={1} value={f.fromDay} onChange={(e) => set({ fromDay: Number(e.target.value) || 1 })} aria-label="С дня" />
          –
          <input type="number" min={1} value={f.toDay === 9999 ? game.day : f.toDay} onChange={(e) => set({ toDay: Number(e.target.value) || 9999 })} aria-label="По день" />
        </label>
      </div>

      <div className="sumbar">
        <span>
          Найдено <strong>{found.length.toLocaleString('ru-RU')}</strong> из {game.ops.length.toLocaleString('ru-RU')} операций
        </span>
        <span>
          Движение денег: <strong className={totals.money >= 0 ? 'pos' : 'neg'}>{signed(totals.money)}</strong>
        </span>
        <span>
          Товар: пришло <strong>{totals.unitsIn}</strong>, ушло <strong>{totals.unitsOut}</strong> шт.
        </span>
      </div>

      <div className="table-wrap">
        <table className="table ops">
          <thead>
            <tr>
              <th>№</th>
              <th>День</th>
              <th>Тип</th>
              <th>Магазин</th>
              <th>Кто</th>
              <th>Товары: изменение → остаток</th>
              <th className="r">Деньги</th>
              <th className="r">Касса после</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((op) => (
              <OpRow key={op.id} op={op} storeName={storeName} open={open === op.id} onToggle={() => setOpen(open === op.id ? null : op.id)} />
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={8} className="empty">
                  {game.ops.length ? 'Под фильтры не попала ни одна операция' : 'Операций пока нет. Закажите товар и обслужите покупателя.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="pager">
          <button className="btn ghost" disabled={cur === 0} onClick={() => setPage(0)}>
            «
          </button>
          <button className="btn ghost" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
            Назад
          </button>
          <span>
            стр. {cur + 1} из {pages}
          </span>
          <button className="btn ghost" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
            Дальше
          </button>
          <button className="btn ghost" disabled={cur >= pages - 1} onClick={() => setPage(pages - 1)}>
            »
          </button>
        </div>
      )}
    </div>
  )
}

function OpRow({ op, storeName, open, onToggle }: { op: Operation; storeName: (id: string | null) => string; open: boolean; onToggle: () => void }) {
  const label = op.type === 'expense' || op.type === 'investment' ? `${OP_TYPE_LABEL[op.type]}: ${CATEGORY_LABEL[op.category!].toLowerCase()}` : OP_TYPE_LABEL[op.type]
  return (
    <>
      <tr className={`op-${op.type} clickable`} onClick={onToggle}>
        <td data-label="№">{op.id}</td>
        <td data-label="День">{op.day}</td>
        <td data-label="Тип">
          <span className={`optype ${op.type}`}>{label}</span>
        </td>
        <td data-label="Магазин">{storeName(op.storeId)}</td>
        <td data-label="Кто">{SOURCE_LABEL[op.source]}</td>
        <td data-label="Товары" className="goods">
          {opGoods(op) || <span className="muted">—</span>}
        </td>
        <td data-label="Деньги" className={`r ${op.amount > 0 ? 'pos' : op.amount < 0 ? 'neg' : 'muted'}`}>
          {signed(op.amount)}
        </td>
        <td data-label="Касса после" className="r">
          {rub(op.cashAfter)}
        </td>
      </tr>
      {open && (
        <tr className="op-detail">
          <td colSpan={8}>
            <div>Касса до: {rub(op.cashAfter - op.amount)} → после: {rub(op.cashAfter)}</div>
            {op.lines.map((l) => (
              <div key={l.productId}>
                {l.productId}: {l.qty > 0 ? `+${l.qty}` : l.qty} шт. по {rub(l.unitPrice)}
                {l.unitCost !== undefined && `, себестоимость ${rub(l.unitCost)}`}; остаток {l.stockAfter - l.qty} → {l.stockAfter}
              </div>
            ))}
            {op.ownerDelta && <div>Кошелёк владельца: +{rub(op.ownerDelta)}</div>}
            {op.ruleIds && <div>Создано правилами: {op.ruleIds.join(', ')}</div>}
            {op.deliveryId && <div>Поставка №{op.deliveryId}</div>}
            {op.note && <div>{op.note}</div>}
          </td>
        </tr>
      )}
    </>
  )
}

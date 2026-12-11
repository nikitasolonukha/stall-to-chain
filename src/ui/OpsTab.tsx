import { useMemo, useState } from 'react'
import { PRODUCTS } from '../engine/catalog'
import { availableProducts, JOURNAL_DAYS } from '../engine/engine'
import { filterOps, type OpFilter } from '../engine/reports'
import type { GameState, Operation, OpSource, OpType } from '../engine/types'
import { ProductIcon, UiIcon, type UiIconName } from '../game/icons'
import { CATEGORY_LABEL, OP_TYPE_LABEL, SOURCE_LABEL, opGoods, pname, rub, signed } from './format'
import { Advisor, Chips, Tile, ViewSwitch } from './kit'

const PAGE = 40

export function opIcon(op: Operation): UiIconName {
  switch (op.type) {
    case 'sale':
      return 'bag'
    case 'missed':
      return 'sad'
    case 'purchase':
      return 'truck'
    case 'withdrawal':
    case 'deposit':
      return 'piggy'
    case 'loan':
      return 'coin'
    case 'investment':
      return 'flag'
    case 'expense':
      return op.category === 'salary' ? 'worker' : op.category === 'delivery' ? 'truck' : 'store'
  }
}

const TYPE_ICON: Record<OpType, UiIconName> = { sale: 'bag', missed: 'sad', purchase: 'truck', expense: 'store', investment: 'flag', withdrawal: 'piggy', deposit: 'piggy', loan: 'coin' }

export function OpsTab({ game, rev }: { game: GameState; rev: number }) {
  const [f, setF] = useState<OpFilter>({ type: 'all', storeId: 'all', source: 'all', productId: 'all', fromDay: 1, toDay: 9999, search: '' })
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const [more, setMore] = useState(false)
  const [view, setView] = useState<'feed' | 'table'>('feed')

  // Состояние меняется на месте, поэтому пересчёт привязан к номеру ревизии
  const found = useMemo(() => filterOps(game.ops, f), [rev, f]) // eslint-disable-line react-hooks/exhaustive-deps
  const totals = useMemo(() => {
    const q = f.search.trim().toLowerCase()
    const productHit = !!q && PRODUCTS.some((p) => p.name.toLowerCase().includes(q))
    let money = 0
    let unitsIn = 0
    let unitsOut = 0
    for (const op of found) {
      money += op.amount
      for (const l of op.lines) {
        if (f.productId !== 'all' && l.productId !== f.productId) continue
        // при поиске по названию товара считаем только его строки, а не весь чек
        if (q && productHit && !pname(l.productId).toLowerCase().includes(q)) continue
        if (l.qty > 0) unitsIn += l.qty
        else unitsOut += -l.qty
      }
    }
    return { money, unitsIn, unitsOut }
  }, [found, f.productId, f.search])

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
      <Advisor id="ops" title="Журнал: каждая копейка и каждая штука">
        Здесь записано всё, что случилось: продажи, поставки, аренда, кто ушёл без покупки. У каждой записи видно, сколько стало в кассе и на полке.
        Нажмите на запись, чтобы раскрыть подробности. Ищите по товару или номеру, отбирайте кнопками ниже.
      </Advisor>

      <div className="tiles three">
        <Tile icon={<UiIcon name="book" size={32} />} label="Найдено записей" value={found.length.toLocaleString('ru-RU')} hint={`из ${game.ops.length.toLocaleString("ru-RU")} за последние ${JOURNAL_DAYS} дн.${game.opsMade > game.ops.length ? ` (всего за игру ${game.opsMade.toLocaleString("ru-RU")}, старые дни свёрнуты в итоги отчёта)` : ""}`} />
        <Tile icon={<UiIcon name="coin" size={32} />} label="Движение денег" value={signed(totals.money)} tone={totals.money >= 0 ? 'pos' : 'neg'} />
        <Tile icon={<UiIcon name="box" size={32} />} label="Товар" value={`+${totals.unitsIn} / −${totals.unitsOut} шт.`} hint="пришло / ушло" />
      </div>

      <div className="search-row">
        <label className="search">
          <UiIcon name="search" size={22} />
          <input type="search" placeholder="Поиск: товар, №, примечание" value={f.search} onChange={(e) => set({ search: e.target.value })} aria-label="Поиск по операциям" />
        </label>
        <button className={`gbtn ${more ? 'on' : ''}`} onClick={() => setMore(!more)} aria-expanded={more}>
          Ещё фильтры
        </button>
        <ViewSwitch value={view} onChange={setView} options={[{ value: 'feed', label: 'Лента' }, { value: 'table', label: 'Таблица' }]} />
      </div>

      <Chips
        label="Тип операции"
        value={f.type}
        onChange={(v) => set({ type: v })}
        options={[{ value: 'all' as OpType | 'all', label: 'Все' }, ...(Object.keys(OP_TYPE_LABEL) as OpType[]).map((k) => ({ value: k, label: OP_TYPE_LABEL[k], icon: <UiIcon name={TYPE_ICON[k]} size={18} /> }))]}
      />
      <Chips
        label="Кто провёл"
        value={f.source}
        onChange={(v) => set({ source: v })}
        options={[{ value: 'all' as OpSource | 'all', label: 'Кто угодно' }, ...(Object.keys(SOURCE_LABEL) as OpSource[]).map((k) => ({ value: k, label: SOURCE_LABEL[k] }))]}
      />
      {more && (
        <div className="more-filters">
          {game.stores.length > 1 && (
            <Chips label="Магазин" value={f.storeId} onChange={(v) => set({ storeId: v })} options={[{ value: 'all', label: 'Все точки' }, ...game.stores.map((s) => ({ value: s.id, label: s.name }))]} />
          )}
          <Chips
            label="Товар"
            value={f.productId}
            onChange={(v) => set({ productId: v })}
            options={[{ value: 'all', label: 'Все товары' }, ...availableProducts(game).map((p) => ({ value: p.id, label: p.name, icon: <ProductIcon id={p.id} size={20} /> }))]}
          />
          <label className="day-range">
            дни с
            <input type="number" min={1} value={f.fromDay} onChange={(e) => set({ fromDay: Number(e.target.value) || 1 })} aria-label="С дня" />
            по
            <input type="number" min={1} value={f.toDay === 9999 ? game.day : f.toDay} onChange={(e) => set({ toDay: Number(e.target.value) || 9999 })} aria-label="По день" />
          </label>
        </div>
      )}

      {shown.length === 0 && <p className="empty">{game.ops.length ? 'Под фильтры не попала ни одна запись' : 'Записей пока нет. Закажите товар и обслужите покупателя.'}</p>}

      {view === 'feed' ? (
        <div className="receipts">
          {shown.map((op) => (
            <Receipt key={op.id} op={op} storeName={storeName} open={open === op.id} onToggle={() => setOpen(open === op.id ? null : op.id)} />
          ))}
        </div>
      ) : (
        shown.length > 0 && (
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
                  <tr key={op.id} className={`op-${op.type}`}>
                    <td data-label="№">{op.id}</td>
                    <td data-label="День">{op.day}</td>
                    <td data-label="Тип">
                      <span className={`optype ${op.type}`}>{typeLabel(op)}</span>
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
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {pages > 1 && (
        <div className="pager">
          <button className="gbtn small" disabled={cur === 0} onClick={() => setPage(0)} aria-label="В начало">
            «
          </button>
          <button className="gbtn small" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
            Назад
          </button>
          <span>
            стр. {cur + 1} из {pages}
          </span>
          <button className="gbtn small" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
            Дальше
          </button>
          <button className="gbtn small" disabled={cur >= pages - 1} onClick={() => setPage(pages - 1)} aria-label="В конец">
            »
          </button>
        </div>
      )}
    </div>
  )
}

function typeLabel(op: Operation): string {
  return op.type === 'expense' || op.type === 'investment' ? `${OP_TYPE_LABEL[op.type]}: ${CATEGORY_LABEL[op.category!].toLowerCase()}` : OP_TYPE_LABEL[op.type]
}

function Receipt({ op, storeName, open, onToggle }: { op: Operation; storeName: (id: string | null) => string; open: boolean; onToggle: () => void }) {
  return (
    <article className={`receipt ${op.type}`}>
      <button className="receipt-main" onClick={onToggle} aria-expanded={open}>
        <span className="receipt-icon">
          <UiIcon name={opIcon(op)} size={30} />
        </span>
        <span className="receipt-text">
          <b>{typeLabel(op)}</b>
          <span className="small muted">
            №{op.id} · день {op.day} · {storeName(op.storeId)} · {SOURCE_LABEL[op.source]}
          </span>
          <span className="receipt-goods">
            {op.lines.map((l) => (
              <span key={l.productId} className="gchip" title={pname(l.productId)}>
                <ProductIcon id={l.productId} size={20} />
                {l.qty > 0 ? `+${l.qty}` : `×${-l.qty}`}
                <span className="muted">→{l.stockAfter}</span>
              </span>
            ))}
            {op.missed?.map((m) => (
              <span key={`m${m.productId}`} className="gchip miss" title={`Не было: ${pname(m.productId)}`}>
                <ProductIcon id={m.productId} size={20} />
                нет ×{m.qty}
              </span>
            ))}
          </span>
        </span>
        <span className="receipt-money">
          <b className={op.amount > 0 ? 'pos' : op.amount < 0 ? 'neg' : 'muted'}>{signed(op.amount)}</b>
          <span className="small muted">касса {rub(op.cashAfter)}</span>
        </span>
      </button>
      {open && (
        <div className="receipt-detail small">
          <div>
            Касса до: {rub(op.cashAfter - op.amount)} → после: {rub(op.cashAfter)}
          </div>
          {op.lines.map((l) => (
            <div key={l.productId}>
              {pname(l.productId)}: {l.qty > 0 ? `+${l.qty}` : l.qty} шт. по {rub(l.unitPrice)}
              {l.unitCost !== undefined && `, себестоимость ${rub(l.unitCost)}`}; остаток {l.stockAfter - l.qty} → {l.stockAfter}
            </div>
          ))}
          {op.ownerDelta ? <div>Кошелёк владельца: {signed(op.ownerDelta)}</div> : null}
          {op.loanDelta ? <div>Долг по кредиту: {signed(op.loanDelta)}</div> : null}
          {op.ruleIds && <div>Создано правилами: {op.ruleIds.join(', ')}</div>}
          {op.deliveryId && <div>Поставка №{op.deliveryId}</div>}
          {op.note && <div>{op.note}</div>}
        </div>
      )}
    </article>
  )
}

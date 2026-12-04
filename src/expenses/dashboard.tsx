import { useState } from 'react'
import type { CSSProperties } from 'react'

import { BudgetDialog, MonthSettingsDialog } from './budget-dialog'
import { RecordDialog } from './record-dialog'
import { copyMonth } from './functions'
import { signOut } from './login-functions'
import { categoryKey, dayLabel, entryTypes, formatMoney, isMonth, labels, monthLabel, shiftMonth, signedAmount, today } from './model'
import type { BudgetLine, EntryType, LedgerEntry, LedgerType, MonthData } from './model'

const outflows = ['bills', 'expenses', 'debt', 'savings'] as const
const allocation = [...outflows, 'remaining'] as const
const colors = {
  income: 'var(--save)', bills: 'var(--bills)', expenses: 'var(--spend)',
  debt: 'var(--debt)', savings: 'var(--save)', remaining: 'var(--left)',
  uncategorized: 'var(--ink-2)',
}

type Filter = { type: LedgerType | 'all'; category?: string }
type Editor =
  | { kind: 'record'; record?: LedgerEntry }
  | { kind: 'budget'; group: EntryType; line?: BudgetLine }
  | { kind: 'settings' }

const addLabel: Record<EntryType, string> = {
  income: 'Add income', bills: 'Add bill', expenses: 'Add expense category',
  debt: 'Add debt', savings: 'Add savings goal',
}

export function Dashboard({
  data, onMonthChange, onRecordsChange,
}: {
  data: MonthData
  onMonthChange: (month: string) => void
  onRecordsChange: () => Promise<void>
}) {
  const [filter, setFilter] = useState<Filter>({ type: 'all' })
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const [budgetGroup, setBudgetGroup] = useState<(typeof outflows)[number]>('expenses')
  const [copying, setCopying] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [status, setStatus] = useState('')
  const money = (cents: number) => formatMoney(cents, data.currency)
  const currentMonth = today().slice(0, 7)
  const previous = shiftMonth(data.month, -1)
  const next = shiftMonth(data.month, 1)
  const options = Array.from(new Set([previous, data.month, next, currentMonth, ...data.importedMonths]))
    .filter(isMonth).sort().reverse()
  const spent = outflows.reduce((sum, type) => sum + data.totals[type], 0)
  const remaining = data.totals.income - spent
  const amounts = { ...data.totals, remaining }
  const scaleTotal = allocation.reduce((sum, type) => sum + Math.max(0, amounts[type]), 0)
  const query = search.trim().toLowerCase()
  const entries = data.entries.filter((entry) => (
    (filter.type === 'all' || filter.type === entry.type)
    && (!filter.category || categoryKey(entry.category) === categoryKey(filter.category))
    && (!query || [entry.description, entry.category, entry.notes].some((value) => value.toLowerCase().includes(query)))
  )).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  const ledgerGroups = new Map<string, LedgerEntry[]>()
  for (const entry of entries) {
    const date = entry.date ? dayLabel(entry.date) : entry.dateLabel || 'Undated'
    const day = ledgerGroups.get(date) ?? []
    day.push(entry)
    ledgerGroups.set(date, day)
  }

  function selectBudget(type: EntryType, category?: string) {
    setFilter((previous) => previous.type === type && previous.category === category
      ? { type: 'all' } : { type, category })
  }

  function clearFilters() {
    setFilter({ type: 'all' })
    setSearch('')
  }

  async function onSignOut() {
    setSigningOut(true)
    try {
      await signOut()
      window.location.reload()
    } catch {
      setStatus('Could not sign out. Try again.')
      setSigningOut(false)
    }
  }

  async function onSaved(message: string) {
    if (editor?.kind === 'budget' || (editor?.kind === 'record' && !editor.record)) clearFilters()
    setStatus(message)
    setEditor(null)
    try {
      await onRecordsChange()
    } catch {
      setStatus('Saved. Reload to see the updated month.')
    }
  }

  async function onCopyPreviousMonth() {
    setCopying(true)
    setStatus('')
    try {
      const result = await copyMonth({ data: data.month })
      if (result.error !== null) {
        setStatus(result.error)
        return
      }
      const { records, budgetLines } = result
      setStatus(records || budgetLines
        ? `Copied ${records} recurring ${records === 1 ? 'record' : 'records'} and ${budgetLines} budget ${budgetLines === 1 ? 'line' : 'lines'}.`
        : 'No new recurring records or budget lines to copy.')
      await onRecordsChange()
    } catch {
      setStatus('Could not confirm the copy. Reload to check the month or try again.')
    } finally {
      setCopying(false)
    }
  }

  function editRecord(record?: LedgerEntry) {
    setStatus('')
    setEditor({ kind: 'record', record })
  }

  return (
    <main className="wrap">
      <header className="top">
        <h1 className="brand">
          <span className="brand-mark" aria-hidden="true">
            {outflows.map((type) => <i key={type} style={{ background: colors[type] }} />)}
          </span>
          Expenses
        </h1>
        <div className="tools">
          <div className="month" aria-label="Month navigation" role="group">
            <button type="button" aria-label="Previous month" disabled={!isMonth(previous)}
              onClick={() => onMonthChange(previous)}>‹</button>
            <select aria-label="Month" value={data.month} onChange={(event) => onMonthChange(event.target.value)}>
              {options.map((month) => <option key={month} value={month}>{monthLabel(month)}</option>)}
            </select>
            <button type="button" aria-label="Next month" disabled={!isMonth(next)}
              onClick={() => onMonthChange(next)}>›</button>
          </div>
          <button type="button" className="action" onClick={() => onMonthChange(today().slice(0, 7))}>Today</button>
          <button type="button" className="action" onClick={() => setEditor({ kind: 'settings' })}>Month settings</button>
          {data.importedMonths.includes(previous) && (
            <button type="button" className="action" disabled={copying} onClick={onCopyPreviousMonth}>
              {copying ? 'Copying…' : 'Copy previous month'}
            </button>
          )}
          <button type="button" className="action primary" onClick={() => editRecord()}>
            Add record
          </button>
          <button type="button" className="action sign-out" disabled={signingOut} onClick={onSignOut}>Sign out</button>
        </div>
      </header>
      {status && <p role="status" className="status month-status">{status}</p>}

      <section className="allot" aria-labelledby="allocation-title">
        <div className="headline">
          <h2 id="allocation-title"><strong>{data.title}</strong> income allocation</h2>
          <div className="left"><strong className="cond">{money(remaining)}</strong> {remaining < 0 ? 'balance' : 'left'}</div>
        </div>
        <div className={'strip' + (filter.type !== 'all' ? ' focused' : '')} role="group" aria-label="Income allocation">
          {scaleTotal ? allocation.map((type) => {
            const amount = amounts[type]
            if (amount <= 0) return null
            const share = amount / scaleTotal
            const title = type === 'remaining' ? 'Left' : labels[type]
            const style = { flexGrow: amount } as CSSProperties
            const className = 'seg' + (share < .08 ? ' narrow' : share < .15 ? ' tight' : '')
            const content = <><span className="lab">{title}</span><strong className="amt cond">{money(amount)}</strong></>
            return type === 'remaining'
              ? <div key={type} className={className} style={style} data-k={type}
                  aria-label={title + ': ' + money(amount)}>{content}</div>
              : <button key={type} className={className} style={style} data-k={type}
                  aria-label={title + ': ' + money(amount)} aria-pressed={filter.type === type}
                  onClick={() => selectBudget(type)}>{content}</button>
          }) : <p className="quiet">No activity for {monthLabel(data.month)}.</p>}
        </div>
        <div className="scale"><span>{money(0)}</span><span>{money(scaleTotal)}</span></div>
        <ul className="legend">
          {allocation.map((type) => (
            <li key={type}><i style={{ background: colors[type] }} aria-hidden="true" />
              <span>{type === 'remaining' ? 'Left' : labels[type]}</span><strong>{money(amounts[type])}</strong>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid">
        <div className="budget-stack">
          <IncomeSection lines={data.budgets.filter((line) => line.type === 'income')} actualTotal={data.totals.income}
            money={money} edit={(line) => setEditor({ kind: 'budget', group: 'income', line })} />
          <section className="panel" aria-labelledby="budget-title">
            <h2 id="budget-title">Budget vs actual</h2>
            <p className="sub">Outflow {money(spent)}</p>
            <div className="filters" role="group" aria-label="Budget groups">
              {outflows.map((type) => (
                <button type="button" key={type} className="chip" aria-pressed={budgetGroup === type}
                  onClick={() => setBudgetGroup(type)}>{labels[type]}</button>
              ))}
            </div>
            <div className="budget-group-heading">
              <h3 className="gh">{labels[budgetGroup]}</h3>
              <button type="button" className="action small-action"
                onClick={() => setEditor({ kind: 'budget', group: budgetGroup })}>{addLabel[budgetGroup]}</button>
            </div>
            {data.budgets.some((line) => line.type === budgetGroup) ? (
              <ul className="group">
                {data.budgets.filter((line) => line.type === budgetGroup).map((line) => (
                  <BudgetRow key={line.id} line={line} money={money}
                    pressed={filter.type === line.type && filter.category === line.label}
                    onSelect={() => selectBudget(line.type, line.label)}
                    onEdit={() => setEditor({ kind: 'budget', group: line.type, line })} />
                ))}
              </ul>
            ) : <p className="quiet">No budget items in this group yet.</p>}
            <CashFlow data={data} money={money} />
          </section>
        </div>

        <section className="panel" aria-labelledby="ledger-title">
          <div className="lhead"><h2 id="ledger-title">Ledger</h2></div>
          <div className="filters" role="group" aria-label="Filter by record type">
            {(['all', ...entryTypes, ...(data.entries.some((entry) => entry.type === 'uncategorized')
              ? ['uncategorized'] as const : [])] as const).map((type) => (
              <button key={type} type="button" className="chip" aria-pressed={filter.type === type && !filter.category}
                onClick={() => setFilter({ type })}>
                {type !== 'all' && <i style={{ background: colors[type] }} aria-hidden="true" />}
                {type === 'all' ? 'All' : labels[type]}
              </button>
            ))}
          </div>
          <div className="search">
            <input type="search" aria-label="Search records" placeholder="Search records"
              value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          {filter.category && <p className="active-cat">
            Showing {filter.category} <button type="button" onClick={() => setFilter({ type: 'all' })}>Clear category</button>
          </p>}
          {ledgerGroups.size ? Array.from(ledgerGroups, ([day, dayEntries]) => (
            <div key={day}>
              <h3 className="dh"><span>{day}</span><span>{money(dayEntries.reduce((sum, entry) => sum + signedAmount(entry), 0))}</span></h3>
              <ul className="day">
                {dayEntries.map((entry) => (
                  <li key={entry.id} className="tx" style={{ '--c': colors[entry.type] } as CSSProperties}>
                    <i className="dot" aria-hidden="true" />
                    <div className="detail">
                      <strong>{entry.description}</strong>
                      <small>{entry.category === entry.description ? labels[entry.type] : entry.category}</small>
                      {entry.notes && <small className="entry-note">{entry.notes}</small>}
                      {entry.eachMonth && <small className="repeating">Each month</small>}
                    </div>
                    <div className="record-actions">
                      <span className={'a' + (signedAmount(entry) > 0 ? ' in' : '')}>
                        {entry.amountCents === null ? entry.amountLabel || '—' : money(signedAmount(entry))}
                      </span>
                      <button type="button" className="edit-record" aria-label={'Edit ' + entry.description}
                        onClick={() => editRecord(entry)}>Edit</button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )) : <div className="empty">
            <p>{data.entries.length ? 'No records match these filters.' : 'No records for this month yet.'}</p>
            {data.entries.length > 0 && <button type="button" onClick={clearFilters}>Clear filters</button>}
          </div>}
          <div className="lfoot" aria-live="polite">
            <span>{entries.length} {entries.length === 1 ? 'record' : 'records'}</span>
            <b>{money(entries.reduce((sum, entry) => sum + signedAmount(entry), 0))}</b>
          </div>
        </section>
      </div>
      {editor?.kind === 'record' && <RecordDialog month={data.month} budgets={data.budgets} currency={data.currency}
        record={editor.record} onClose={() => setEditor(null)} onSaved={onSaved} />}
      {editor?.kind === 'budget' && <BudgetDialog month={data.month} currency={data.currency} group={editor.group}
        line={editor.line} onClose={() => setEditor(null)} onSaved={onSaved} />}
      {editor?.kind === 'settings' && <MonthSettingsDialog data={data} onClose={() => setEditor(null)}
        onSaved={onSaved} onMonthChange={onMonthChange} />}
    </main>
  )
}

function IncomeSection({ lines, actualTotal, money, edit }: {
  lines: BudgetLine[]
  actualTotal: number
  money: (cents: number) => string
  edit: (line?: BudgetLine) => void
}) {
  const planned = lines.flatMap((line) => line.planned === null ? [] : [line.planned])
  const plannedTotal = planned.length ? planned.reduce((sum, amount) => sum + amount, 0) : null

  return (
    <section className="panel" aria-labelledby="income-title">
      <div className="budget-group-heading">
        <h2 id="income-title">Income</h2>
        <button type="button" className="action small-action" onClick={() => edit()}>{addLabel.income}</button>
      </div>
      {lines.length ? (
        <table className="income-table" aria-labelledby="income-title">
          <thead>
            <tr><th scope="col">Income source</th><th scope="col">Budget</th><th scope="col">Actual</th>
              <th scope="col" aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.id}>
                <th scope="row">{line.label}</th>
                <td>{line.planned === null ? '—' : money(line.planned)}</td>
                <td>{line.actual === null ? '—' : money(line.actual)}</td>
                <td><button className="edit-record" type="button" aria-label={'Edit income ' + line.label}
                  onClick={() => edit(line)}>Edit</button></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{plannedTotal === null ? '—' : money(plannedTotal)}</td>
              <td>{money(actualTotal)}</td><td />
            </tr>
          </tfoot>
        </table>
      ) : <p className="quiet">No income for this month yet.</p>}
    </section>
  )
}

function BudgetRow({
  line, pressed, onSelect, onEdit, money,
}: { line: BudgetLine; pressed: boolean; onSelect: () => void; onEdit: () => void; money: (cents: number) => string }) {
  const { planned } = line
  const actual = line.actual ?? 0
  const base = Math.max(planned ?? 0, actual, 1)
  const budgetWidth = Math.max(0, planned ?? 0) / base * 100
  const actualWidth = Math.max(0, actual) / base * 100
  const over = planned !== null && actual > planned
  return (
    <li className="budget-edit-row">
      <button type="button" className="brow" aria-pressed={pressed} onClick={onSelect}>
        <span className="line"><span>{line.label}</span>
          <span className="v"><b>{line.actual === null ? '—' : money(actual)}</b> / {planned === null ? '—' : money(planned)}</span>
        </span>
        <span className="bar" aria-hidden="true" style={{ '--c': colors[line.type] } as CSSProperties}>
          <span className="fill" style={{ width: (over ? budgetWidth : actualWidth) + '%' }} />
          {over && <span className="over" style={{ left: budgetWidth + '%', width: (actualWidth - budgetWidth) + '%' }} />}
          {planned !== null && <span className="tick" style={{ left: 'min(calc(100% - 2px), ' + budgetWidth + '%)' }} />}
        </span>
        {over && <span className="note">{money(actual - planned)} over</span>}
        {(line.due || line.type === 'bills' || line.notes) && (
          <span className="budget-meta">
            {line.due && <span>Due {dayLabel(line.due)}</span>}
            {line.type === 'bills' && <span>{line.paid ? 'Paid' : 'Unpaid'}</span>}
            {line.notes && <span className="budget-notes">{line.notes}</span>}
          </span>
        )}
      </button>
      <button className="edit-record" type="button" aria-label={'Edit budget item ' + line.label} onClick={onEdit}>Edit</button>
    </li>
  )
}


function CashFlow({ data, money }: { data: MonthData; money: (cents: number) => string }) {
  const planned = (type: EntryType) => data.budgets.filter((line) => line.type === type)
    .reduce((sum, line) => sum + (line.planned ?? 0), 0)

  return (
    <details className="cash-flow">
      <summary>Cash flow</summary>
      <table className="income-table" aria-label="Cash flow">
        <thead><tr><th scope="col">Group</th><th scope="col">Budget</th><th scope="col">Actual</th></tr></thead>
        <tbody>
          {entryTypes.map((type) => (
            <tr key={type}><th scope="row">{labels[type]}</th><td>{money(planned(type))}</td><td>{money(data.totals[type])}</td></tr>
          ))}
        </tbody>
        <tfoot><tr>
          <th scope="row">Left</th>
          <td>{money(planned('income') - outflows.reduce((sum, type) => sum + planned(type), 0))}</td>
          <td>{money(data.totals.income - outflows.reduce((sum, type) => sum + data.totals[type], 0))}</td>
        </tr></tfoot>
      </table>
    </details>
  )
}

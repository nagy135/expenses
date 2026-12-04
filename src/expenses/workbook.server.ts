import { categoryKey, currencyInput, defaultCurrency, isDate, uncategorizedName } from './model'
import type { BudgetLine, EntryType, LedgerEntry, MonthData } from './model'

type Cell = { value: unknown; formula?: string; note?: string }
type Cells = Map<string, Cell>

const unsuffixedSheetYear = 2025
const months = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
]
const monthAliases: Record<string, string> = {
  jun: 'june', jul: 'july', oktober: 'october',
  januar: 'january', februar: 'february', marec: 'march',
}

export function sheetMonth(name: string) {
  const match = /^([a-z]+)(\d{4})?$/i.exec(name)
  if (!match) return null
  const raw = match[1].toLowerCase()
  const month = months.indexOf(monthAliases[raw] ?? raw) + 1
  return month ? `${match[2] ?? unsuffixedSheetYear}-${String(month).padStart(2, '0')}` : null
}

type Group = {
  type: EntryType
  label: string
  plan: string
  actual: string
  first: number
  last: number
  summary: number
}

const groups: Group[] = [
  { type: 'income', label: 'B', plan: 'E', actual: 'G', first: 24, last: 30, summary: 14 },
  { type: 'debt', label: 'B', plan: 'E', actual: 'G', first: 36, last: 42, summary: 15 },
  { type: 'bills', label: 'J', plan: 'M', actual: 'O', first: 24, last: 54, summary: 16 },
  { type: 'expenses', label: 'Q', plan: 'S', actual: 'U', first: 24, last: 54, summary: 17 },
  { type: 'savings', label: 'B', plan: 'E', actual: 'G', first: 48, last: 54, summary: 18 },
]

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function cents(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) : null
}

function archiveDate(month: string, value: unknown) {
  if (isDate(value)) return { date: value }
  const label = typeof value === 'number' ? String(value) : text(value)
  const match = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(label)
  if (match) {
    const date = `${month.slice(0, 4)}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`
    if (isDate(date)) return { date }
  }
  return { date: null, dateLabel: label }
}

export function readArchive(month: string, cells: Cells) {
  const get = (column: string, row: number) => cells.get(column + row)?.value
  const budgets: BudgetLine[] = []
  const categories = new Map<string, EntryType>()
  const totals: MonthData['totals'] = { income: 0, bills: 0, expenses: 0, debt: 0, savings: 0 }
  const manual: LedgerEntry[] = []
  const divider = [...cells].reduce((first, [address, cell]) => {
    const row = /^K([0-9]+)$/.exec(address)?.[1]
    return row && +row >= 60 && /^#{4,}$/.test(text(cell.value)) ? Math.min(first, +row) : first
  }, Number.POSITIVE_INFINITY)

  for (const group of groups) {
    totals[group.type] = cents(get('G', group.summary)) ?? 0
    for (let row = group.first; row <= group.last; row++) {
      const label = text(get(group.label, row))
      if (!label) continue
      const planned = cents(get(group.plan, row))
      const actual = cents(get(group.actual, row))
      const dueColumn = group.type === 'bills' ? 'K' : group.type === 'debt' ? 'C' : undefined
      const due = dueColumn ? archiveDate(month, get(dueColumn, row)).date : null
      const paid = group.type === 'bills' && get('I', row) === true
      const notes = [...new Set([group.label, group.plan, group.actual]
        .map((column) => cells.get(column + row)?.note).filter(Boolean))].join('\n')
      budgets.push({ label, type: group.type, planned, actual, due, paid, notes })
      const key = categoryKey(label)
      if (!categories.has(key)) categories.set(key, group.type)
      const address = group.actual + row
      if (actual && !cells.get(address)?.formula) {
        manual.push({
          id: 'archive-' + address,
          date: null,
          type: group.type,
          category: label,
          description: label,
          notes: '',
          amountCents: actual,
          eachMonth: group.type === 'income',
          direct: true,
        })
      }
    }
  }

  const entries: LedgerEntry[] = []
  for (const [address, cell] of cells) {
    const match = /^E([0-9]+)$/.exec(address)
    if (!match || Number(match[1]) < 60 || cell.value === null || cell.value === '') continue
    const row = Number(match[1])
    const category = text(get('F', row)) || uncategorizedName
    const notes = text(get('K', row))
    const amountCents = cents(cell.value)
    entries.push({
      id: 'archive-' + address,
      ...archiveDate(month, get('B', row)),
      type: categories.get(categoryKey(category)) ?? 'uncategorized',
      category,
      description: category,
      notes,
      amountCents,
      amountLabel: amountCents === null ? text(cell.value) : undefined,
      eachMonth: Number.isFinite(divider) && row < divider,
    })
  }
  for (const entry of manual) {
    const listed = entries.filter((row) => row.type === entry.type && categoryKey(row.category) === categoryKey(entry.category))
      .reduce((sum, row) => sum + (row.amountCents ?? 0), 0)
    const amountCents = (entry.amountCents ?? 0) - listed
    if (amountCents) entries.push({ ...entry, amountCents })
  }
  const sourceCurrency = text(get('E', 9))
  const currency = sourceCurrency === '€' || !sourceCurrency ? defaultCurrency : currencyInput(sourceCurrency)
  return { totals, budgets, entries, currency }
}

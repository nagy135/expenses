export const entryTypes = ['income', 'bills', 'expenses', 'debt', 'savings'] as const
export type EntryType = (typeof entryTypes)[number]
export type LedgerType = EntryType | 'uncategorized'

export const labels: Record<LedgerType, string> = {
  income: 'Income',
  bills: 'Bills',
  expenses: 'Expenses',
  debt: 'Debt',
  savings: 'Savings',
  uncategorized: 'Uncategorized',
}

export type LedgerEntry = {
  id: string
  date: string | null
  dateLabel?: string
  type: LedgerType
  category: string
  description: string
  notes: string
  amountCents: number | null
  amountLabel?: string
  eachMonth: boolean
}

export type BudgetLine = {
  label: string
  type: EntryType
  planned: number | null
  actual: number | null
}

export type MonthData = {
  month: string
  importedMonths: string[]
  totals: Record<EntryType, number>
  budgets: BudgetLine[]
  entries: LedgerEntry[]
}

export function isEntryType(value: unknown): value is EntryType {
  return entryTypes.some((type) => type === value)
}

export function isMonth(value: unknown): value is string {
  return typeof value === 'string' && /^[2-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(value)
}

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

const calendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function today() {
  return calendar.format(new Date())
}

export function shiftMonth(month: string, offset: number) {
  const [year, part] = month.split('-').map(Number)
  return new Date(Date.UTC(year, part - 1 + offset, 1)).toISOString().slice(0, 7)
}

const monthFormat = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const dateFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const amountFormat = new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' })

export const monthLabel = (month: string) => monthFormat.format(new Date(month + '-01T00:00:00Z'))
export const dayLabel = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'))
export const euros = (cents: number) => amountFormat.format(cents / 100)

export function signedAmount(entry: LedgerEntry) {
  return (entry.amountCents ?? 0) * (entry.type === 'income' ? 1 : -1)
}

export function categoryKey(value: string) {
  return value.trim().toLowerCase()
}

export function canRepeat(entry: LedgerEntry): entry is LedgerEntry & { type: EntryType; amountCents: number } {
  return isEntryType(entry.type) && entry.amountCents !== null && entry.amountCents !== 0
}

export function dateInMonth(month: string, day = 1) {
  const [year, part] = month.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, part, 0)).getUTCDate()
  return month + '-' + String(Math.min(day, lastDay)).padStart(2, '0')
}

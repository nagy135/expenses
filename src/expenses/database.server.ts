import { closeSync, mkdirSync, openSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import schema from '../../scripts/schema.sql?raw'
import { canRepeat, categoryKey, monthLabel } from './model'
import type { BudgetLine, EntryType, LedgerEntry, MonthData } from './model'
import { readArchive, sheetMonth } from './workbook.server'

let connection: DatabaseSync | undefined

export function openExpensesDatabase() {
  if (connection) return connection
  const path = resolve(process.env.EXPENSES_DB_PATH || 'data/expenses.sqlite')
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  closeSync(openSync(path, 'a', 0o600))
  const database = new DatabaseSync(path)
  try {
    database.exec(schema)
    connection = database
    return database
  } catch (error) {
    database.close()
    throw error
  }
}

type SheetRow = { gid: number; name: string }
type CellRow = { address: string; record: string }
type RecordRow = {
  id: string
  month: string
  date: string
  type: EntryType
  category: string
  description: string
  notes: string
  amount_cents: number
}
type SavedBudget = Pick<BudgetLine, 'label' | 'type' | 'planned'>

export function readLegacyMonth(month: string): { setup: BudgetLine[]; data: MonthData } {
  const database = openExpensesDatabase()
  const sheets = (database.prepare('SELECT gid, name FROM sheets ORDER BY position').all() as SheetRow[])
    .map((sheet) => ({ ...sheet, month: sheetMonth(sheet.name) }))
  const sheet = sheets.find((item) => item.month === month)
  const cells = sheet
    ? database.prepare('SELECT address, record FROM cells WHERE sheet_gid = ?').all(sheet.gid) as CellRow[]
    : []
  const archive = readArchive(month, new Map(cells.map((cell) => [cell.address, JSON.parse(cell.record)])))
  const savedBudget = database.prepare('SELECT label, type, planned FROM month_budget_lines WHERE month = ? ORDER BY rowid')
    .all(month) as SavedBudget[]
  const setup = [...archive.budgets]
  for (const line of savedBudget) {
    if (!setup.some((existing) => budgetKey(existing) === budgetKey(line))) setup.push({ ...line, actual: null })
  }
  const budgets = setup.map((line) => ({ ...line }))
  const overrides = database.prepare('SELECT record_id, each_month FROM record_recurrence WHERE month = ?').all(month) as { record_id: string; each_month: number }[]
  const recurrence = new Map(overrides.map((row) => [row.record_id, Boolean(row.each_month)]))
  const newRows = database.prepare('SELECT * FROM records WHERE month = ? ORDER BY date DESC, rowid DESC')
    .all(month) as RecordRow[]

  const entries = newRows.map((row): LedgerEntry => {
    archive.totals[row.type] += row.amount_cents
    const label = row.type === 'income' && row.category === 'Uncategorized' ? row.description : row.category
    const budget = budgets.find((line) => line.type === row.type && categoryKey(line.label) === categoryKey(label))
    if (budget) budget.actual = (budget.actual ?? 0) + row.amount_cents
    else budgets.push({ label, type: row.type, planned: null, actual: row.amount_cents })
    return {
      id: row.id,
      date: row.date,
      type: row.type,
      category: row.category,
      description: row.description,
      notes: row.notes,
      amountCents: row.amount_cents,
      eachMonth: recurrence.get(row.id) ?? false,
    }
  })
  const recordedMonths = database.prepare('SELECT DISTINCT month FROM records').all() as { month: string }[]
  const budgetMonths = database.prepare('SELECT DISTINCT month FROM month_budget_lines').all() as { month: string }[]
  const importedMonths = Array.from(new Set([
    ...sheets.flatMap((item) => item.month ? [item.month] : []),
    ...recordedMonths.map((item) => item.month),
    ...budgetMonths.map((item) => item.month),
  ])).sort()

  return {
    setup,
    data: {
      totals: archive.totals,
      budgets,
      entries: [...entries, ...archive.entries.map((entry) => ({
        ...entry,
        eachMonth: canRepeat(entry) && (recurrence.get(entry.id) ?? entry.eachMonth),
      }))],
      month,
      title: monthLabel(month),
      currency: archive.currency,
      importedMonths,
    },
  }
}

function budgetKey(line: SavedBudget) {
  return JSON.stringify([line.type, categoryKey(line.label)])
}

export function transaction<T>(work: (database: DatabaseSync) => T) {
  const database = openExpensesDatabase()
  database.exec('BEGIN IMMEDIATE')
  try {
    const result = work(database)
    database.exec('COMMIT')
    return result
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

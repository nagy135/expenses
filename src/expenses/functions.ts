import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'

import { copyPreviousMonth, readMonth, removeBudgetItem, removeEntry, saveBudgetItem, saveEntry, saveMonthSettings } from './month-editor.server'
import { currencyInput, isDate, isEntryType, isMonth, parseAmount, shiftMonth, today } from './model'
import { hasSession } from './session.server'

const expired = 'Your session expired. Reload to sign in again.'
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const isId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9-]{1,128}$/i.test(id)

function privateSession() {
  setResponseHeader('Cache-Control', 'private, no-store')
  return hasSession()
}

export const loadMonth = createServerFn({ method: 'GET' })
  .validator((month: unknown) => isMonth(month) ? month : today().slice(0, 7))
  .handler(({ data }) => privateSession() ? readMonth(data) : null)

export type RecordInput = {
  id: string
  month: string
  date: string
  dateLabel?: string
  type: string
  category: string
  description: string
  notes: string
  amount: string
  eachMonth?: boolean
  edit?: boolean
}

export const addRecord = createServerFn({ method: 'POST' })
  .validator((value: RecordInput) => value)
  .handler(({ data }) => {
    if (!privateSession()) return { error: expired }
    if (!data || !isMonth(data.month) || !isId(data.id)) return { error: 'Select a month and record.' }
    const edit = data.edit === true
    const date = text(data.date)
    if (date && (!isDate(date) || (!edit && !date.startsWith(data.month + '-')))) {
      return { error: 'Choose a valid date for this record.' }
    }
    const type = data.type
    if (!isEntryType(type) && type !== 'uncategorized') return { error: 'Choose a record type.' }
    const category = text(data.category) || 'Uncategorized'
    const description = text(data.description) || category
    const notes = text(data.notes)
    const dateLabel = text(data.dateLabel)
    if (dateLabel.length > 80 || description.length > 140 || category.length > 80 || notes.length > 500) {
      return { error: 'Check the length of the description, category, and notes.' }
    }
    const amount = text(data.amount)
    const cents = parseAmount(amount)
    if (cents === undefined && (!edit || amount.length > 80)) {
      return { error: 'Use an amount with up to two decimal places.' }
    }
    const saved = saveEntry(data.month, {
      id: data.id, date: date || null, dateLabel, type, category, description, notes,
      amountCents: cents ?? null, amountLabel: cents === undefined ? amount : undefined,
      eachMonth: data.eachMonth === true && cents !== null && cents !== undefined && cents !== 0 && isEntryType(type),
    }, edit, amount)
    return { error: saved ? null : 'Could not save this record. Reload the month and try again.' }
  })

type ItemInput = {
  month: string
  id?: string
  type: string
  label: string
  planned: string
  actual: string
  actualChanged: boolean
  due: string
  paid: boolean
  notes: string
  eachMonth: boolean
}

export const saveItem = createServerFn({ method: 'POST' })
  .validator((value: ItemInput) => value)
  .handler(({ data }) => {
    if (!privateSession()) return { error: expired }
    if (!data || !isMonth(data.month) || !isEntryType(data.type) || (data.id !== undefined && !isId(data.id))) {
      return { error: 'Choose a budget group and month.' }
    }
    const label = text(data.label)
    const notes = text(data.notes)
    const due = text(data.due)
    if (!label || label.length > 80 || notes.length > 500) {
      return { error: 'Enter a name of up to 80 characters and notes of up to 500 characters.' }
    }
    if (due && !isDate(due)) return { error: 'Choose a valid due date.' }
    const planned = parseAmount(text(data.planned))
    const actual = parseAmount(text(data.actual))
    if (planned === undefined || actual === undefined) return { error: 'Use amounts with up to two decimal places.' }
    return {
      error: saveBudgetItem(data.month, {
        id: data.id, type: data.type, label, planned, actual, actualChanged: data.actualChanged === true,
        due: due || null, paid: data.paid === true, notes, eachMonth: data.eachMonth === true,
      }),
    }
  })

type Removal = { month: string; id: string; kind: 'budget' | 'record' }

export const removeItem = createServerFn({ method: 'POST' })
  .validator((value: Removal) => value)
  .handler(({ data }) => {
    if (!privateSession()) return { error: expired }
    if (!data || !isMonth(data.month) || !isId(data.id) || !['budget', 'record'].includes(data.kind)) {
      return { error: 'Select an item to remove.' }
    }
    const removed = data.kind === 'budget' ? removeBudgetItem(data.month, data.id) : removeEntry(data.month, data.id)
    return { error: removed ? null : 'This item has already been removed.' }
  })

export const saveSettings = createServerFn({ method: 'POST' })
  .validator((value: { month: string; title: string; currency: string }) => value)
  .handler(({ data }) => {
    if (!privateSession()) return { error: expired }
    if (!data || !isMonth(data.month)) return { error: 'Select a month.' }
    const title = text(data.title)
    const currency = currencyInput(text(data.currency))
    if (title.length > 50 || !currency || currency.length > 8) {
      return { error: 'Use a month name of up to 50 characters and a currency of up to 8 characters.' }
    }
    saveMonthSettings(data.month, title, currency)
    return { error: null }
  })

export const copyMonth = createServerFn({ method: 'POST' })
  .validator((month: string) => month)
  .handler(({ data }) => {
    if (!privateSession()) return { error: expired }
    if (!isMonth(data) || !isMonth(shiftMonth(data, -1))) return { error: 'Choose a month to copy into.' }
    return { error: null, ...copyPreviousMonth(data) }
  })

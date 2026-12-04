import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'

import { copyPreviousMonth, readMonth, setImportedRecurrence, writeRecord } from './database.server'
import { isDate, isEntryType, isMonth, shiftMonth, today } from './model'
import { hasSession } from './session.server'

export const loadMonth = createServerFn({ method: 'GET' })
  .validator((month: unknown) => isMonth(month) ? month : today().slice(0, 7))
  .handler(({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return hasSession() ? readMonth(data) : null
  })

export type RecordInput = {
  id: string
  month: string
  date: string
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
    setResponseHeader('Cache-Control', 'private, no-store')
    if (!hasSession()) return { error: 'Your session expired. Reload to sign in again.' }
    if (!data || !isMonth(data.month) || !isDate(data.date) || !data.date.startsWith(data.month + '-')) {
      return { error: 'Choose a date in the selected month.' }
    }
    const uuid = typeof data.id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(data.id)
    const copied = typeof data.id === 'string' && /^copy-[0-9a-f]{64}$/.test(data.id)
    if (!isEntryType(data.type) || !(uuid || (data.edit === true && copied))) {
      return { error: 'Check the record type and try again.' }
    }
    const description = typeof data.description === 'string' ? data.description.trim() : ''
    const category = typeof data.category === 'string' ? data.category.trim() : ''
    const notes = typeof data.notes === 'string' ? data.notes.trim() : ''
    if (!description || description.length > 140 || category.length > 80 || notes.length > 500) {
      return { error: 'Enter a description and check the length of the other fields.' }
    }
    const amount = typeof data.amount === 'string' ? data.amount.trim().replace(',', '.') : ''
    if (!/^-?\d{1,8}(?:\.\d{1,2})?$/.test(amount) || Number(amount) === 0) {
      return { error: 'Enter a nonzero euro amount with up to two decimal places.' }
    }
    const saved = writeRecord({
      id: data.id,
      month: data.month,
      date: data.date,
      type: data.type,
      category: category || 'Uncategorized',
      description,
      notes,
      amount_cents: Math.round(Number(amount) * 100),
      eachMonth: data.eachMonth === true,
    }, data.edit === true)
    return { error: saved ? null : 'Could not save this record. Reload the month and try again.' }
  })

export const updateImportedRecurrence = createServerFn({ method: 'POST' })
  .validator((value: { month: string; id: string; eachMonth: boolean }) => value)
  .handler(({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    if (!hasSession()) return { error: 'Your session expired. Reload to sign in again.' }
    if (!data || !isMonth(data.month) || typeof data.id !== 'string'
      || !/^archive-[A-Z]+[0-9]+$/.test(data.id) || typeof data.eachMonth !== 'boolean') {
      return { error: 'Select a record to edit.' }
    }
    const saved = setImportedRecurrence(data.month, data.id, data.eachMonth)
    return { error: saved ? null : 'This record does not have a numeric amount and record type to copy.' }
  })

export const copyMonth = createServerFn({ method: 'POST' })
  .validator((month: string) => month)
  .handler(({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    if (!hasSession()) return { error: 'Your session expired. Reload to sign in again.' }
    if (!isMonth(data) || !isMonth(shiftMonth(data, -1))) return { error: 'Choose a month to copy into.' }
    return { error: null, ...copyPreviousMonth(data) }
  })

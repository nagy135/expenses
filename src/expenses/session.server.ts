import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { join } from 'node:path'

import { deleteCookie, getCookie, getRequestHeader, setCookie } from '@tanstack/react-start/server'

import { openExpensesDatabase } from './database.server'
import { derivePassword } from './password.server'
import type { MessageKey } from './translations'

const cookieName = '__Host-expenses'
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const
const rememberedSeconds = 30 * 24 * 60 * 60
const browserSessionSeconds = 12 * 60 * 60
const attemptWindowSeconds = 15 * 60
const maxAttempts = 10

const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const now = () => Math.floor(Date.now() / 1000)

function passwordCredential() {
  const path = process.env.EXPENSES_PASSWORD_FILE
    || (process.env.CREDENTIALS_DIRECTORY && join(process.env.CREDENTIALS_DIRECTORY, 'expenses-password'))
  if (!path) return null
  const verifier = readFileSync(path, 'utf8').trim()
  const match = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(verifier)
  if (!match) throw new Error('The Expenses password credential is malformed.')
  return { id: digest(verifier), salt: Buffer.from(match[1], 'hex'), hash: Buffer.from(match[2], 'hex') }
}

function sessionHash() {
  const token = getCookie(cookieName)
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? digest(token) : null
}

export function hasSession() {
  const hash = sessionHash()
  const credential = hash && passwordCredential()
  if (!hash || !credential) return false
  return Boolean(openExpensesDatabase().prepare(`
    SELECT 1 FROM auth_sessions WHERE token_hash = ? AND credential_id = ? AND expires_at > ?
  `).get(hash, credential.id, now()))
}

export async function beginSession(username: string, password: string, remember: boolean): Promise<MessageKey | null> {
  const credential = passwordCredential()
  if (!credential) return 'unavailableLogin'
  const database = openExpensesDatabase()
  const timestamp = now()
  const proxyIp = getRequestHeader('x-expenses-client')
  const client = digest(proxyIp && isIP(proxyIp) ? proxyIp : 'local')

  database.prepare('DELETE FROM auth_attempts WHERE expires_at <= ?').run(timestamp)
  const attempt = database.prepare(`
    INSERT INTO auth_attempts (client, attempts, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(client) DO UPDATE SET attempts = attempts + 1
    WHERE attempts < ?
    RETURNING attempts
  `).get(client, timestamp + attemptWindowSeconds, maxAttempts)
  if (!attempt) return 'tooManyAttempts'

  const candidate = await derivePassword(password, credential.salt)
  if (!timingSafeEqual(candidate, credential.hash) || username !== 'viktor') {
    return 'invalidCredentials'
  }

  const token = randomBytes(32).toString('base64url')
  const seconds = remember ? rememberedSeconds : browserSessionSeconds
  database.prepare('DELETE FROM auth_attempts WHERE client = ?').run(client)
  database.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(timestamp)
  const previous = sessionHash()
  if (previous) database.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(previous)
  database.prepare('INSERT INTO auth_sessions VALUES (?, ?, ?)')
    .run(digest(token), credential.id, timestamp + seconds)

  setCookie(cookieName, token, { ...cookieOptions, ...(remember ? { maxAge: seconds } : {}) })
  return null
}

export function endSession() {
  const hash = sessionHash()
  if (hash) openExpensesDatabase().prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(hash)
  deleteCookie(cookieName, cookieOptions)
}

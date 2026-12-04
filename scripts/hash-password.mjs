import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { derivePassword } from '../src/expenses/password.server.ts'

const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '')
if (!password || Buffer.byteLength(password) > 1024 || /[\r\n]/.test(password)) {
  throw new Error('Enter a nonempty single-line password of up to 1024 bytes.')
}
const salt = randomBytes(16)
const digest = await derivePassword(password, salt)
process.stdout.write(`scrypt-v1:${salt.toString('hex')}:${digest.toString('hex')}\n`)

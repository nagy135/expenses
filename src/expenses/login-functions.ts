import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'

import { beginSession, endSession } from './session.server'

type SignInInput = { username: string; password: string; remember: boolean }

export const signIn = createServerFn({ method: 'POST' })
  .validator((data: SignInInput) => data)
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    if (!data || typeof data.username !== 'string' || typeof data.password !== 'string'
      || !data.password || Buffer.byteLength(data.password) > 1024 || data.username.length > 128) {
      return { error: 'Incorrect username or password.' }
    }
    return { error: await beginSession(data.username, data.password, data.remember === true) }
  })

export const signOut = createServerFn({ method: 'POST' }).handler(() => {
  setResponseHeader('Cache-Control', 'private, no-store')
  endSession()
})

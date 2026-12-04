import { createServerFn } from '@tanstack/react-start'
import { getCookie, setResponseHeader } from '@tanstack/react-start/server'

import { isLanguage, languagePreference } from './translations'

export const loadLanguage = createServerFn({ method: 'GET' }).handler(() => {
  setResponseHeader('Cache-Control', 'private, no-store')
  const preference = getCookie(languagePreference)
  return isLanguage(preference) ? preference : 'en'
})

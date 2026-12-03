import type { ReactElement } from 'react'
import { render, type RenderResult } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { SWRConfig } from 'swr'
import enMessages from '../../messages/en.json'
import arMessages from '../../messages/ar.json'

type Messages = Record<string, unknown>

export function renderWithIntl(ui: ReactElement, opts: { locale?: 'en' | 'ar' } = {}): RenderResult {
  const locale = opts.locale ?? 'en'
  const messages = (locale === 'ar' ? arMessages : enMessages) as Messages
  return render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      {/* fresh cache per render so SWR state never leaks between tests */}
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{ui}</SWRConfig>
    </NextIntlClientProvider>,
  )
}

export function msg(locale: 'en' | 'ar', path: string): string {
  const m = (locale === 'ar' ? arMessages : enMessages) as Messages
  let cur: unknown = m
  for (const k of path.split('.')) cur = (cur as Messages | undefined)?.[k]
  if (typeof cur !== 'string') throw new Error(`Missing message ${path}`)
  return cur
}

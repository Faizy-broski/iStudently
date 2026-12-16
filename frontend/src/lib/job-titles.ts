'use client'

// Default staff job titles are seeded in English (backend `seedDefaultDesignations`, the add-staff
// fallback list) and were shown raw in the Arabic UI (finance test report). Known defaults get a
// translated label; titles a school typed itself are shown as typed.

import { useCallback } from 'react'
import { useTranslations } from 'next-intl'

const DEFAULT_TITLE_KEYS: Record<string, string> = {
  librarian: 'librarian',
  accountant: 'accountant',
  clerk: 'clerk',
  driver: 'driver',
  'security guard': 'securityGuard',
  nurse: 'nurse',
  receptionist: 'receptionist',
  counselor: 'counselor',
  counsellor: 'counselor',
  teacher: 'teacher',
}

export function useJobTitleLabel() {
  const t = useTranslations('common.jobTitles')
  return useCallback((title: string | null | undefined): string => {
    if (!title) return ''
    const key = DEFAULT_TITLE_KEYS[title.trim().toLowerCase()]
    return key ? t(key) : title
  }, [t])
}

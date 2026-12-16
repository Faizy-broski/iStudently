'use client'

import { differenceInCalendarDays, parseISO } from 'date-fns'
import { useTranslations } from 'next-intl'

interface FeeDueDateBadgeProps {
  dueDate: string | null | undefined
  status: string
}

/**
 * Computes deadline urgency relative to today using the fee's due_date field
 * (not payment date), and renders a colored badge.
 *
 * Green  → Days Remaining: X
 * Yellow → Due Today
 * Red    → X Days Overdue
 *
 * Returns null for paid fees.
 */
export function FeeDueDateBadge({ dueDate, status }: FeeDueDateBadgeProps) {
  const t = useTranslations('fees.dueBadge')
  if (status === 'paid' || !dueDate) return null

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const due = parseISO(dueDate)
  due.setHours(0, 0, 0, 0)

  const diff = differenceInCalendarDays(due, today)

  if (diff > 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-900/50">
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
        {t('remaining', { count: diff })}
      </span>
    )
  }

  if (diff === 0) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 border border-yellow-200 dark:border-yellow-900/50 animate-pulse">
        <span className="w-1.5 h-1.5 rounded-full bg-yellow-500 inline-block" />
        {t('today')}
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/50">
      <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
      {t('overdue', { count: Math.abs(diff) })}
    </span>
  )
}

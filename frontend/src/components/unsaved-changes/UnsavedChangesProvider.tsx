'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

// ─────────────────────────────────────────────────────────────────────────────
// Context
// ─────────────────────────────────────────────────────────────────────────────

interface UnsavedChangesContextType {
  /** Programmatically mark the current page as having unsaved changes. */
  markDirty: () => void
  /** Clear dirty state (call after a successful save). */
  markClean: () => void
}

const UnsavedChangesContext = createContext<UnsavedChangesContextType>({
  markDirty: () => {},
  markClean: () => {},
})

/**
 * Hook for components to interact with the unsaved-changes system.
 * - `markDirty()` — flag the page as having unsaved edits
 * - `markClean()` — clear the flag (e.g. after a save)
 *
 * Automatic detection already covers most `<input>`, `<select>`, `<textarea>`
 * changes so explicit calls are only needed for non-standard edits.
 */
export const useUnsavedChanges = () => useContext(UnsavedChangesContext)

/**
 * For pages that track their own unsaved edits (autosaving grids, drafts with a Save button): the
 * page is dirty exactly while `dirty` is true, so a successful save clears the "Leave site?" prompt
 * and a failed one keeps it. Put `data-no-unsaved-warning` on the page's editable area so the
 * automatic input/save-click detection leaves it to this flag.
 */
export function useUnsavedFlag(dirty: boolean) {
  const { markDirty, markClean } = useUnsavedChanges()
  useEffect(() => {
    if (dirty) markDirty()
    else markClean()
  }, [dirty, markDirty, markClean])
  useEffect(() => () => markClean(), [markClean])
}

// ─────────────────────────────────────────────────────────────────────────────
// Provider
// ─────────────────────────────────────────────────────────────────────────────

interface Props {
  children: React.ReactNode
  /**
   * The school's `unsaved_changes_warning` plugin. The provider is always mounted (switching
   * between a fragment and this provider when the setting arrived remounted the whole page tree
   * and repeated every fetch); when off, nothing is ever marked dirty, so no prompt appears.
   */
  enabled?: boolean
}

export function UnsavedChangesProvider({ children, enabled = true }: Props) {
  // Use a ref so event-handler closures always see the latest value without
  // re-registering listeners on every toggle.
  const dirtyRef = useRef(false)
  const enabledRef = useRef(enabled)
  useEffect(() => {
    enabledRef.current = enabled
    if (!enabled) dirtyRef.current = false
  }, [enabled])

  const [dialog, setDialog] = useState<{ open: boolean; href: string }>({
    open: false,
    href: '',
  })

  const router = useRouter()
  const pathname = usePathname()

  // ── Reset dirty state whenever the route changes ───────────────────────
  useEffect(() => {
    dirtyRef.current = false
  }, [pathname])

  const markDirty = useCallback(() => {
    if (enabledRef.current) dirtyRef.current = true
  }, [])

  const markClean = useCallback(() => {
    dirtyRef.current = false
  }, [])

  // ── Auto-detect form / input changes ───────────────────────────────────
  // Mirrors RosarioSIS approach: listen for native input/change events via
  // event delegation (capture phase). Covers controlled React inputs too
  // because the browser still fires native DOM events.
  useEffect(() => {
    // Value each control had before the user touched it, so typing and then undoing
    // the edit (or re-picking the same option) does not leave the page "dirty".
    const initial = new WeakMap<Element, string>()
    const valueOf = (el: HTMLElement): string => {
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return String(el.checked)
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) return el.value
      return el.textContent ?? ''
    }
    const isTracked = (el: HTMLElement) =>
      el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement || el.isContentEditable

    const onFocusIn = (e: Event) => {
      const target = e.target as HTMLElement
      if (isTracked(target) && !initial.has(target)) initial.set(target, valueOf(target))
    }

    const onInput = (e: Event) => {
      if (!enabledRef.current) return
      const target = e.target as HTMLElement

      // Skip search inputs
      if (target instanceof HTMLInputElement && target.type === 'search') return

      // Skip elements (or ancestors) explicitly opted-out
      if (target.closest('[data-no-unsaved-warning]')) return

      if (!isTracked(target)) return

      // Radix Select/Checkbox mirror their value into a hidden native control that fires
      // change events. Outside a <form> those are page filters (class, date, campus), not
      // edits, and they made the browser ask "Leave site?" on pages with nothing to save
      // (Take Attendance, Sections).
      const hidden = target.getAttribute('aria-hidden') === 'true' || target.closest('[aria-hidden="true"]')
      if (hidden && !target.closest('form')) return

      // Only a real change counts: compare with the value before the first edit.
      if (initial.has(target) && initial.get(target) === valueOf(target)) return

      dirtyRef.current = true
    }

    // Reset on native form submit (traditional <form> submissions)
    const onSubmit = () => {
      dirtyRef.current = false
    }

    // Reset when a save-like button is clicked.
    // Many pages use custom save handlers instead of native form submit.
    const onSaveClick = (e: Event) => {
      const target = (e.target as HTMLElement).closest('button, input[type="button"], input[type="submit"]')
      if (!target) return
      // Areas that report their own state (useUnsavedFlag): a click is not a successful save.
      if (target.closest('[data-no-unsaved-warning]')) return

      const isSubmitButton = target instanceof HTMLButtonElement && target.type === 'submit'
      const saveDataAttr = target.getAttribute('data-unsaved-save')
      const title = (target.getAttribute('title') || '').toLowerCase()
      const text = (target.textContent || '').toLowerCase()
      const value = target instanceof HTMLInputElement ? (target.value || '').toLowerCase() : ''

      const isSaveButton =
        isSubmitButton ||
        saveDataAttr === 'true' ||
        title.includes('save') ||
        text.includes('save') ||
        value.includes('save') ||
        // Arabic interface: «حفظ» / «احفظ».
        /حفظ|احفظ/.test(title + text + value)

      if (isSaveButton) {
        dirtyRef.current = false
      }
    }

    document.addEventListener('focusin', onFocusIn, true)
    document.addEventListener('input', onInput, true)
    document.addEventListener('change', onInput, true)
    document.addEventListener('submit', onSubmit, true)
    document.addEventListener('click', onSaveClick, true)

    return () => {
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('input', onInput, true)
      document.removeEventListener('change', onInput, true)
      document.removeEventListener('submit', onSubmit, true)
      document.removeEventListener('click', onSaveClick, true)
    }
  }, [])

  // ── beforeunload: browser close / reload / URL-bar navigation ──────────
  // Overcomes RosarioSIS limitation #1 for these scenarios.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault()
        // Legacy browsers need returnValue
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  // ── Intercept <a> click navigation ─────────────────────────────────────
  // Covers Next.js <Link> (renders as <a>), sidebar links, breadcrumbs, etc.
  // Uses capture phase so we run before Next.js/React handlers.
  // Calling preventDefault() is enough — Next.js's <Link> handler checks
  // e.defaultPrevented and bails out.
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!dirtyRef.current) return

      const link = (e.target as HTMLElement).closest('a')
      if (!link) return

      // Allow links that open in new tabs/windows
      if (link.target && link.target.startsWith('_')) return

      // Allow explicitly excluded links
      if (link.closest('[data-no-unsaved-warning]')) return

      const href = link.getAttribute('href')
      if (!href || href === '#' || href.startsWith('#') || href.startsWith('javascript:')) return

      // Same pathname — allow (e.g. hash anchors, same-page query changes)
      try {
        const target = new URL(href, window.location.origin)
        if (target.pathname === window.location.pathname) return
      } catch {
        return
      }

      e.preventDefault()
      setDialog({ open: true, href })
    }

    document.addEventListener('click', handler, true)
    return () => document.removeEventListener('click', handler, true)
  }, [])

  // Stable value: consumers re-render only when the functions change (never).
  const contextValue = useMemo(() => ({ markDirty, markClean }), [markDirty, markClean])

  // ── Dialog handlers ────────────────────────────────────────────────────

  const handleConfirm = useCallback(() => {
    dirtyRef.current = false
    const { href } = dialog
    setDialog({ open: false, href: '' })
    router.push(href)
  }, [dialog, router])

  const handleCancel = useCallback(() => {
    setDialog({ open: false, href: '' })
  }, [])

  return (
    <UnsavedChangesContext.Provider value={contextValue}>
      {children}

      <AlertDialog
        open={dialog.open}
        onOpenChange={(open) => {
          if (!open) handleCancel()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unsaved Changes</AlertDialogTitle>
            <AlertDialogDescription>
              If you leave the page before saving, your changes will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleCancel}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm}>Leave Page</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </UnsavedChangesContext.Provider>
  )
}

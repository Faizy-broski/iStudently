import { useEffect } from "react"
import { render } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/x", useRouter: () => ({ push: vi.fn() }) }))

import { UnsavedChangesProvider, useUnsavedChanges } from "./UnsavedChangesProvider"

function Child({ onMount, dirty }: { onMount: () => void; dirty?: boolean }) {
  const { markDirty } = useUnsavedChanges()
  useEffect(onMount, [onMount])
  useEffect(() => {
    if (dirty) markDirty()
  }, [dirty, markDirty])
  return <p>page</p>
}

const unloadPrevented = () => {
  const e = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(e)
  return e.defaultPrevented
}

describe("UnsavedChangesProvider (speed pass: no remount when settings load)", () => {
  it("keeps the page mounted when the plugin flag flips", () => {
    const mounted = vi.fn()
    const { rerender } = render(<UnsavedChangesProvider enabled={false}><Child onMount={mounted} /></UnsavedChangesProvider>)
    rerender(<UnsavedChangesProvider enabled><Child onMount={mounted} /></UnsavedChangesProvider>)
    expect(mounted).toHaveBeenCalledTimes(1)
  })

  it("never warns while the plugin is off, warns once it is on", () => {
    const { rerender, unmount } = render(<UnsavedChangesProvider enabled={false}><Child onMount={() => {}} dirty /></UnsavedChangesProvider>)
    expect(unloadPrevented()).toBe(false)
    rerender(<UnsavedChangesProvider enabled><Child onMount={() => {}} dirty={false} /></UnsavedChangesProvider>)
    rerender(<UnsavedChangesProvider enabled><Child onMount={() => {}} dirty /></UnsavedChangesProvider>)
    expect(unloadPrevented()).toBe(true)
    unmount()
  })
})

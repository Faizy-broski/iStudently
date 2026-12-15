import { Skeleton } from "@/components/ui/skeleton"

/**
 * Shown by each role's `loading.tsx` the moment a link is clicked (speed pass, 2026-12-15): without a
 * loading boundary Next.js showed nothing until the next page's server render arrived. The sidebar
 * and top bar stay; only the page area is replaced. Server component, no text (no locale needed).
 */
export function PageSkeleton() {
  return (
    <div className="space-y-4 p-4 md:p-6" aria-busy="true">
      <Skeleton className="h-8 w-56" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)}
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  )
}

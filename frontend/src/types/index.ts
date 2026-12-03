// Types live in packages/shared-types (shared with the mobile app).
// Type-only re-export: erased at build time, so Next never bundles files outside frontend/.
export type * from '@studently/shared-types'

/** Column definition for components/admin/DataTable. */
export interface DataTableColumn<T> {
  key: string
  header: React.ReactNode
  /** Derive the cell value from the row; defaults to `row[key]` */
  accessor?: (row: T) => unknown
  /** Custom cell renderer; receives the resolved value and the row */
  render?: (value: any, row: T) => React.ReactNode // eslint-disable-line @typescript-eslint/no-explicit-any
  className?: string
}

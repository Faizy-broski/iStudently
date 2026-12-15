"use client"

import { useTranslations } from "next-intl"

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

export interface JgMissingStudent { id: string; name: string }

/** Students in a 409 `students_without_marks` answer (publishing / approval), or null. */
export function missingStudentsOf(res: { code?: string; details?: unknown }): JgMissingStudent[] | null {
  if (res.code !== "students_without_marks") return null
  return ((res.details as { students?: JgMissingStudent[] } | undefined)?.students) ?? []
}

/**
 * Publishing or approving a class where some students have no mark at all (test report issues 11, 35):
 * the admin sees the names and confirms, then the action is sent again with force_missing.
 */
export function MissingMarksDialog({ students, onConfirm, onCancel }: { students: JgMissingStudent[] | null; onConfirm: () => void; onCancel: () => void }) {
  const t = useTranslations("grades")
  return (
    <AlertDialog open={!!students} onOpenChange={(o) => !o && onCancel()}>
      <AlertDialogContent className="max-h-[90vh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("missingMarksTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("missingMarksBody", { count: students?.length ?? 0 })}</AlertDialogDescription>
        </AlertDialogHeader>
        <ol className="list-decimal space-y-1 ps-6 text-sm">
          {(students ?? []).map((s) => <li key={s.id} dir="auto">{s.name}</li>)}
        </ol>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{t("missingMarksConfirm")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

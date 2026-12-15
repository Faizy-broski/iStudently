"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { useTranslations } from "next-intl"
import useSWR from "swr"
import { ArrowRight, Save } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { jgApi, type JgActivities, type JgActivityInput } from "@/lib/api/jahbadh-grades"
import { JgBlocked, SectionPicker, useJgContext, useJgSection, SectionsBlocked, sectionsReady, type JgBase } from "./shared"

const NONE = "__none__"
type Row = Omit<JgActivityInput, "excused_days" | "unexcused_days"> & { excused_days: string; unexcused_days: string }

/** Activities & behaviour (brief B6-9): art / music / PE levels, absence days and notes per stage; school days. */
export function Activities({ base }: { base: JgBase }) {
  const t = useTranslations("grades")
  const { isAdmin, campusId } = useJgContext()
  const { sections, sectionId, setSection } = useJgSection(campusId)
  const [stage, setStage] = useState(1)
  const data = useSWR(sectionId ? ["jg-activities", sectionId, stage, campusId] : null, async () => {
    const res = await jgApi.activities(sectionId!, stage, campusId)
    if (!res.success) throw Object.assign(new Error(res.error), { code: res.code })
    return res.data!
  })
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [days, setDays] = useState("")
  const [seen, setSeen] = useState<JgActivities | null>(null)
  const [saving, setSaving] = useState(false)
  if (data.data && data.data !== seen) {
    setSeen(data.data)
    setDays(data.data.school_days === null ? "" : String(data.data.school_days))
    setRows(Object.fromEntries(data.data.rows.map((r) => [r.student.id, {
      student_id: r.student.id, art: r.art, music: r.music, pe: r.pe, teacher_note: r.teacher_note,
      excused_days: r.excused_days === null ? "" : String(r.excused_days), unexcused_days: r.unexcused_days === null ? "" : String(r.unexcused_days),
    }])))
  }
  const d = data.data
  const patch = (id: string, p: Partial<Row>) => setRows((s) => ({ ...s, [id]: { ...s[id], ...p } }))
  const num = (v: string) => (v.trim() === "" ? null : Number(v))
  /** Cells the server refused on the last save (`${studentId}|${field}`). */
  const [serverBad, setServerBad] = useState<Set<string>>(new Set())

  // Absence checks before saving (test report issue 34): whole numbers, excused + unexcused ≤ school days.
  const limit = num(days) ?? d?.school_days ?? null
  const badCells = useMemo(() => {
    const out = new Set<string>()
    for (const r of Object.values(rows)) {
      const e = num(r.excused_days)
      const u = num(r.unexcused_days)
      if (e !== null && !(Number.isInteger(e) && e >= 0)) out.add(`${r.student_id}|excused_days`)
      if (u !== null && !(Number.isInteger(u) && u >= 0)) out.add(`${r.student_id}|unexcused_days`)
      if (limit !== null && (e ?? 0) + (u ?? 0) > limit) {
        if (e) out.add(`${r.student_id}|excused_days`)
        if (u) out.add(`${r.student_id}|unexcused_days`)
      }
    }
    return out
  }, [rows, limit])

  const save = async () => {
    if (badCells.size) return toast.error(limit !== null ? t("absenceOverDays", { days: limit }) : t("absenceWhole"))
    setSaving(true)
    const res = await jgApi.saveActivities(sectionId!, stage, {
      school_days: num(days),
      entries: Object.values(rows).map((r) => ({ ...r, excused_days: num(r.excused_days), unexcused_days: num(r.unexcused_days) })),
    }, campusId)
    setSaving(false)
    if (!res.success) {
      const det = res.details as { cells?: { student_id: string; field: string }[]; school_days?: number | null } | undefined
      setServerBad(new Set((det?.cells ?? []).map((c) => `${c.student_id}|${c.field}`)))
      return toast.error(
        res.code === "too_many_days" ? t("absenceOverDays", { days: det?.school_days ?? limit ?? 0 }) : res.code === "invalid_days" ? t("absenceWhole") : res.error,
      )
    }
    setServerBad(new Set())
    toast.success(t("saved"))
    data.mutate(res.data, false)
  }

  const levelSelect = (id: string, key: "art" | "music" | "pe") => (
    <Select value={rows[id]?.[key] ?? NONE} onValueChange={(v) => patch(id, { [key]: v === NONE ? null : v } as Partial<Row>)}>
      <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>—</SelectItem>
        {d?.levels.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
      </SelectContent>
    </Select>
  )

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" asChild>
            <Link href={`${base}${sectionId ? `?section=${sectionId}` : ""}`} aria-label={t("back")}><ArrowRight className="size-4 ltr:rotate-180" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-bold">{t("activities")}</h1>
            <p className="text-sm text-muted-foreground">{t("activitiesSubtitle")}</p>
          </div>
        </div>
        {sections.data?.length ? <SectionPicker sections={sections.data} value={sectionId} onChange={setSection} /> : null}
      </div>

      {data.error ? (
        <JgBlocked code={(data.error as { code?: string }).code} message={data.error.message} isAdmin={isAdmin} />
      ) : !sectionsReady(sections) || !sectionId ? (
        <SectionsBlocked sections={sections} isAdmin={isAdmin} />
      ) : !d ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-4">
            <Tabs value={String(stage)} onValueChange={(v) => setStage(Number(v))}>
              <TabsList>
                {d.stages.map((s) => <TabsTrigger key={s} value={String(s)}>{d.stage_names[s - 1]}</TabsTrigger>)}
              </TabsList>
            </Tabs>
            <div className="space-y-1">
              <Label htmlFor="days">{t("schoolDays")}</Label>
              <Input id="days" className="w-32" type="number" min={0} value={days} onChange={(e) => setDays(e.target.value)} />
            </div>
            <Button onClick={save} disabled={saving}><Save className="size-4" />{saving ? t("saving") : t("save")}</Button>
          </div>
          {badCells.size ? (
            <p role="alert" className="text-sm text-destructive">{limit !== null ? t("absenceOverDays", { days: limit }) : t("absenceWhole")}</p>
          ) : null}
          {/* Name column stays put on horizontal scroll (test report issue 43). */}
          <div className="overflow-auto rounded-xl border" style={{ maxHeight: "calc(100vh - 260px)" }}>
            <table className="w-max min-w-full border-collapse text-sm">
              <thead className="sticky top-0 z-20 bg-card">
                <tr>
                  <th className="sticky start-0 z-30 w-10 border bg-card p-2">#</th>
                  <th className="sticky start-10 z-30 min-w-48 border bg-card p-2 text-start">{t("student")}</th>
                  {d.activity_subjects.map((n) => <th key={n} className="border p-2 text-xs" dir="auto">{n}</th>)}
                  <th className="border p-2 text-xs">{t("excusedDays")}</th>
                  <th className="border p-2 text-xs">{t("unexcusedDays")}</th>
                  <th className="min-w-64 border p-2 text-xs">{t("teacherNote")}</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r, i) => (
                  <tr key={r.student.id} className="even:bg-muted/30">
                    <td className="sticky start-0 z-10 w-10 border bg-card p-1 text-center tabular-nums">{i + 1}</td>
                    <td className="sticky start-10 z-10 min-w-48 border bg-card p-1 whitespace-nowrap" dir="auto">{r.student.name}</td>
                    <td className="border p-1">{levelSelect(r.student.id, "art")}</td>
                    <td className="border p-1">{levelSelect(r.student.id, "music")}</td>
                    <td className="border p-1">{levelSelect(r.student.id, "pe")}</td>
                    {(["excused_days", "unexcused_days"] as const).map((k) => (
                      <td key={k} className="border p-1">
                        <Input className={`h-8 w-20 text-center ${badCells.has(`${r.student.id}|${k}`) || serverBad.has(`${r.student.id}|${k}`) ? "border-destructive bg-destructive/10 text-destructive" : ""}`}
                          type="number" min={0} max={limit ?? undefined} step={1}
                          aria-invalid={badCells.has(`${r.student.id}|${k}`) || serverBad.has(`${r.student.id}|${k}`)}
                          aria-label={t(k === "excused_days" ? "excusedDays" : "unexcusedDays")}
                          value={rows[r.student.id]?.[k] ?? ""} onChange={(e) => patch(r.student.id, { [k]: e.target.value } as Partial<Row>)} />
                      </td>
                    ))}
                    <td className="border p-1">
                      <Input className="h-8" dir="auto" maxLength={500} aria-label={t("teacherNote")}
                        value={rows[r.student.id]?.teacher_note ?? ""} onChange={(e) => patch(r.student.id, { teacher_note: e.target.value })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

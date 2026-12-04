"use client"

import { useState, useMemo, useEffect } from "react"
import useSWR from "swr"
import { useAuth } from "@/context/AuthContext"
import { useAcademic } from "@/context/AcademicContext"
import { useCampus } from "@/context/CampusContext"
import * as studentsApi from "@/lib/api/students"
import { getActivePeriodsForStudents, type StudentActivePeriod } from "@/lib/api/scheduling"
import { getGlobalPeriods, type GlobalPeriod } from "@/lib/api/teachers"
import { CalendarDays, Download, Search, Check, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"

interface StudentWithPeriods {
  id: string
  student_name: string
  student_number: string
  grade_level: string
  periodMap: Record<string, boolean>
  isIncomplete: boolean
}

import { useTranslations } from "next-intl"

export function IncompleteSchedules() {
  const t = useTranslations("school.scheduling.incomplete_schedules")
  const tCommon = useTranslations("common")

  const { user } = useAuth()
  const { selectedAcademicYear } = useAcademic()
  const campusContext = useCampus()
  const campusId = campusContext?.selectedCampus?.id
  const academicYearId = selectedAcademicYear

  const [search, setSearch] = useState("")
  const [studentsWithPeriods, setStudentsWithPeriods] = useState<StudentWithPeriods[]>([])
  const [loading, setLoading] = useState(false)

  // Fetch periods
  const { data: periodsData } = useSWR(
    ["incomplete-schedules-periods", campusId],
    async () => getGlobalPeriods(campusId),
    { revalidateOnFocus: false }
  )

  // Fetch students
  const { data: studentsData } = useSWR(
    user ? ["incomplete-schedules-students", campusId] : null,
    async () => {
      const res = await studentsApi.getStudents({ limit: 1000, is_active: true, campus_id: campusId })
      if (!res.success) throw new Error(res.error || "Failed")
      return res.data || []
    },
    { dedupingInterval: 10000, revalidateOnFocus: false }
  )

  const periods: GlobalPeriod[] = useMemo(() => {
    return (periodsData || [])
      .filter((p) => p.is_active !== false)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
  }, [periodsData])

  const students = useMemo(() => studentsData || [], [studentsData])

  // For each student, fetch their schedule and check completeness
  useEffect(() => {
    if (!academicYearId || students.length === 0 || periods.length === 0) return

    let cancelled = false

    const fetchAll = async () => {
      setLoading(true)
      // One bulk request per 500 students instead of one request per student: the per-student
      // loop took minutes on a 550-student school and the page looked stuck on "Loading".
      const byStudent = new Map<string, StudentActivePeriod[]>()
      let failed = false
      try {
        for (let i = 0; i < students.length; i += 500) {
          const rows = await getActivePeriodsForStudents(students.slice(i, i + 500).map((s) => s.id), academicYearId)
          for (const r of rows) {
            const list = byStudent.get(r.student_id) ?? []
            list.push(r)
            byStudent.set(r.student_id, list)
          }
        }
      } catch {
        failed = true
      }
      if (cancelled) return

      const results: StudentWithPeriods[] = students.map((student) => {
        const active = byStudent.get(student.id) ?? []
        const periodMap: Record<string, boolean> = {}
        for (const period of periods) {
          periodMap[period.id] = !failed && active.some((s) =>
            s.period_id === period.id ||
            s.short_name === period.short_name ||
            (!!s.days && s.days.includes(period.short_name))
          )
        }
        const name = [student.profile?.first_name, student.profile?.father_name, student.profile?.last_name]
          .filter(Boolean)
          .join(" ")
        return {
          id: student.id,
          student_name: name || "—",
          student_number: student.student_number,
          grade_level: student.grade_level || "—",
          periodMap,
          isIncomplete: periods.some((p) => !periodMap[p.id]),
        }
      })

      // Only show incomplete students
      setStudentsWithPeriods(results.filter((s) => s.isIncomplete))
      setLoading(false)
    }

    fetchAll()
    return () => {
      cancelled = true
      setLoading(false)
    }
  }, [students, academicYearId, periods])

  const filteredStudents = useMemo(() => {
    if (!search.trim()) return studentsWithPeriods
    const q = search.toLowerCase()
    return studentsWithPeriods.filter(
      (s) =>
        s.student_name.toLowerCase().includes(q) ||
        s.student_number.toLowerCase().includes(q) ||
        s.grade_level.toLowerCase().includes(q)
    )
  }, [studentsWithPeriods, search])

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2 border-b pb-4">
        <CalendarDays className="h-6 w-6 text-amber-500" />
        <h1 className="text-2xl font-bold">{t("title")}</h1>
      </div>

      {/* Count + Search */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-semibold text-amber-600">
            {loading
              ? tCommon("loading")
              : t("found_students", { count: filteredStudents.length })}
          </span>
          <button className="text-muted-foreground hover:text-foreground" title={tCommon("download")}>
            <Download className="h-4 w-4" />
          </button>
        </div>
        <div className="relative w-64">
          <Input
            placeholder={tCommon("search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pr-8 rtl:pl-8 rtl:pr-3"
          />
          <Search className="absolute right-2 rtl:left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <div className="border rounded-md overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 border-b">
                <th className="text-left rtl:text-right px-4 py-3 font-semibold text-primary uppercase tracking-wider whitespace-nowrap">
                  {tCommon("student")}
                </th>
                <th className="text-left rtl:text-right px-4 py-3 font-semibold text-primary uppercase tracking-wider whitespace-nowrap">
                  {t("th_student_id")}
                </th>
                <th className="text-left rtl:text-right px-4 py-3 font-semibold text-primary uppercase tracking-wider whitespace-nowrap">
                  {tCommon("grade_level")}
                </th>
                {periods.map((p) => (
                  <th
                    key={p.id}
                    className="text-center px-3 py-3 font-semibold text-primary uppercase tracking-wider whitespace-nowrap"
                  >
                    {p.short_name || p.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={3 + periods.length}
                    className="px-4 py-8 text-center text-muted-foreground"
                  >
                    {studentsWithPeriods.length === 0
                      ? t("all_complete")
                      : t("no_matching")}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student, idx) => (
                  <tr
                    key={student.id}
                    className={`border-b last:border-b-0 hover:bg-muted/30 transition-colors ${
                      idx % 2 === 0 ? "bg-background" : "bg-muted/20"
                    }`}
                  >
                    <td className="px-4 py-3 text-primary font-medium whitespace-nowrap">
                      {student.student_name}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{student.student_number}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{student.grade_level}</td>
                    {periods.map((p) => (
                      <td key={p.id} className="text-center px-3 py-3">
                        {student.periodMap[p.id] ? (
                          <Check className="h-4 w-4 text-green-600 mx-auto" />
                        ) : (
                          <X className="h-4 w-4 text-red-500 mx-auto" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

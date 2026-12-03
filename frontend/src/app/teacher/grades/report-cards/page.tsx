'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import useSWR from 'swr'
import { useCampus } from '@/context/CampusContext'
import { getCoursePeriods, getStudentsForGrades, generateReportCards } from '@/lib/api/grades'
import { getMarkingPeriods } from '@/lib/api/marking-periods'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Loader2, FileText, Users, Award, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'

export default function TeacherReportCardsPage() {
  const t = useTranslations('teacherPages.reportCards')
  const campusContext = useCampus()
  const campusId = campusContext?.selectedCampus?.id

  const [selectedCPId, setSelectedCPId] = useState('')
  const [selectedMPId, setSelectedMPId] = useState('')
  const [selectedStudents, setSelectedStudents] = useState<string[]>([])
  const [generating, setGenerating] = useState(false)
  const [includePhoto, setIncludePhoto] = useState(false)

  const { data: cpData } = useSWR(
    ['teacher-cps-rc', campusId],
    () => getCoursePeriods(campusId),
    { revalidateOnFocus: false }
  )

  const { data: mpData } = useSWR(
    campusId ? ['marking-periods-rc', campusId] : null,
    () => getMarkingPeriods(campusId),
    { revalidateOnFocus: false }
  )

  const { data: studentsData, isLoading: studentsLoading } = useSWR(
    selectedCPId ? ['students-rc', selectedCPId] : null,
    () => getStudentsForGrades({ course_period_id: selectedCPId }),
    { revalidateOnFocus: false }
  )

  const coursePeriods = cpData?.data || []
  const markingPeriods = (mpData || []).filter((mp: any) => mp.mp_type === 'QTR' || mp.mp_type === 'SEM')
  const students = studentsData?.data || []

  const toggleStudent = (id: string) => {
    setSelectedStudents(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    )
  }

  const toggleAll = () => {
    setSelectedStudents(prev =>
      prev.length === students.length ? [] : students.map((s: any) => s.id)
    )
  }

  const handleGenerate = async () => {
    if (!selectedMPId || selectedStudents.length === 0) {
      toast.warning(t('selectMpAndStudent'))
      return
    }
    setGenerating(true)
    try {
      const res = await generateReportCards({
        student_ids: selectedStudents,
        // The endpoint requires options.marking_period_ids; the old flat payload was rejected with 400.
        options: {
          include_student_photo: includePhoto,
          include_teacher: true,
          include_comments: true,
          include_percents: true,
          include_min_max_grades: false,
          include_credits: false,
          include_class_average: false,
          include_class_rank: false,
          include_group_by_subject: false,
          include_ytd_absences: false,
          include_other_attendance_ytd: false,
          other_attendance_ytd_type: '',
          include_mp_absences: false,
          include_other_attendance_mp: false,
          other_attendance_mp_type: '',
          include_period_absences: false,
          last_row_total: false,
          last_row_gpa: false,
          last_row_class_average: false,
          last_row_class_rank: false,
          include_free_text: false,
          marking_period_ids: [selectedMPId],
          include_mailing_labels: false,
        },
      })
      if (res.success) {
        toast.success(t('reportCardsGenerated', { count: selectedStudents.length }))
      } else {
        toast.error(res.error || t('generateReportCardsFailed'))
      }
    } catch {
      toast.error(t('generateReportCardsFailed'))
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{t('pageTitle')}</h1>
        <p className="text-muted-foreground mt-1">{t('pageSubtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">{t('coursePeriodOptionalFilter')}</label>
              <Select value={selectedCPId || 'all'} onValueChange={v => { setSelectedCPId(v === 'all' ? '' : v); setSelectedStudents([]) }}>
                <SelectTrigger>
                  <SelectValue placeholder={t('allMyClasses')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('allMyClasses')}</SelectItem>
                  {coursePeriods.map((cp: any) => (
                    <SelectItem key={cp.id} value={cp.id}>
                      {cp.course?.title || t('unnamedCourse')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">{t('markingPeriod')} <span className="text-red-500">*</span></label>
              <Select value={selectedMPId} onValueChange={setSelectedMPId}>
                <SelectTrigger>
                  <SelectValue placeholder={t('selectMarkingPeriod')} />
                </SelectTrigger>
                <SelectContent>
                  {markingPeriods.map((mp: any) => (
                    <SelectItem key={mp.id} value={mp.id}>{mp.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Checkbox
                id="include-photo"
                checked={includePhoto}
                onCheckedChange={v => setIncludePhoto(Boolean(v))}
              />
              <label htmlFor="include-photo" className="text-sm cursor-pointer">{t('includeStudentPhoto')}</label>
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardContent className="p-4">
            <h3 className="font-semibold flex items-center gap-2 mb-3">
              <Award className="h-4 w-4" /> {t('generateReportCards')}
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              {t('generateReportCardsHint')}
            </p>
            <Button
              className="w-full"
              onClick={handleGenerate}
              disabled={!selectedMPId || selectedStudents.length === 0 || generating}
            >
              {generating
                ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> {t('generatingEllipsis')}</>
                : <><FileText className="h-4 w-4 mr-2" /> {t('generateForStudents', { count: selectedStudents.length })}</>
              }
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Student List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" /> {t('students')}
            </CardTitle>
            {students.length > 0 && (
              <div className="flex items-center gap-2">
                <Badge variant="outline">{t('selectedCount', { count: selectedStudents.length })}</Badge>
                <Button variant="outline" size="sm" onClick={toggleAll}>
                  {selectedStudents.length === students.length ? t('deselectAll') : t('selectAll')}
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {!selectedCPId ? (
            <div className="text-center py-8 text-muted-foreground">
              <FileText className="h-10 w-10 mx-auto mb-2" />
              <p>{t('selectCoursePeriodHint')}</p>
              <p className="text-xs mt-1">{t('markingPeriodRequiredHint')}</p>
            </div>
          ) : studentsLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : students.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <AlertCircle className="h-10 w-10 mx-auto mb-2" />
              <p>{t('noStudentsForClass')}</p>
            </div>
          ) : (
            <div className="divide-y">
              {students.map((student: any) => (
                <div
                  key={student.id}
                  className="flex items-center gap-3 py-3 cursor-pointer hover:bg-muted/40 px-2 rounded transition-colors"
                  onClick={() => toggleStudent(student.id)}
                >
                  <Checkbox checked={selectedStudents.includes(student.id)} onCheckedChange={() => toggleStudent(student.id)} />
                  <div className="flex-1">
                    <p className="font-medium">
                      {student.profile?.last_name}, {student.profile?.first_name}
                    </p>
                    <p className="text-xs text-muted-foreground">{student.student_number}</p>
                  </div>
                  {student.grade_level && (
                    <Badge variant="outline" className="text-xs">{student.grade_level}</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

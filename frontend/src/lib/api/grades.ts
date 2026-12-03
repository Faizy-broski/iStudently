import { getAuthToken } from './schools'
import { simpleFetch } from './abortable-fetch'
import { handleSessionExpiry } from '@/context/AuthContext'
import { API_URL } from '@/config/api'

// ============================================================================
// GENERIC REQUEST
// ============================================================================

interface ApiResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
  message?: string
  pagination?: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
}

async function apiRequest<T = unknown>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const token = await getAuthToken()

  if (!token) {
    return { success: false, error: 'Authentication required' }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  }

  try {
    const response = await simpleFetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: { ...headers, ...options.headers },
      timeout: 30000
    })

    const data = await response.json()

    if (response.status === 401) {
      await handleSessionExpiry()
      return { success: false, error: 'Session expired' }
    }

    if (!response.ok) {
      return { success: false, error: data.error || 'Request failed' }
    }

    return data
  } catch {
    return { success: false, error: 'Network error' }
  }
}

// ============================================================================
// TYPES
// ============================================================================

export interface GradingScale {
  id: string
  school_id: string
  title: string
  is_default: boolean
  is_active: boolean
  comment?: string | null
  sort_order: number
  hhr_gpa_value?: number | null
  hr_gpa_value?: number | null
  hr_subject_gpa_value?: number | null
  grades?: GradingScaleGrade[]
}

export interface GradingScaleGrade {
  id: string
  grading_scale_id: string
  title: string
  gpa_value: number
  break_off: number
  comment?: string | null
  sort_order: number
  is_active?: boolean
}

export interface Course {
  id: string
  school_id: string
  title: string
  short_name?: string | null
  subject_id?: string | null
  grade_level_id?: string | null
  grading_scale_id?: string | null
  credit_hours: number
  is_active: boolean
  sort_order: number
}

export interface CoursePeriod {
  id: string
  course_id: string
  school_id: string
  /** course_periods.title / short_name columns (the backend selects `*`, and orders by title) */
  title?: string | null
  short_name?: string | null
  teacher_id?: string | null
  secondary_teacher_id?: string | null
  section_id?: string | null
  marking_period_id?: string | null
  academic_year_id?: string | null
  room?: string | null
  is_active: boolean
  does_honor_roll?: boolean
  takes_attendance?: boolean
  calendar_id?: string | null
  allow_teacher_grade_scale?: boolean
  credits?: number | null
  affects_class_rank?: boolean
  parent_course_period_id?: string | null
  sort_order?: number
  teacher?: { first_name?: string; last_name?: string; profile?: { first_name?: string; last_name?: string } }
  first_name: string
  last_name: string
  course?: Course
  marking_period?: { id: string; title: string; short_name: string; mp_type: string } | null
  period?: { id: string; period_name: string; period_number?: number } | null
}

export interface StudentListItem {
  id: string
  student_number: string
  grade_level?: string | null
  confidential_family_status?: string | null
  is_active?: boolean // GET /students returns the full student row
  profile?: {
    first_name: string | null
    father_name?: string | null
    grandfather_name?: string | null
    last_name: string | null
    email?: string | null
    phone?: string | null
    avatar_url?: string | null
    profile_photo_url?: string | null
  }
}

export interface MarkingPeriodOption {
  id: string
  title: string
  short_name: string
  mp_type: string
}

export interface MarkingPeriodFull extends MarkingPeriodOption {
  parent_id: string | null
  does_grades: boolean
  does_comments: boolean
  sort_order: number
  start_date: string | null
  end_date: string | null
  is_active: boolean
}

export interface GroupedMarkingPeriods {
  FY: MarkingPeriodFull[]
  SEM: MarkingPeriodFull[]
  QTR: MarkingPeriodFull[]
  PRO: MarkingPeriodFull[]
}

export interface ReportCardOptions {
  include_student_photo: boolean
  include_teacher: boolean
  include_comments: boolean
  include_percents: boolean
  include_min_max_grades: boolean
  include_credits: boolean
  include_class_average: boolean
  include_class_rank: boolean
  include_group_by_subject: boolean
  include_ytd_absences: boolean
  include_other_attendance_ytd: boolean
  other_attendance_ytd_type: string
  include_mp_absences: boolean
  include_other_attendance_mp: boolean
  other_attendance_mp_type: string
  include_period_absences: boolean
  last_row_total: boolean
  last_row_gpa: boolean
  last_row_class_average: boolean
  last_row_class_rank: boolean
  include_free_text: boolean
  marking_period_ids: string[]
  include_mailing_labels: boolean
}

export interface TranscriptOptions {
  include_grades: boolean
  include_student_photo: boolean
  include_comments: boolean
  include_credits: boolean
  include_credit_hours: boolean
  last_row: 'na' | 'gpa' | 'total'
  include_studies_certificate: boolean
  marking_period_types: string[]
  include_graduation_paths: boolean
}

// ============================================================================
// REPORT CARDS API
// ============================================================================

export async function generateReportCards(params: {
  student_ids: string[]
  options: ReportCardOptions
  campus_id?: string
}) {
  return apiRequest<{ report_cards: unknown[] }>('/report-cards/generate', {
    method: 'POST',
    body: JSON.stringify(params)
  })
}

export async function getReportCardPreview(params: {
  student_id: string
  marking_period_id: string
  campus_id?: string
}) {
  const qp = new URLSearchParams()
  if (params.campus_id) qp.append('campus_id', params.campus_id)
  qp.append('marking_period_id', params.marking_period_id)
  return apiRequest<unknown>(`/report-cards/student/${params.student_id}?${qp}`)
}

// ============================================================================
// TRANSCRIPTS API
// ============================================================================

export async function generateTranscripts(params: {
  student_ids: string[]
  options: TranscriptOptions
  campus_id?: string
}) {
  return apiRequest<{ transcripts: unknown[] }>('/grades-reports/transcripts/generate', {
    method: 'POST',
    body: JSON.stringify(params)
  })
}

export async function getStudentTranscript(studentId: string, campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<unknown>(`/grades-reports/transcript/${studentId}?${qp}`)
}

// ============================================================================
// STUDENTS (for selection list)
// ============================================================================

export async function getStudentsForGrades(params?: {
  campus_id?: string
  grade_level?: string
  section_id?: string
  course_period_id?: string
  search?: string
  page?: number
  limit?: number
}) {
  const qp = new URLSearchParams()
  if (params?.campus_id) qp.append('campus_id', params.campus_id)
  if (params?.grade_level) qp.append('grade_level', params.grade_level)
  if (params?.section_id) qp.append('section_id', params.section_id)
  if (params?.course_period_id) qp.append('course_period_id', params.course_period_id)
  if (params?.search) qp.append('search', params.search)
  if (params?.page) qp.append('page', params.page.toString())
  if (params?.limit) qp.append('limit', (params.limit || 100).toString())
  const query = qp.toString()
  return apiRequest<StudentListItem[]>(`/students${query ? `?${query}` : ''}`)
}

// ============================================================================
// MARKING PERIODS (for filter)
// ============================================================================

export async function getMarkingPeriods(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<MarkingPeriodOption[]>(`/marking-periods?${qp}`)
}

export async function getGroupedMarkingPeriods(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<GroupedMarkingPeriods>(`/marking-periods/grouped?${qp}`)
}

export async function saveBatchGradebookConfig(
  configs: Array<{ key: string; value: string }>,
  campusId?: string
) {
  return apiRequest('/gradebook/config/batch', {
    method: 'POST',
    body: JSON.stringify({ configs, campus_id: campusId }),
  })
}

// ============================================================================
// GRADING SCALES API
// ============================================================================

export async function getGradingScales(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<GradingScale[]>(`/grading-scales?${qp}`)
}

export async function getGradingScale(id: string) {
  return apiRequest<GradingScale>(`/grading-scales/${id}`)
}

export async function createGradingScale(data: Partial<GradingScale>) {
  return apiRequest<GradingScale>('/grading-scales', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateGradingScale(id: string, data: Partial<GradingScale>) {
  return apiRequest<GradingScale>(`/grading-scales/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteGradingScale(id: string) {
  return apiRequest(`/grading-scales/${id}`, { method: 'DELETE' })
}

// Grading Scale Grades (individual grade entries within a scale)
export async function getGradingScaleGrades(scaleId: string) {
  return apiRequest<GradingScaleGrade[]>(`/grading-scales/${scaleId}/grades`)
}

export async function createGradingScaleGrade(scaleId: string, data: Partial<GradingScaleGrade>) {
  return apiRequest<GradingScaleGrade>(`/grading-scales/${scaleId}/grades`, {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateGradingScaleGrade(scaleId: string, gradeId: string, data: Partial<GradingScaleGrade>) {
  return apiRequest<GradingScaleGrade>(`/grading-scales/${scaleId}/grades/${gradeId}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteGradingScaleGrade(scaleId: string, gradeId: string) {
  return apiRequest(`/grading-scales/${scaleId}/grades/${gradeId}`, { method: 'DELETE' })
}

export async function generateGradingScaleGrades(
  scaleId: string,
  params: {
    grade_min: number
    grade_max: number
    grade_step: number
    decimal_separator: '.' | ','
  }
) {
  return apiRequest<GradingScaleGrade[]>(`/grading-scales/${scaleId}/generate`, {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

// ============================================================================
// COURSES API
// ============================================================================

export async function getCourses(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<Course[]>(`/courses?${qp}`)
}

export async function createCourse(data: Partial<Course>) {
  return apiRequest<Course>('/courses', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateCourse(id: string, data: Partial<Course>) {
  return apiRequest<Course>(`/courses/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteCourse(id: string) {
  return apiRequest(`/courses/${id}`, { method: 'DELETE' })
}

// ============================================================================
// FINAL GRADES API
// ============================================================================

export interface StudentFinalGrade {
  id: string
  student_id: string
  course_period_id: string
  marking_period_id: string
  academic_year_id?: string | null
  percent_grade?: number | null
  letter_grade?: string | null
  comment?: string | null
  student?: { id: string; student_number: string; profile?: { first_name: string; last_name: string } }
}

export async function getFinalGrades(params: {
  course_period_id?: string
  marking_period_id?: string
  campus_id?: string
}) {
  const qp = new URLSearchParams()
  if (params.course_period_id) qp.append('course_period_id', params.course_period_id)
  if (params.marking_period_id) qp.append('marking_period_id', params.marking_period_id)
  if (params.campus_id) qp.append('campus_id', params.campus_id)
  return apiRequest<StudentFinalGrade[]>(`/final-grades?${qp}`)
}

export interface SaveFinalGradeDTO {
  student_id: string
  course_period_id: string
  marking_period_id: string
  academic_year_id?: string
  percent_grade?: number | null
  letter_grade?: string | null
  comment?: string | null
  is_override?: boolean
}

export async function saveFinalGrade(data: SaveFinalGradeDTO) {
  return apiRequest<StudentFinalGrade>('/final-grades', { method: 'POST', body: JSON.stringify(data) })
}

// ============================================================================
// HONOR ROLL API  (RosarioSIS-style: per-grade threshold, no rules table)
// ============================================================================

export interface HonorRollStudent {
  student_id: string
  student_number?: string
  first_name: string
  last_name: string
  grade_level: string
  section: string
  teacher?: string
  honor_level: 'high_honor' | 'honor'
}

export async function getHonorRoll(params: {
  marking_period_id?: string
  academic_year_id?: string
  campus_id?: string
}) {
  const qp = new URLSearchParams()
  if (params.marking_period_id) qp.append('marking_period_id', params.marking_period_id)
  if (params.academic_year_id) qp.append('academic_year_id', params.academic_year_id)
  if (params.campus_id) qp.append('campus_id', params.campus_id)
  return apiRequest<HonorRollStudent[]>(`/grades-reports/honor-roll?${qp}`)
}

// ============================================================================
// CLASS RANKS API
// ============================================================================

export async function getClassRanks(params: {
  academic_year_id?: string
  grade_level_id?: string
  campus_id?: string
}) {
  const qp = new URLSearchParams()
  if (params.academic_year_id) qp.append('academic_year_id', params.academic_year_id)
  if (params.grade_level_id) qp.append('grade_level_id', params.grade_level_id)
  if (params.campus_id) qp.append('campus_id', params.campus_id)
  return apiRequest<unknown[]>(`/grades-reports/class-rank?${qp}`)
}

// ============================================================================
// PER-COURSE CLASS RANK API (RosarioSIS GetClassRank)
// ============================================================================

export interface CourseClassRankEntry {
  student_id: string
  student_name: string
  student_number: string | null
  percent_grade: number | null
  letter_grade: string | null
  gpa_value: number | null
  course_rank: number
  total_students: number
}

export async function getCourseClassRank(params: {
  course_period_id: string
  marking_period_id: string
}) {
  const qp = new URLSearchParams()
  qp.append('course_period_id', params.course_period_id)
  qp.append('marking_period_id', params.marking_period_id)
  return apiRequest<CourseClassRankEntry[]>(`/grades-reports/course-class-rank?${qp}`)
}

// ============================================================================
// SEMESTER / FULL YEAR GRADE CASCADING API
// ============================================================================

/**
 * Calculate cascading grades: QTR → SEM → FY.
 * @param mode - 'auto' cascades QTR→SEM→FY, 'sem' calculates SEM only, 'fy' calculates FY only
 */
export async function calculateCascadingGrades(params: {
  course_period_id: string
  marking_period_id: string
  academic_year_id: string
  mode?: 'auto' | 'sem' | 'fy'
}) {
  return apiRequest<{
    sem_result?: { saved: number; errors: string[] }
    fy_result?: { saved: number; errors: string[] }
    saved?: number
    errors?: string[]
  }>('/final-grades/calculate-cascading', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

// ============================================================================
// STUDENT GRADES API
// ============================================================================

export interface StudentFinalGradeEntry {
  id: string
  course_period_id: string
  course_title: string
  teacher_name?: string
  percent_grade?: number | null
  letter_grade?: string | null
  grade_points?: number | null
  credit_hours?: number
  credit_earned?: number
  comment?: string | null
  marking_period_title?: string
}

export async function getStudentGrades(params: {
  student_id: string
  marking_period_id?: string
  campus_id?: string
}) {
  const qp = new URLSearchParams()
  if (params.campus_id) qp.append('campus_id', params.campus_id)
  // The API returns every marking period with nested course / teacher / MP objects:
  // filter to the selected marking period and flatten to the fields the pages show.
  const res = await apiRequest<RawStudentFinalGrade[]>(`/final-grades/student/${params.student_id}?${qp}`)
  if (!res.success || !res.data) return res as unknown as ApiResponse<StudentFinalGradeEntry[]>
  const rows = params.marking_period_id ? res.data.filter((g) => g.marking_period_id === params.marking_period_id) : res.data
  return {
    ...res,
    data: rows.map((g): StudentFinalGradeEntry => {
      const teacher = g.course_period?.teacher?.profile
      return {
        id: g.id,
        course_period_id: g.course_period_id,
        course_title: g.course_period?.course?.title || g.course_period?.title || '—',
        teacher_name: teacher ? `${teacher.first_name ?? ''} ${teacher.last_name ?? ''}`.trim() || undefined : undefined,
        percent_grade: g.percent_grade != null ? Number(g.percent_grade) : null,
        letter_grade: g.letter_grade ?? null,
        grade_points: g.gpa_value != null ? Number(g.gpa_value) : g.grade_points != null ? Number(g.grade_points) : null,
        credit_hours: g.course_period?.course?.credit_hours ?? undefined,
        credit_earned: g.credit_earned ?? undefined,
        comment: g.comment ?? null,
        marking_period_title: g.marking_period?.title,
      }
    }),
  }
}

interface RawStudentFinalGrade {
  id: string
  course_period_id: string
  marking_period_id: string
  percent_grade?: number | string | null
  letter_grade?: string | null
  gpa_value?: number | string | null
  grade_points?: number | string | null
  credit_earned?: number | null
  comment?: string | null
  course_period?: {
    title?: string | null
    course?: { title?: string | null; credit_hours?: number | null } | null
    teacher?: { profile?: { first_name?: string | null; last_name?: string | null } | null } | null
  } | null
  marking_period?: { title?: string } | null
}

// ============================================================================
// PROGRESS REPORTS API
// ============================================================================

export interface ProgressReportOptions {
  include_assigned_date: boolean
  include_due_date: boolean
  exclude_ungraded_ec: boolean
  exclude_ungraded_not_due: boolean
  group_by_category: boolean
  include_mailing_labels: boolean
}

export async function generateProgressReports(params: {
  student_ids: string[]
  options: ProgressReportOptions
  campus_id?: string
}) {
  return apiRequest<{ progress_reports: unknown[] }>('/gradebook/progress-reports', {
    method: 'POST',
    body: JSON.stringify(params)
  })
}

// ============================================================================
// TEACHER COMPLETION API
// ============================================================================

export interface TeacherCompletionEntry {
  staff_id: string
  teacher_name: string
  periods: Record<string, {
    period_title: string
    completed: boolean
    course_period_title?: string
  }>
}

export interface SchoolPeriod {
  id: string
  title: string
  short_name?: string
  sort_order?: number
}

export async function getTeacherCompletion(params: {
  marking_period_id?: string
  school_period_id?: string
  campus_id?: string
}) {
  const qp = new URLSearchParams()
  if (params.marking_period_id) qp.append('marking_period_id', params.marking_period_id)
  if (params.school_period_id) qp.append('school_period_id', params.school_period_id)
  if (params.campus_id) qp.append('campus_id', params.campus_id)
  return apiRequest<TeacherCompletionEntry[]>(`/final-grades/completion?${qp}`)
}

export async function getSchoolPeriods(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<SchoolPeriod[]>(`/periods?${qp}`)
}

// ============================================================================
// FINAL GRADES GENERATION API
// ============================================================================

export interface FinalGradeListOptions {
  include_teacher: boolean
  include_comments: boolean
  include_percents: boolean
  include_min_max_grades: boolean
  include_ytd_absences: boolean
  include_other_attendance_ytd: boolean
  other_attendance_ytd_type: string
  include_mp_absences: boolean
  include_other_attendance_mp: boolean
  other_attendance_mp_type: string
  include_period_absences: boolean
}

export async function generateFinalGradeLists(params: {
  student_ids: string[]
  marking_period_ids: string[]
  options: FinalGradeListOptions
  campus_id?: string
}) {
  return apiRequest<{ grade_lists: unknown[] }>('/final-grades/generate', {
    method: 'POST',
    body: JSON.stringify(params)
  })
}

// ============================================================================
// GRADEBOOK BREAKDOWN API
// ============================================================================

export interface GradebookBreakdownEntry {
  grade_title: string
  gpa_value: number
  student_count: number
}

export interface AssignmentOption {
  id: string
  title: string
  type: 'assignment' | 'assignment_type' | 'totals'
  points?: number
}

export async function getGradebookBreakdown(params: {
  course_period_id: string
  assignment_id?: string
  marking_period_id?: string
  campus_id?: string
}) {
  const qp = new URLSearchParams()
  qp.append('course_period_id', params.course_period_id)
  if (params.assignment_id) qp.append('assignment_id', params.assignment_id)
  if (params.marking_period_id) qp.append('marking_period_id', params.marking_period_id)
  if (params.campus_id) qp.append('campus_id', params.campus_id)
  return apiRequest<GradebookBreakdownEntry[]>(`/gradebook/breakdown?${qp}`)
}

export async function getAssignmentOptions(params: {
  course_period_id: string
  marking_period_id?: string
  campus_id?: string
}) {
  const qp = new URLSearchParams()
  qp.append('course_period_id', params.course_period_id)
  if (params.marking_period_id) qp.append('marking_period_id', params.marking_period_id)
  if (params.campus_id) qp.append('campus_id', params.campus_id)
  return apiRequest<AssignmentOption[]>(`/gradebook/assignment-options?${qp}`)
}

export async function getCoursePeriods(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<CoursePeriod[]>(`/course-periods?${qp}`)
}

// Course Periods nested under a specific course
export async function getCoursePeriodsForCourse(courseId: string) {
  return apiRequest<CoursePeriod[]>(`/courses/${courseId}/periods`)
}

export async function getCoursePeriodById(courseId: string, cpId: string) {
  return apiRequest<CoursePeriod[]>(`/courses/${courseId}/periods/${cpId}`)
}

export interface CreateCoursePeriodDTO {
  course_id: string
  teacher_id: string
  secondary_teacher_id?: string
  section_id?: string
  period_id?: string
  marking_period_id?: string
  grading_scale_id?: string
  campus_id?: string
  title?: string
  short_name?: string
  does_breakoff?: boolean
  does_honor_roll?: boolean
  takes_attendance?: boolean
  calendar_id?: string
  allow_teacher_grade_scale?: boolean
  credits?: number
  affects_class_rank?: boolean
  parent_course_period_id?: string
  academic_year_id: string
  total_seats?: number
  room?: string
  days?: string
  gender_restriction?: string
}

export interface UpdateCoursePeriodDTO {
  teacher_id?: string
  secondary_teacher_id?: string | null
  section_id?: string
  period_id?: string
  marking_period_id?: string
  grading_scale_id?: string
  campus_id?: string
  title?: string
  short_name?: string
  does_breakoff?: boolean
  does_honor_roll?: boolean
  takes_attendance?: boolean
  calendar_id?: string | null
  allow_teacher_grade_scale?: boolean
  credits?: number | null
  affects_class_rank?: boolean
  parent_course_period_id?: string | null
  is_active?: boolean
  total_seats?: number | null
  room?: string | null
  days?: string | null
  gender_restriction?: string | null
  sort_order?: number
}

export async function createCoursePeriod(courseId: string, data: CreateCoursePeriodDTO) {
  return apiRequest<CoursePeriod>(`/courses/${courseId}/periods`, {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateCoursePeriod(courseId: string, cpId: string, data: UpdateCoursePeriodDTO) {
  return apiRequest<CoursePeriod>(`/courses/${courseId}/periods/${cpId}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteCoursePeriod(courseId: string, cpId: string) {
  return apiRequest(`/courses/${courseId}/periods/${cpId}`, { method: 'DELETE' })
}

// ============================================================================
// GPA / CLASS RANK API
// ============================================================================

export interface GPARankEntry {
  student_id: string
  student_name: string
  grade_level?: string
  unweighted_gpa: number
  weighted_gpa: number
  class_rank: number | null
}

export async function getGPARankList(params: {
  marking_period_id?: string
  grade_level_id?: string
  campus_id?: string
  search?: string
}) {
  const qp = new URLSearchParams()
  if (params.marking_period_id) qp.append('marking_period_id', params.marking_period_id)
  if (params.grade_level_id) qp.append('grade_level_id', params.grade_level_id)
  if (params.campus_id) qp.append('campus_id', params.campus_id)
  if (params.search) qp.append('search', params.search)
  return apiRequest<GPARankEntry[]>(`/grades-reports/gpa-rank?${qp}`)
}

// ============================================================================
// GRADEBOOK CONFIGURATION API
// ============================================================================

export interface GradebookConfig {
  assignment_sorting: 'due_date' | 'assigned_date' | 'title' | 'points'
  auto_save_final_grades: boolean
  weight_assignment_types: boolean
  weight_assignments: boolean
  default_assigned_date: boolean
  default_due_date: boolean
  anomalous_max: number
  latency: number | null
  breakoff_grades: Record<string, string>
  comment_codes: Record<string, string>
}

export async function getGradebookConfig(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<GradebookConfig>(`/gradebook/config?${qp}`)
}

export async function saveGradebookConfig(data: Partial<GradebookConfig>, campusId?: string) {
  return apiRequest<GradebookConfig>('/gradebook/config', {
    method: 'PUT',
    body: JSON.stringify({ ...data, campus_id: campusId })
  })
}

// ============================================================================
// GRADEBOOK MATRIX VIEW & GRADE ENTRY
// ============================================================================

export interface GradebookMatrixStudent {
  id: string
  student_number: string
  first_name: string
  last_name: string
}

export interface GradebookMatrixAssignment {
  id: string
  title: string
  points: number
  due_date: string | null
  assignment_type_id: string
  is_active: boolean
  is_extra_credit: boolean
}

export interface GradebookMatrixGrade {
  id: string
  student_id: string
  assignment_id: string
  course_period_id: string
  points: number | null
  letter_grade: string | null
  comment: string | null
  is_exempt: boolean
  is_late: boolean
  is_missing: boolean
}

export interface GradebookMatrix {
  assignment_types: Array<{ id: string; title: string; final_grade_percent: number; sort_order: number }>
  assignments: GradebookMatrixAssignment[]
  students: GradebookMatrixStudent[]
  grades: GradebookMatrixGrade[]
}

export async function getGradebookMatrix(coursePeriodId: string, sectionId?: string) {
  const qs = sectionId ? `&section_id=${sectionId}` : ''
  return apiRequest<GradebookMatrix>(`/gradebook/view?course_period_id=${coursePeriodId}${qs}`)
}

export async function getGradesForAssignment(assignmentId: string) {
  return apiRequest<GradebookMatrixGrade[]>(`/gradebook/grades/assignment/${assignmentId}`)
}

export async function enterGrade(data: {
  assignment_id: string
  student_id: string
  course_period_id: string
  points?: number | null
  letter_grade?: string | null
  comment?: string | null
  is_exempt?: boolean
  is_late?: boolean
  is_missing?: boolean
}) {
  return apiRequest('/gradebook/grades', { method: 'POST', body: JSON.stringify(data) })
}

export async function bulkEnterGrades(data: {
  assignment_id: string
  course_period_id: string
  grades: Array<{
    student_id: string
    points?: number | null
    letter_grade?: string | null
    comment?: string | null
    is_exempt?: boolean
    is_late?: boolean
    is_missing?: boolean
  }>
}) {
  return apiRequest('/gradebook/grades/bulk', { method: 'POST', body: JSON.stringify(data) })
}

export async function createGradebookAssignment(data: {
  title: string
  course_period_id: string
  assignment_type_id: string
  points: number
  due_date?: string | null
  assigned_date?: string | null
  description?: string | null
}) {
  return apiRequest('/gradebook/assignments', { method: 'POST', body: JSON.stringify(data) })
}

// ============================================================================
// REPORT CARD COMMENTS API
// ============================================================================

export interface ReportCardCommentCategory {
  id: string
  title: string
  color?: string | null
  sort_order?: number | null
  comment_count: number
}

export interface ReportCardComment {
  id: string
  title: string
  category_id?: string | null
  course_id?: string | null
  scale_id?: string | null
  sort_order?: number | null
  scale_title?: string | null
}

export async function getReportCardCommentCategories(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<ReportCardCommentCategory[]>(`/report-cards/categories?${qp}`)
}

export async function getReportCardComments(categoryId: string, campusId?: string) {
  const qp = new URLSearchParams()
  qp.append('category_id', categoryId)
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<ReportCardComment[]>(`/report-cards/comments?${qp}`)
}

export async function createReportCardComment(data: Partial<ReportCardComment>) {
  return apiRequest<ReportCardComment>('/report-cards/comments', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateReportCardComment(id: string, data: Partial<ReportCardComment>) {
  return apiRequest<ReportCardComment>(`/report-cards/comments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteReportCardComment(id: string) {
  return apiRequest(`/report-cards/comments/${id}`, { method: 'DELETE' })
}

export async function createReportCardCommentCategory(data: { title: string; color?: string; sort_order?: number }) {
  return apiRequest<ReportCardCommentCategory>('/report-cards/categories', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateReportCardCommentCategory(id: string, data: Partial<ReportCardCommentCategory>) {
  return apiRequest<ReportCardCommentCategory>(`/report-cards/categories/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteReportCardCommentCategory(id: string) {
  return apiRequest(`/report-cards/categories/${id}`, { method: 'DELETE' })
}

// ============================================================================
// COMMENT CODES API
// ============================================================================

export interface CommentCodeScale {
  id: string
  title: string
  comment?: string | null
  sort_order?: number | null
}

export interface CommentCode {
  id: string
  scale_id: string
  title: string
  short_name?: string | null
  comment?: string | null
  sort_order?: number | null
}

// Comment codes live under /report-cards (code-scales + codes); there is no /comment-codes router.
export async function getCommentCodeScales(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<CommentCodeScale[]>(`/report-cards/code-scales?${qp}`)
}

export async function createCommentCodeScale(data: Partial<CommentCodeScale>) {
  return apiRequest<CommentCodeScale>('/report-cards/code-scales', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateCommentCodeScale(id: string, data: Partial<CommentCodeScale>) {
  return apiRequest<CommentCodeScale>(`/report-cards/code-scales/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteCommentCodeScale(id: string) {
  return apiRequest(`/report-cards/code-scales/${id}`, { method: 'DELETE' })
}

/** Codes of one scale (the scales list embeds them; deleted codes are filtered out). */
export async function getCommentCodes(scaleId: string) {
  const res = await apiRequest<(CommentCodeScale & { codes?: (CommentCode & { is_active?: boolean })[] })[]>(`/report-cards/code-scales`)
  if (!res.success) return { ...res, data: undefined } as typeof res & { data?: CommentCode[] }
  const scale = (res.data ?? []).find((s) => s.id === scaleId)
  const codes = (scale?.codes ?? []).filter((c) => c.is_active !== false).map((c) => ({ ...c, scale_id: scaleId }))
  codes.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  return { ...res, data: codes as CommentCode[] }
}

export async function createCommentCode(data: Partial<CommentCode>) {
  const { scale_id, ...rest } = data
  return apiRequest<CommentCode>(`/report-cards/code-scales/${scale_id}/codes`, {
    method: 'POST',
    body: JSON.stringify(rest)
  })
}

export async function updateCommentCode(id: string, data: Partial<CommentCode>) {
  return apiRequest<CommentCode>(`/report-cards/codes/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteCommentCode(id: string) {
  return apiRequest(`/report-cards/codes/${id}`, { method: 'DELETE' })
}

// ============================================================================
// HISTORY MARKING PERIODS API
// ============================================================================

export type HistoryMPType = 'year' | 'semester' | 'quarter'

export interface HistoryMarkingPeriod {
  id: string
  mp_type: HistoryMPType
  name: string
  short_name?: string | null
  post_end_date?: string | null
  school_year: string
}

export async function getHistoryMarkingPeriods(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<HistoryMarkingPeriod[]>(`/history-marking-periods?${qp}`)
}

export async function createHistoryMarkingPeriod(data: Partial<HistoryMarkingPeriod>) {
  return apiRequest<HistoryMarkingPeriod>('/history-marking-periods', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateHistoryMarkingPeriod(id: string, data: Partial<HistoryMarkingPeriod>) {
  return apiRequest<HistoryMarkingPeriod>(`/history-marking-periods/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteHistoryMarkingPeriod(id: string) {
  return apiRequest(`/history-marking-periods/${id}`, { method: 'DELETE' })
}

// ============================================================================
// HISTORICAL GRADES (Edit Report Card Grades) API
// ============================================================================

export interface HistoricalGradeMP {
  mp_id: string
  mp_name: string
  posted: string
  school_year: string
  grade_level?: string | null
  weighted_gpa: number
  weighted_cum: number
  unweighted_gpa: number
  unweighted_cum: number
}

export interface HistoricalGradeEntry {
  id: string
  course_period_id?: string | null
  course_title: string
  grade_letter?: string | null
  grade_percent?: number | null
  gp_scale?: number | null
  unweighted_gp?: number | null
  credit_attempted?: number | null
  credit_earned?: number | null
  comment?: string | null
  class_rank?: number | null
}

export async function getHistoricalGradeMPs(studentId: string) {
  return apiRequest<HistoricalGradeMP[]>(`/historical-grades/student/${studentId}/marking-periods`)
}

export async function getHistoricalGrades(studentId: string, mpId: string) {
  return apiRequest<HistoricalGradeEntry[]>(`/historical-grades/student/${studentId}?marking_period_id=${mpId}`)
}

export async function createHistoricalGrade(studentId: string, mpId: string, data: Partial<HistoricalGradeEntry>) {
  return apiRequest<HistoricalGradeEntry>(`/historical-grades/student/${studentId}`, {
    method: 'POST',
    body: JSON.stringify({ ...data, marking_period_id: mpId })
  })
}

export async function updateHistoricalGrade(id: string, data: Partial<HistoricalGradeEntry>) {
  return apiRequest<HistoricalGradeEntry>(`/historical-grades/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteHistoricalGrade(id: string) {
  return apiRequest(`/historical-grades/${id}`, { method: 'DELETE' })
}

// ============================================================================
// GRADEBOOK ASSIGNMENT TYPES API
// ============================================================================

export interface GradebookAssignmentType {
  id: string
  school_id: string
  campus_id?: string | null
  title: string
  sort_order: number
  color?: string | null
  final_grade_percent?: number | null
  created_at?: string
}

export async function getGradebookAssignmentTypes(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<GradebookAssignmentType[]>(`/gradebook/assignment-types?${qp}`)
}

export async function createGradebookAssignmentType(data: Partial<GradebookAssignmentType>) {
  return apiRequest<GradebookAssignmentType>('/gradebook/assignment-types', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateGradebookAssignmentType(id: string, data: Partial<GradebookAssignmentType>) {
  return apiRequest<GradebookAssignmentType>(`/gradebook/assignment-types/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteGradebookAssignmentType(id: string) {
  return apiRequest(`/gradebook/assignment-types/${id}`, { method: 'DELETE' })
}

// ============================================================================
// MASS CREATE ASSIGNMENT API
// ============================================================================

export interface MassCreateAssignmentDTO {
  title: string
  assignment_type_id: string
  points: number
  default_points?: number | null
  weight?: number | null
  description?: string | null
  assigned_date?: string | null
  due_date?: string | null
  enable_submission?: boolean
  course_period_ids: string[]
}

export async function massCreateAssignment(data: MassCreateAssignmentDTO) {
  return apiRequest<{ created_count: number }>('/gradebook/assignments/mass-create', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

// ============================================================================
// HISTORICAL GRADE MP MANAGEMENT API
// ============================================================================

export async function addHistoricalMP(studentId: string, data: { marking_period_id: string; grade_level?: string }) {
  return apiRequest<HistoricalGradeMP>(`/historical-grades/student/${studentId}/marking-periods`, {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function removeHistoricalMP(studentId: string, mpId: string) {
  return apiRequest(`/historical-grades/student/${studentId}/marking-periods/${mpId}`, {
    method: 'DELETE'
  })
}

export async function updateHistoricalMP(studentId: string, mpId: string, data: { grade_level?: string }) {
  return apiRequest<HistoricalGradeMP>(`/historical-grades/student/${studentId}/marking-periods/${mpId}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

// ============================================================================
// GRADUATION PATHS API
// ============================================================================

export interface GraduationPath {
  id: string
  school_id: string
  title: string
  comment?: string | null
  is_active: boolean
  created_at?: string
  updated_at?: string
  grade_level_count?: number
  subject_count?: number
  student_count?: number
  grade_levels?: GraduationPathGradeLevel[]
  subjects?: GraduationPathSubject[]
  students?: GraduationPathStudent[]
}

export interface GraduationPathGradeLevel {
  id: string
  graduation_path_id: string
  grade_level_id: string
  grade_level?: {
    id: string
    name: string
    order_index: number
  }
}

export interface GraduationPathSubject {
  id: string
  graduation_path_id: string
  subject_id: string
  credits: number
  subject?: {
    id: string
    name: string
    code: string
  }
}

export interface GraduationPathStudent {
  id: string
  graduation_path_id: string
  student_id: string
  student?: {
    id: string
    student_number: string
    profile?: {
      first_name: string | null
      last_name: string | null
    }
  }
}

export interface StudentCreditDetail {
  subject_id: string
  subject_name: string
  credits_required: number
  credits_earned: number
}

// ── Paths CRUD ──────────────────────────────────────────────────

export async function getGraduationPaths(campusId?: string) {
  const qp = new URLSearchParams()
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<GraduationPath[]>(`/graduation-paths?${qp}`)
}

export async function getGraduationPath(id: string) {
  return apiRequest<GraduationPath>(`/graduation-paths/${id}`)
}

export async function createGraduationPath(data: { title: string; comment?: string }) {
  return apiRequest<GraduationPath>('/graduation-paths', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateGraduationPath(id: string, data: { title?: string; comment?: string }) {
  return apiRequest<GraduationPath>(`/graduation-paths/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteGraduationPath(id: string) {
  return apiRequest(`/graduation-paths/${id}`, { method: 'DELETE' })
}

// ── Grade Levels Assignment ─────────────────────────────────────

export async function getPathGradeLevels(pathId: string) {
  return apiRequest<GraduationPathGradeLevel[]>(`/graduation-paths/${pathId}/grade-levels`)
}

export async function assignGradeLevels(pathId: string, gradeLevelIds: string[]) {
  return apiRequest<GraduationPathGradeLevel[]>(`/graduation-paths/${pathId}/grade-levels`, {
    method: 'POST',
    body: JSON.stringify({ grade_level_ids: gradeLevelIds })
  })
}

export async function removePathGradeLevel(pathId: string, gradeLevelId: string) {
  return apiRequest(`/graduation-paths/${pathId}/grade-levels/${gradeLevelId}`, { method: 'DELETE' })
}

// ── Subjects Assignment ─────────────────────────────────────────

export async function getPathSubjects(pathId: string) {
  return apiRequest<GraduationPathSubject[]>(`/graduation-paths/${pathId}/subjects`)
}

export async function assignPathSubjects(pathId: string, subjects: { subject_id: string; credits: number }[]) {
  return apiRequest<GraduationPathSubject[]>(`/graduation-paths/${pathId}/subjects`, {
    method: 'POST',
    body: JSON.stringify({ subjects })
  })
}

export async function updatePathSubjectCredits(pathId: string, subjectId: string, credits: number) {
  return apiRequest<GraduationPathSubject>(`/graduation-paths/${pathId}/subjects/${subjectId}`, {
    method: 'PUT',
    body: JSON.stringify({ credits })
  })
}

export async function removePathSubject(pathId: string, subjectId: string) {
  return apiRequest(`/graduation-paths/${pathId}/subjects/${subjectId}`, { method: 'DELETE' })
}

// ── Students Assignment ─────────────────────────────────────────

export async function getPathStudents(pathId: string) {
  return apiRequest<GraduationPathStudent[]>(`/graduation-paths/${pathId}/students`)
}

export async function assignPathStudents(pathId: string, studentIds: string[]) {
  return apiRequest<GraduationPathStudent[]>(`/graduation-paths/${pathId}/students`, {
    method: 'POST',
    body: JSON.stringify({ student_ids: studentIds })
  })
}

export async function removePathStudent(pathId: string, studentId: string) {
  return apiRequest(`/graduation-paths/${pathId}/students/${studentId}`, { method: 'DELETE' })
}

export async function getStudentCreditsDetail(pathId: string, studentId: string) {
  return apiRequest<StudentCreditDetail[]>(`/graduation-paths/${pathId}/students/${studentId}/credits`)
}

// ============================================================================
// IMPORT GRADEBOOK GRADES
// ============================================================================

export interface ImportGradebookGradesDTO {
  course_period_id: string
  import_first_row: boolean
  student_identifier: 'name' | 'student_number'
  name_columns?: { first_name_col?: number; last_name_col?: number }
  student_number_col?: number
  mappings: { assignment_id: string; column_index: number }[]
  rows: string[][]
}

export interface ImportGradesResult {
  imported: number
  skipped: number
  errors: { row: number; reason: string }[]
}

export async function importGradebookGrades(data: ImportGradebookGradesDTO) {
  return apiRequest<ImportGradesResult>('/gradebook/grades/import', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

// ============================================================================
// ANOMALOUS GRADES (ADVANCED) 
// ============================================================================

export interface AnomalousGradesAdvancedParams {
  course_period_id?: string
  student_id?: string
  /** Admin-only override: look up anomalous grades for this teacher (staff id) instead of the caller */
  staff_id?: string
  include_all_courses?: boolean
  include_inactive?: boolean
  missing?: boolean
  negative?: boolean
  exceed_max?: boolean
  max_ratio?: number
  extra_credit?: boolean
  advanced?: boolean
}

export async function getAnomalousGradesAdvanced(params: AnomalousGradesAdvancedParams) {
  const qp = new URLSearchParams()
  if (params.course_period_id) qp.append('course_period_id', params.course_period_id)
  if (params.student_id) qp.append('student_id', params.student_id)
  if (params.staff_id) qp.append('staff_id', params.staff_id)
  if (params.include_all_courses) qp.append('include_all_courses', 'true')
  if (params.include_inactive) qp.append('include_inactive', 'true')
  if (params.missing !== undefined) qp.append('missing', params.missing.toString())
  if (params.negative !== undefined) qp.append('negative', params.negative.toString())
  if (params.exceed_max !== undefined) qp.append('exceed_max', params.exceed_max.toString())
  if (params.max_ratio !== undefined) qp.append('max_ratio', params.max_ratio.toString())
  if (params.extra_credit !== undefined) qp.append('extra_credit', params.extra_credit.toString())
  qp.append('advanced', 'true')

  return apiRequest<any[]>(`/gradebook/anomalous?${qp}`)
}

// ============================================================================
// ASSIGNMENT TYPES
// ============================================================================

export interface AssignmentType {
  id: string
  course_period_id?: string
  course_id: string
  title: string
  sort_order?: number
  color?: string
  school_id: string
}

export async function getAssignmentTypes(coursePeriodId: string) {
  return apiRequest<AssignmentType[]>(`/gradebook/assignment-types?course_period_id=${coursePeriodId}`)
}

export async function createAssignmentType(data: Partial<AssignmentType>) {
  return apiRequest<AssignmentType>('/gradebook/assignment-types', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateAssignmentType(id: string, data: Partial<AssignmentType>) {
  return apiRequest<AssignmentType>(`/gradebook/assignment-types/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteAssignmentType(id: string) {
  return apiRequest(`/gradebook/assignment-types/${id}`, { method: 'DELETE' })
}

// ============================================================================
// ASSIGNMENTS
// ============================================================================

export interface Assignment {
  id: string
  assignment_type_id: string
  course_period_id: string
  marking_period_id: string
  title: string
  points: number
  default_points?: number
  weight?: number
  description?: string
  file_url?: string
  assigned_date: string
  due_date: string
  enable_submission: boolean
}

export async function getAssignmentsByStaff(coursePeriodId: string, markingPeriodId: string, assignmentTypeId?: string) {
  const qp = new URLSearchParams()
  qp.append('course_period_id', coursePeriodId)
  qp.append('marking_period_id', markingPeriodId)
  if (assignmentTypeId) qp.append('assignment_type_id', assignmentTypeId)
  return apiRequest<Assignment[]>(`/gradebook/assignments/staff?${qp}`)
}

export async function getAssignments(coursePeriodId: string, assignmentTypeId?: string) {
  const qp = new URLSearchParams()
  qp.append('course_period_id', coursePeriodId)
  if (assignmentTypeId) qp.append('assignment_type_id', assignmentTypeId)
  return apiRequest<Assignment[]>(`/gradebook/assignments?${qp}`)
}

export async function createAssignment(data: Partial<Assignment>) {
  return apiRequest<Assignment>('/gradebook/assignments', {
    method: 'POST',
    body: JSON.stringify(data)
  })
}

export async function updateAssignment(id: string, data: Partial<Assignment>) {
  return apiRequest<Assignment>(`/gradebook/assignments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  })
}

export async function deleteAssignment(id: string) {
  return apiRequest(`/gradebook/assignments/${id}`, { method: 'DELETE' })
}

// ============================================================================
// STUDENT GRADES DASHBOARD
// ============================================================================

export interface StudentCourseGradeSummary {
  course_period_id: string
  course_title: string
  teacher_name?: string
  percent?: number
  letter?: string
  ungraded_count?: number
}

export interface StudentAssignmentGrade {
  assignment_id: string
  title: string
  category: string
  points_received?: number
  points_possible: number
  percent?: number
  letter?: string
  comment?: string
  due_date?: string
  assigned_date?: string
  description?: string
  teacher_name?: string
  course_title?: string
}

export async function getStudentGradesSummaryAPI(studentId: string, markingPeriodId?: string, campusId?: string) {
  const qp = new URLSearchParams()
  if (markingPeriodId) qp.append('marking_period_id', markingPeriodId)
  if (campusId) qp.append('campus_id', campusId)
  return apiRequest<StudentCourseGradeSummary[]>(`/gradebook/grades/summary/student/${studentId}?${qp}`)
}

export async function getStudentCourseDetailedGrades(studentId: string, coursePeriodId: string) {
  const qp = new URLSearchParams()
  qp.append('course_period_id', coursePeriodId)
  return apiRequest<StudentAssignmentGrade[]>(`/gradebook/grades/student/${studentId}?${qp}`)
}

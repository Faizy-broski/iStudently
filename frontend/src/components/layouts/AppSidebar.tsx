'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Menu, X, ChevronLeft, ChevronRight, ChevronDown, Calendar, GraduationCap, User, BookOpen } from 'lucide-react'
import { useTranslations, useMessages, useLocale } from 'next-intl'
import { cn } from '@/lib/utils'
import { SidebarMenuItem } from '@/config/sidebar'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from '@/components/ui/sheet'
import { useAuth } from '@/context/AuthContext'
import { useAcademic, getStoredSelectedQuarterId, type SelectedCoursePeriod } from '@/context/AcademicContext'
import { getMarkingPeriods, type MarkingPeriod } from '@/lib/api/marking-periods'
import { getMarkingPeriodGroups } from '@/lib/api/marking-period-groups'
import { getGradeLevels } from '@/lib/api/academics'
import { getStudentById } from '@/lib/api/students'
import { getMyCoursePeriods, type CoursePeriod } from '@/lib/api/courses'
import { useCampus } from '@/context/CampusContext'
import { SchoolLogo } from '@/components/shared/SchoolLogo'
import { useSchoolSettings } from '@/context/SchoolSettingsContext'
import { usePlatformBranding } from '@/hooks/usePlatformBranding'
import { ProfileViewContext } from '@/context/ProfileViewContext'
import { useParentDashboardSafe } from '@/context/ParentDashboardContext'
import { getPreferredDateFormat, formatDateWithPreference } from '@/lib/utils/dateFormat'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Building2 } from 'lucide-react'
import { toast } from 'sonner'
import { useSidebarTheme } from '@/context/SidebarThemeContext'
import { getWidgetData, type WeatherWidgetData } from '@/lib/api/weather'
import { getAuthToken } from '@/lib/api/schools'
import { Cloud } from 'lucide-react'
import { withTimeout } from '@/lib/utils/with-timeout'

// --- Context & Provider (Same as before) ---
interface AppSidebarProps {
  menuItems: SidebarMenuItem[]
  className?: string
}

// Sidebar text is styled everywhere with hardcoded Tailwind `text-white`/
// `text-white/NN` utility classes (dozens of usages across nav items, the
// header, dropdowns, badges). The Sidebar Theme editor lets an admin pick a
// custom `text_color`, and its own live preview honors it — but nothing in
// the real sidebar ever read `text_color` to override those classes, so the
// setting silently did nothing outside the preview. Rather than rewrite
// every one of those class usages to a dynamic value, this scopes a CSS
// override to whichever container renders it (desktop `<aside>` / mobile
// `<SheetContent>`, both tagged `data-sidebar-textcolor`), remapping each
// `text-white` opacity variant to the same opacity of the configured color
// via color-mix so relative emphasis (headings vs. secondary labels) is
// preserved instead of flattening everything to one solid color.
const SIDEBAR_TEXT_WHITE_OPACITIES = [90, 80, 70, 65, 60, 40, 30] as const
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/

function SidebarTextColorStyle({ color }: { color?: string | null }) {
  if (!color || !HEX_COLOR_RE.test(color)) return null
  const rules = [
    `[data-sidebar-textcolor] { color: ${color}; }`,
    `[data-sidebar-textcolor] .text-white { color: ${color} !important; }`,
    ...SIDEBAR_TEXT_WHITE_OPACITIES.map(
      (pct) =>
        `[data-sidebar-textcolor] .text-white\\/${pct} { color: color-mix(in srgb, ${color} ${pct}%, transparent) !important; }`
    ),
  ]
  return <style>{rules.join('\n')}</style>
}

interface SidebarContextType {
  isCollapsed: boolean
  setIsCollapsed: (collapsed: boolean) => void
  isMobileOpen: boolean
  setIsMobileOpen: (open: boolean) => void
}

const SidebarContext = React.createContext<SidebarContextType | undefined>(undefined)

export function useSidebarContext() {
  const context = React.useContext(SidebarContext)
  if (!context) {
    throw new Error('useSidebarContext must be used within SidebarProvider')
  }
  return context
}

// --- Hijri date conversion (Kuwaiti algorithm) ---
function toHijri(date: Date) {
  const jd = Math.floor(date.getTime() / 86400000) + 2440588
  let l = jd - 1948440 + 10632
  const n = Math.floor((l - 1) / 10631)
  l = l - 10631 * n + 354
  const j =
    Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) +
    Math.floor(l / 5670) * Math.floor((43 * l) / 15238)
  l =
    l -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29
  const month = Math.floor((24 * l) / 709)
  const day = l - Math.floor((709 * month) / 24)
  const year = 30 * n + j - 30
  return { day, month, year }
}

const HIJRI_MONTHS_EN = [
  'Muharram','Safar','Rabi al-Awwal','Rabi al-Thani',
  'Jumada al-Awwal','Jumada al-Thani','Rajab','Shaban',
  'Ramadan','Shawwal','Dhu al-Qidah','Dhu al-Hijjah',
]

const HIJRI_MONTHS_AR = [
  'محرم','صفر','ربيع الأول','ربيع الثاني',
  'جمادى الأولى','جمادى الثانية','رجب','شعبان',
  'رمضان','شوال','ذو القعدة','ذو الحجة',
]

// Week number relative to the school's current academic year start date (not
// the calendar/ISO week of the year) — a school created mid-year should show
// as its own "Week 1", not whatever ISO week the calendar happens to be on.
// Counts full 7-day blocks elapsed since the start date itself (day 0-6 of the
// year = Week 1, day 7-13 = Week 2, ...) rather than snapping to the Monday of
// each date's calendar week — that snapping made the count jump to "Week 2"
// after as little as one day whenever the year didn't start on a Monday
// (e.g. a Sunday start rolls into the next Monday almost immediately).
function getAcademicWeek(date: Date, academicYearStartDate: string | null | undefined) {
  if (!academicYearStartDate) return 1
  // academicYearStartDate is a date-only string ("2026-09-13"). Parsing that
  // with `new Date(...)` reads it as UTC midnight, which — in any timezone
  // behind UTC — lands on the *previous* local day once converted back to
  // local Y/M/D below, silently shifting the whole count by a day. Pull the
  // Y/M/D components out directly instead of going through UTC.
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(academicYearStartDate)
  const start = dateOnlyMatch
    ? new Date(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3]))
    : new Date(academicYearStartDate)
  if (isNaN(start.getTime())) return 1
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diffDays = Math.round((startOfDay(date).getTime() - startOfDay(start).getTime()) / 86400000)
  return Math.max(1, Math.floor(diffDays / 7) + 1)
}

const HIJRI_OFFSET_KEY = 'studently_global_hijri_offset'

// --- Sidebar Header: campus logo + admin name + live date/time ---
function SidebarHeader({ isCollapsed }: { isCollapsed: boolean }) {
  const { profile } = useAuth()
  const campusContext = useCampus()
  const selectedCampus = campusContext?.selectedCampus
  const { currentAcademicYear } = useAcademic()
  const { branding } = usePlatformBranding()
  const locale = useLocale()
  const isAr = locale === 'ar'

  const { isPluginActive } = useSchoolSettings()
  const campusId = campusContext?.selectedCampus?.id

  const [now, setNow] = React.useState(() => new Date())
  React.useEffect(() => {
    // The header shows hours and minutes: re-render only when the minute changes (it re-rendered
    // the whole sidebar header every second).
    const timer = setInterval(() => setNow((prev) => {
      const d = new Date()
      return d.getMinutes() === prev.getMinutes() && d.getHours() === prev.getHours() && d.getDate() === prev.getDate() ? prev : d
    }), 1000)
    return () => clearInterval(timer)
  }, [])

  // Sidebar weather — only fetches when weather_alerts plugin is active
  const [sidebarWeather, setSidebarWeather] = React.useState<WeatherWidgetData | null>(null)
  const weatherActive = isPluginActive('weather_alerts')
  React.useEffect(() => {
    if (!weatherActive) { setSidebarWeather(null); return }
    let cancelled = false
    ;(async () => {
      const token = await getAuthToken()
      if (!token || cancelled) return
      const res = await getWidgetData(token, campusId)
      if (!cancelled && res.success && res.data) setSidebarWeather(res.data)
    })()
    return () => { cancelled = true }
  }, [weatherActive, campusId])

  // "Week N" is anchored to the first day of actual instruction, not the
  // academic_years row's start_date (often an administrative/enrollment date
  // set well before the first marking period actually begins). Prefer the
  // current academic year's Full-Year marking period start_date; fall back to
  // the earliest Semester/Quarter start_date within the year, then finally to
  // the academic year's own start_date if no marking periods are configured.
  const [schoolYearStartDate, setSchoolYearStartDate] = React.useState<string | null | undefined>(undefined)
  React.useEffect(() => {
    let active = true
    async function loadSchoolYearStart() {
      if (!selectedCampus?.id || !currentAcademicYear) {
        setSchoolYearStartDate(currentAcademicYear?.start_date ?? null)
        return
      }
      try {
        const all = await withTimeout(() => getMarkingPeriods(selectedCampus.id))
        if (!active) return
        const inYear = (all || []).filter(
          mp => mp.start_date && mp.start_date >= currentAcademicYear.start_date && mp.start_date <= currentAcademicYear.end_date
        )
        const fullYear = inYear.find(mp => mp.mp_type === 'FY')
        const earliest = inYear
          .filter(mp => mp.mp_type === 'SEM' || mp.mp_type === 'QTR')
          .sort((a, b) => (a.start_date! < b.start_date! ? -1 : 1))[0]
        setSchoolYearStartDate(fullYear?.start_date ?? earliest?.start_date ?? currentAcademicYear.start_date)
      } catch {
        if (active) setSchoolYearStartDate(currentAcademicYear.start_date)
      }
    }
    loadSchoolYearStart()
    return () => { active = false }
  }, [selectedCampus?.id, currentAcademicYear])

  const [hijriOffset, setHijriOffset] = React.useState<number>(() => {
    if (typeof window === 'undefined') return 0
    return parseInt(localStorage.getItem(HIJRI_OFFSET_KEY) || '0', 10) || 0
  })
  React.useEffect(() => {
    const handler = (e: Event) => {
      const offset = (e as CustomEvent<number>).detail
      if (typeof offset === 'number') setHijriOffset(offset)
    }
    window.addEventListener('hijri-offset-changed', handler)
    return () => window.removeEventListener('hijri-offset-changed', handler)
  }, [])

  const [preferredDateFormat, setPreferredDateFormatState] = React.useState<string>(() => {
    return getPreferredDateFormat()
  })
  React.useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail
      if (typeof detail === 'string') {
        setPreferredDateFormatState(detail)
      } else {
        setPreferredDateFormatState(getPreferredDateFormat())
      }
    }
    window.addEventListener('preferred-date-format-changed', handler)
    window.addEventListener('storage', handler)
    return () => {
      window.removeEventListener('preferred-date-format-changed', handler)
      window.removeEventListener('storage', handler)
    }
  }, [])

  // When super_admin is impersonating a school, show that school's name even if no campus is loaded
  const impersonatedSchoolId =
    typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolId') : null
  const impersonatedSchoolName =
    typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolName') : null
  const impersonatedSchoolLogoUrl =
    typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolLogoUrl') : null
  const impersonatedSchoolLogoShape =
    typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolLogoShape') : null
  const impersonatedSchoolLogoBorderWidth =
    typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolLogoBorderWidth') : null
  const impersonatedSchoolLogoBorderColor =
    typeof window !== 'undefined' ? sessionStorage.getItem('impersonatedSchoolLogoBorderColor') : null

  // Base fallbacks (Regular user's profile school)
  let resolvedLogoUrl = profile?.school?.logo_url ?? null
  type LogoShape = 'circle' | 'square' | 'rounded' | 'rectangle'
  let resolvedLogoShape: LogoShape = profile?.school?.logo_shape ?? 'square'
  let resolvedBorderWidth = profile?.school?.logo_border_width ?? 0
  let resolvedBorderColor = profile?.school?.logo_border_color ?? '#ffffff'

  // Impersonated school (Super Admin) - overrides profile
  if (impersonatedSchoolId) {
    if (impersonatedSchoolLogoUrl) resolvedLogoUrl = impersonatedSchoolLogoUrl
    if (impersonatedSchoolLogoShape && ['circle', 'square', 'rounded', 'rectangle'].includes(impersonatedSchoolLogoShape)) {
      resolvedLogoShape = impersonatedSchoolLogoShape as LogoShape
    }
    if (impersonatedSchoolLogoBorderWidth) resolvedBorderWidth = parseInt(impersonatedSchoolLogoBorderWidth)
    if (impersonatedSchoolLogoBorderColor) resolvedBorderColor = impersonatedSchoolLogoBorderColor
  }

  // Selected campus - overrides root school IF it has its own logo or custom appearance
  // If a campus doesn't have its own logo URL or border width, inherit from parent school settings.
  // Guarded to a genuinely distinct campus (not the admin's own root school) — CampusContext
  // caches this data for up to 10 minutes, so when it's the same entity as profile.school we
  // prefer the freshly-fetched profile data instead of a possibly-stale cached copy.
  const isDistinctCampus = !!selectedCampus && (selectedCampus.id !== profile?.school_id || !profile?.school)
  if (isDistinctCampus) {
    if (selectedCampus.logo_url) {
      resolvedLogoUrl = selectedCampus.logo_url
    } else if (profile?.school?.logo_url) {
      resolvedLogoUrl = profile.school.logo_url
    }

    if (selectedCampus.logo_shape) resolvedLogoShape = selectedCampus.logo_shape
    if (selectedCampus.logo_border_width !== undefined && selectedCampus.logo_border_width !== null) {
      const parsedWidth = Number(selectedCampus.logo_border_width)
      if (!isNaN(parsedWidth)) resolvedBorderWidth = parsedWidth
    }
    if (selectedCampus.logo_border_color) resolvedBorderColor = selectedCampus.logo_border_color
  }

  // Super admin's own sidebar (not impersonating a school) - shape/border come
  // from the platform-wide branding setting instead of the hardcoded default,
  // so the shape picked in Super Admin Settings actually shows up here.
  if (profile?.role === 'super_admin' && !impersonatedSchoolId) {
    resolvedLogoShape = branding?.logo_shape ?? profile?.logo_shape ?? resolvedLogoShape
    resolvedBorderWidth = branding?.logo_border_width ?? profile?.logo_border_width ?? resolvedBorderWidth
    resolvedBorderColor = branding?.logo_border_color ?? profile?.logo_border_color ?? resolvedBorderColor
  }

  // Fallback: If no school or campus logo exists, check the user/superadmin profile's avatar photo or logo
  if (!resolvedLogoUrl) {
    resolvedLogoUrl = profile?.profile_photo_url || profile?.avatar_url || null
    if (profile?.role === 'super_admin') {
      if (branding?.logo_shape || profile?.logo_shape) resolvedLogoShape = branding?.logo_shape ?? profile?.logo_shape ?? resolvedLogoShape
      if (branding?.logo_border_width !== undefined || profile?.logo_border_width !== undefined) resolvedBorderWidth = branding?.logo_border_width ?? profile?.logo_border_width ?? resolvedBorderWidth
      if (branding?.logo_border_color || profile?.logo_border_color) resolvedBorderColor = branding?.logo_border_color ?? profile?.logo_border_color ?? resolvedBorderColor
    }
  }

  const displayLogoUrl = resolvedLogoUrl
  const logoShape = resolvedLogoShape as any
  const logoBorderWidth = resolvedBorderWidth
  const logoBorderColor = resolvedBorderColor

  const adminName = profile
    ? profile.role === 'super_admin' && impersonatedSchoolId
      ? (isAr ? 'مدير المدرسة' : 'School Admin')
      : `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || (profile.role === 'super_admin' ? (isAr ? 'المالك الرئيسي' : 'Master Owner') : '')
    : ''

  const displayName = (isDistinctCampus ? selectedCampus?.name : null) || impersonatedSchoolName || profile?.school?.name || 'No Campus'
  const rawInitialsString = (isDistinctCampus ? selectedCampus?.short_name : null) || (displayName !== 'No Campus' ? displayName : adminName) || 'Super Admin'
  const initials = rawInitialsString
    ? rawInitialsString.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
    : 'SA'

  // Gregorian — using system preferred date format
  const bcp = isAr ? 'ar-SA' : 'en-US'
  const dayName = now.toLocaleDateString(bcp, { weekday: 'long' })
  const formattedDate = formatDateWithPreference(now, preferredDateFormat)
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
  const weekNum = getAcademicWeek(now, schoolYearStartDate ?? currentAcademicYear?.start_date)

  // Hijri — month name in Arabic, digits stay Western Arabic
  const hijriBase = hijriOffset !== 0
    ? new Date(now.getTime() + hijriOffset * 86400000)
    : now
  const h = toHijri(hijriBase)
  const hijriMonths = isAr ? HIJRI_MONTHS_AR : HIJRI_MONTHS_EN
  const hijriStr = `${h.day} ${hijriMonths[h.month - 1]} ${h.year}`

  const isLoadingCampuses = campusContext?.loading ?? true
  const isSuperAdminWithoutSchool = profile?.role === 'super_admin' && !impersonatedSchoolId
  const showPulse = !displayLogoUrl && !isSuperAdminWithoutSchool && !selectedCampus && isLoadingCampuses

  if (isCollapsed) {
    return (
      <div className="flex flex-col items-center py-4 mb-2">
        <div className="flex justify-center items-center">
          {showPulse ? (
            <div className="w-10 h-10 rounded-lg bg-white/20 animate-pulse" />
          ) : (
            <SchoolLogo
              logoUrl={displayLogoUrl}
              alt={displayName}
              shape={logoShape}
              borderWidth={logoBorderWidth}
              borderColor={logoBorderColor}
              size={40}
              className={logoBorderWidth > 0 ? "shadow-md" : "ring-2 ring-white/20 shadow-md"}
              fallback={
                <span className="text-[#003dd6] font-bold text-xs">{initials}</span>
              }
            />
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 pt-6 pb-5 mb-1 border-b border-white/10 flex flex-col items-center text-center">
      {/* Campus logo — centered, properly respecting its own shape */}
      <div className="mb-3 flex justify-center items-center">
        {showPulse ? (
          <div className="w-24 h-24 rounded-xl bg-white/20 animate-pulse" />
        ) : (
          <SchoolLogo
            logoUrl={displayLogoUrl}
            alt={displayName}
            shape={logoShape}
            borderWidth={logoBorderWidth}
            borderColor={logoBorderColor}
            size={90}
            className={logoBorderWidth > 0 ? "shadow-lg" : "ring-2 ring-white/30 shadow-lg"}
            fallback={
              <span className="text-[#003dd6] font-bold text-2xl tracking-wider">{initials}</span>
            }
          />
        )}
      </div>

      {/* Admin name & School name */}
      <p className="text-white/80 text-xs font-medium tracking-wide truncate w-full">{adminName}</p>
      <p className="text-white font-bold text-lg sm:text-xl leading-snug truncate w-full mt-1">{displayName}</p>

      {/* Date / time */}
      <div className="mt-3 w-full bg-white/10 rounded-lg px-3 py-2.5 space-y-1.5 text-center rtl:text-center">
        <p className="text-white font-semibold text-sm">
          {dayName}, {formattedDate}
        </p>
        <p className="text-white/65 text-xs">{hijriStr}</p>
        <div className="flex items-center rtl:flex-row-reverse justify-center gap-2 text-xs text-white/65">
          <span className="font-medium">{timeStr}</span>
          <span className="text-white/30">|</span>
          <span>{isAr ? `الأسبوع ${weekNum}` : `Week ${weekNum}`}</span>
        </div>
        {sidebarWeather && (
          <div className="flex items-center justify-center gap-1.5 text-xs text-white/75 border-t border-white/15 pt-1.5">
            {sidebarWeather.weather.current.condition.icon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`https:${sidebarWeather.weather.current.condition.icon}`}
                alt=""
                className="h-5 w-5 -my-1"
              />
            ) : (
              <Cloud className="h-3.5 w-3.5" />
            )}
            <span className="font-semibold">{Math.round(sidebarWeather.weather.current.temp_c)}°C</span>
            <span className="text-white/50">·</span>
            <span className="truncate max-w-[110px]">{sidebarWeather.weather.current.condition.text}</span>
          </div>
        )}
      </div>
    </div>
  )
}

// Academic Year, Quarter & (for teachers) Course Period Selectors
function AcademicSelectors() {
  const ts = useTranslations('sidebarSel')
  const { profile } = useAuth()
  const locale = useLocale()
  const isAr = locale === 'ar'
  const {
    academicYears,
    selectedAcademicYear,
    selectedQuarter,
    selectedCoursePeriod,
    setSelectedAcademicYear,
    setSelectedQuarter,
    setSelectedCoursePeriod,
    currentAcademicYear,
    loading
  } = useAcademic()
  const campusContext = useCampus()
  // Admins/Librarians/super_admin (impersonating) can switch campuses via the dropdown.
  // Students/Teachers/Parents are bound to their assigned campus (or the main school if null).
  const isImpersonating = typeof window !== 'undefined' && !!sessionStorage.getItem('impersonatedSchoolId')
  const isAdminLike = profile?.role === 'admin' || profile?.role === 'librarian' || (profile?.role === 'super_admin' && isImpersonating)
  const isTeacher = profile?.role === 'teacher'
  const campusId = isAdminLike
    ? (campusContext?.selectedCampus?.id || profile?.campus_id)
    : (isTeacher ? undefined : profile?.campus_id)
  const isVisible =
    isAdminLike ||
    profile?.role === 'student' ||
    isTeacher

  const { isPluginActive } = useSchoolSettings()
  const mpGroupsActive = isPluginActive('marking_period_groups')

  // ── Resolve the student's effective group_id (plugin-gated) ──
  const [studentGroupId, setStudentGroupId] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (!mpGroupsActive || profile?.role !== 'student' || !profile?.student_id || !campusId) {
      setStudentGroupId(null)
      return
    }
    let active = true
    async function resolveStudentGroup() {
      try {
        const [studentRes, groups, gradesRes] = await Promise.all([
          getStudentById(profile!.student_id!, campusId || undefined),
          getMarkingPeriodGroups(campusId || undefined),
          getGradeLevels(campusId || undefined),
        ])
        if (!active) return
        const gradeLevelId = studentRes.data?.grade?.id ?? null
        const defaultGroup = groups.find(g => g.is_default) ?? null
        if (!gradeLevelId) { setStudentGroupId(defaultGroup?.id ?? null); return }
        const gl = (gradesRes.data ?? []).find(g => g.id === gradeLevelId)
        setStudentGroupId(gl?.group_id ?? defaultGroup?.id ?? null)
      } catch { /* ignore */ }
    }
    resolveStudentGroup()
    return () => { active = false }
  }, [mpGroupsActive, profile?.role, profile?.student_id, campusId])

  // ── Quarters (QTR marking periods) ──
  const [quarters, setQuarters] = React.useState<MarkingPeriod[]>([])
  const [loadingQ, setLoadingQ] = React.useState(false)

  // ── Course Periods (teacher only) ──
  const [coursePeriods, setCoursePeriods] = React.useState<CoursePeriod[]>([])
  const [loadingCp, setLoadingCp] = React.useState(false)
  // Ref so the load effect can read the current selection without being a dep
  const selectedCoursePeriodRef = React.useRef(selectedCoursePeriod)
  React.useEffect(() => { selectedCoursePeriodRef.current = selectedCoursePeriod }, [selectedCoursePeriod])

  React.useEffect(() => {
    if (!isVisible) return
    let active = true
    async function load() {
      setLoadingQ(true)
      try {
        const all = await withTimeout(() => getMarkingPeriods(campusId || undefined))

        if (!active) return

        const qtrs = (all || [])
          .filter(mp => mp.mp_type === 'QTR')
          .filter(mp => {
            // Group filter: students see only their group's quarters (when plugin active)
            if (mpGroupsActive && profile?.role === 'student' && studentGroupId) {
              return mp.group_id === studentGroupId
            }
            return true
          })
          .filter(mp => {
            if (!currentAcademicYear || !mp.start_date) return true
            return mp.start_date >= currentAcademicYear.start_date && mp.start_date <= currentAcademicYear.end_date
          })
          .sort((a, b) => a.sort_order - b.sort_order)

        setQuarters(qtrs)
        if (qtrs.length === 0) {
          setSelectedQuarter(null)
          return
        }

        const today = new Date().toISOString().split('T')[0]
        const storedId = getStoredSelectedQuarterId()
        if (storedId) {
          const match = qtrs.find(q => q.id === storedId)
          if (match) { setSelectedQuarter(match); return }
        }

        const activeMp = qtrs.find(
          q => q.start_date && q.end_date && q.start_date <= today && today <= q.end_date
        )
        setSelectedQuarter(activeMp ?? qtrs[0])
      } catch (err: any) {
        if (active) setQuarters([])
      } finally {
        if (active) setLoadingQ(false)
      }
    }
    load()
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campusId, isVisible, selectedAcademicYear, studentGroupId])

  React.useEffect(() => {
    if (!isTeacher || !selectedAcademicYear) {
      setCoursePeriods([])
      return
    }
    let active = true
    async function loadCp() {
      setLoadingCp(true)
      try {
        // Filter by academic year only — courses may span Full Year or
        // different marking period types, so never filter by QTR id here.
        const cps = await withTimeout(() => getMyCoursePeriods({
          academic_year_id: selectedAcademicYear!,
        }))
        if (!active) return
        setCoursePeriods(cps)

        // Auto-select: restore stored if still valid, else pick first
        if (cps.length === 0) { setSelectedCoursePeriod(null); return }
        const current = selectedCoursePeriodRef.current
        if (current && cps.some(cp => cp.id === current.id)) return
        // Named distinctly from the outer `active` (mount-guard) flag — reusing that
        // name here shadowed it within this block, putting the earlier `if (!active)
        // return` in its temporal dead zone and throwing a ReferenceError on every call.
        const activeCp = cps.find(cp => cp.is_active) ?? cps[0]
        setSelectedCoursePeriod({
          id: activeCp.id,
          title: activeCp.title ?? null,
          short_name: activeCp.short_name ?? null,
          section_name: activeCp.section?.name ?? null,
          grade_name: activeCp.section?.grade_level?.name ?? null,
          course_title: activeCp.course?.title ?? null,
        })
      } catch {
        if (active) setCoursePeriods([])
      } finally {
        if (active) setLoadingCp(false)
      }
    }
    loadCp()
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTeacher, selectedAcademicYear])

  // Reset course period when year/quarter changes
  React.useEffect(() => {
    if (isTeacher) setSelectedCoursePeriod(null)
  }, [selectedAcademicYear, selectedQuarter?.id])

  if (!isVisible) return null

  return (
    <div className="px-3 mb-4 space-y-2">
      {/* Academic Year */}
      <div className="flex items-center gap-2 px-3 py-2 bg-white/10 rounded-lg border border-white/20">
        <GraduationCap className="h-4 w-4 text-white/80 shrink-0" />
        <Select
          dir={isAr ? 'rtl' : 'ltr'}
          value={selectedAcademicYear || ''}
          onValueChange={setSelectedAcademicYear}
          disabled={loading || academicYears.length === 0}
        >
          <SelectTrigger className="h-8 border-0 bg-transparent text-white font-medium text-sm focus:ring-0 hover:bg-white/5 disabled:opacity-50 text-start flex-1">
            <SelectValue placeholder={loading ? ts('loading') : ts('selectYear')}>
              {loading ? ts('loading') : (currentAcademicYear?.name || ts('selectYear'))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {academicYears.length === 0 ? (
              <div className="px-2 py-6 text-center text-sm text-gray-500">
                <p className="mb-2">{ts('noYearsFound')}</p>
                <p className="text-xs">{ts('noYearsHint')}</p>
              </div>
            ) : (
              academicYears.map((year) => (
                <SelectItem key={year.id} value={year.id}>
                  <div className="flex items-center gap-2">
                    <span>{year.name}</span>
                    {year.is_current && (
                      <span className="text-xs text-green-600 font-medium">{ts('current')}</span>
                    )}
                  </div>
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      </div>

      {/* Quarter */}
      <div className="flex items-center gap-2 px-3 py-2 bg-white/10 rounded-lg border border-white/20">
        <Calendar className="h-4 w-4 text-white/80 shrink-0" />
        <Select
          dir={isAr ? 'rtl' : 'ltr'}
          value={selectedQuarter?.id ?? ''}
          onValueChange={(id) => setSelectedQuarter(quarters.find(q => q.id === id) ?? null)}
          disabled={loadingQ}
        >
          <SelectTrigger className="h-8 border-0 bg-transparent text-white font-medium text-sm focus:ring-0 hover:bg-white/5 disabled:opacity-50 text-start flex-1">
            <SelectValue placeholder={loadingQ ? ts('loading') : ts('noQuarters')}>
              {loadingQ ? ts('loading') : (selectedQuarter?.title ?? (quarters.length === 0 ? ts('noQuarters') : ts('selectQuarter')))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {quarters.length === 0 ? (
              <div className="px-2 py-4 text-center text-sm text-gray-500">
                <p>{ts('noQuartersDefined')}</p>
                <p className="text-xs mt-1">{ts('noQuartersHint')}</p>
              </div>
            ) : (
              quarters.map((q) => (
                <SelectItem key={q.id} value={q.id}>
                  <div className="flex items-center gap-2">
                    <span>{q.title}</span>
                    {q.start_date && q.end_date &&
                      new Date().toISOString().split('T')[0] >= q.start_date &&
                      new Date().toISOString().split('T')[0] <= q.end_date && (
                        <span className="text-xs text-green-500 font-medium">{ts('active')}</span>
                      )}
                  </div>
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      </div>

      {/* Course Period — teacher only */}
      {isTeacher && (
        <div className="flex items-center gap-2 px-3 py-2 bg-white/10 rounded-lg border border-white/20">
          <BookOpen className="h-4 w-4 text-white/80 shrink-0" />
          <Select
            dir={isAr ? 'rtl' : 'ltr'}
            value={selectedCoursePeriod?.id ?? ''}
            onValueChange={(id) => {
              const cp = coursePeriods.find(c => c.id === id)
              if (!cp) return
              setSelectedCoursePeriod({
                id: cp.id,
                title: cp.title ?? null,
                short_name: cp.short_name ?? null,
                section_name: cp.section?.name ?? null,
                grade_name: cp.section?.grade_level?.name ?? null,
                course_title: cp.course?.title ?? null,
              })
            }}
            disabled={loadingCp || !selectedAcademicYear}
          >
            <SelectTrigger className="h-8 border-0 bg-transparent text-white font-medium text-sm focus:ring-0 hover:bg-white/5 disabled:opacity-50 text-start flex-1">
              <SelectValue placeholder={loadingCp ? ts('loading') : ts('selectCourse')}>
                {loadingCp
                  ? ts('loading')
                  : (selectedCoursePeriod?.short_name || selectedCoursePeriod?.title || (coursePeriods.length === 0 ? ts('noCourses') : ts('selectCourse')))}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {coursePeriods.length === 0 ? (
                <div className="px-2 py-4 text-center text-sm text-gray-500">
                  <p>{ts('noCoursePeriods')}</p>
                </div>
              ) : (
                coursePeriods.map((cp) => (
                  <SelectItem key={cp.id} value={cp.id}>
                    <div className="flex flex-col">
                      <span className="font-medium">{cp.short_name || cp.title}</span>
                      {cp.course?.title && cp.course.title !== (cp.short_name || cp.title) && (
                        <span className="text-xs text-muted-foreground">{cp.course.title}</span>
                      )}
                    </div>
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  )
}

// Parent: Child + Academic Year + Quarter selectors (parent role only)
function ParentSelectors() {
  const ts = useTranslations('sidebarSel')
  const { profile } = useAuth()
  const locale = useLocale()
  const isAr = locale === 'ar'
  const parentCtx = useParentDashboardSafe()
  const {
    academicYears,
    selectedAcademicYear,
    setSelectedAcademicYear,
    selectedQuarter,
    setSelectedQuarter,
    currentAcademicYear,
    loading: academicLoading,
  } = useAcademic()

  const isParent = profile?.role === 'parent'

  const students = parentCtx?.students ?? []
  const selectedStudent = parentCtx?.selectedStudent ?? null
  const selectedStudentData = parentCtx?.selectedStudentData ?? null
  const setSelectedStudent = parentCtx?.setSelectedStudent ?? (() => {})
  const isLoadingStudents = parentCtx?.isLoading ?? false

  // Use the selected child's campus_id — that's where marking periods live.
  // Parents don't have a campus_id in their profile so we derive it from the child.
  const childCampusId = selectedStudentData?.campus_id ?? undefined

  const { isPluginActive: isPluginActiveParent } = useSchoolSettings()
  const mpGroupsActiveParent = isPluginActiveParent('marking_period_groups')

  // ── Resolve the selected child's effective group_id (plugin-gated) ──
  const [childGroupId, setChildGroupId] = React.useState<string | null>(null)
  React.useEffect(() => {
    const childGradeLevelId = selectedStudentData?.grade_level_id
    if (!mpGroupsActiveParent || !childGradeLevelId || !childCampusId) {
      setChildGroupId(null)
      return
    }
    let active = true
    async function resolveChildGroup() {
      try {
        const [groups, gradesRes] = await Promise.all([
          getMarkingPeriodGroups(childCampusId || undefined),
          getGradeLevels(childCampusId || undefined),
        ])
        if (!active) return
        const defaultGroup = groups.find(g => g.is_default) ?? null
        const gl = (gradesRes.data ?? []).find(g => g.id === childGradeLevelId)
        setChildGroupId(gl?.group_id ?? defaultGroup?.id ?? null)
      } catch { /* ignore */ }
    }
    resolveChildGroup()
    return () => { active = false }
  }, [mpGroupsActiveParent, selectedStudentData?.grade_level_id, childCampusId])

  const [quarters, setQuarters] = React.useState<MarkingPeriod[]>([])
  const [loadingQ, setLoadingQ] = React.useState(false)

  React.useEffect(() => {
    if (!isParent) return
    // Note: We allow load even if childCampusId is null to support school-wide quarters for the child
    let active = true
    async function load() {
      setLoadingQ(true)
      try {
        const all = await withTimeout(() => getMarkingPeriods(childCampusId || undefined))

        if (!active) return

        const qtrs = (all || [])
          .filter(mp => mp.mp_type === 'QTR')
          .filter(mp => {
            // Group filter: parents see only their child's group's quarters
            if (mpGroupsActiveParent && childGroupId) {
              return mp.group_id === childGroupId
            }
            return true
          })
          .filter(mp => {
            if (!currentAcademicYear || !mp.start_date) return true
            return mp.start_date >= currentAcademicYear.start_date && mp.start_date <= currentAcademicYear.end_date
          })
          .sort((a, b) => a.sort_order - b.sort_order)

        setQuarters(qtrs)
        if (qtrs.length === 0) {
          setSelectedQuarter(null)
          return
        }

        const today = new Date().toISOString().split('T')[0]
        const storedId = getStoredSelectedQuarterId()
        if (storedId) {
          const match = qtrs.find(q => q.id === storedId)
          if (match) { setSelectedQuarter(match); return }
        }

        const activeMp = qtrs.find(
          q => q.start_date && q.end_date && q.start_date <= today && today <= q.end_date
        )
        setSelectedQuarter(activeMp ?? qtrs[0])
      } catch {
        if (active) setQuarters([])
      } finally {
        if (active) setLoadingQ(false)
      }
    }
    load()
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childCampusId, isParent, selectedAcademicYear, childGroupId])

  if (!isParent) return null

  return (
    <div className="px-3 mb-4 space-y-2">
      {/* Child selector */}
      <div className="flex items-center gap-2 px-3 py-2 bg-white/10 rounded-lg border border-white/20">
        <User className="h-4 w-4 text-white/80 shrink-0" />
        <Select
          dir={isAr ? 'rtl' : 'ltr'}
          value={selectedStudent || ''}
          onValueChange={(id) => setSelectedStudent(id)}
          disabled={isLoadingStudents || students.length === 0}
        >
          <SelectTrigger className="h-8 border-0 bg-transparent text-white font-medium text-sm focus:ring-0 hover:bg-white/5 disabled:opacity-50 text-start flex-1">
            <SelectValue placeholder={isLoadingStudents ? ts('loading') : ts('selectChild')}>
              {isLoadingStudents
                ? ts('loading')
                : selectedStudentData
                  ? `${selectedStudentData.first_name} ${selectedStudentData.last_name}`
                  : students.length === 0
                    ? ts('noChildren')
                    : ts('selectChild')}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {students.length === 0 ? (
              <div className="px-2 py-4 text-center text-sm text-gray-500">
                <p>{ts('noStudentsLinked')}</p>
              </div>
            ) : (
              students.map((student) => (
                <SelectItem key={student.id} value={student.id}>
                  <div className="flex flex-col">
                    <span className="font-medium">{student.first_name} {student.last_name}</span>
                    <span className="text-xs text-muted-foreground">
                      {student.grade_level}{student.section ? ` • ${student.section}` : ''}
                    </span>
                  </div>
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      </div>

      {/* Academic Year */}
      <div className="flex items-center gap-2 px-3 py-2 bg-white/10 rounded-lg border border-white/20">
        <GraduationCap className="h-4 w-4 text-white/80 shrink-0" />
        <Select
          dir={isAr ? 'rtl' : 'ltr'}
          value={selectedAcademicYear || ''}
          onValueChange={setSelectedAcademicYear}
          disabled={academicLoading}
        >
          <SelectTrigger className="h-8 border-0 bg-transparent text-white font-medium text-sm focus:ring-0 hover:bg-white/5 disabled:opacity-50 text-start flex-1">
            <SelectValue placeholder={academicLoading ? ts('loading') : ts('noYear')}>
              {academicLoading ? ts('loading') : (currentAcademicYear?.name || ts('selectYear'))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {academicYears.map((year) => (
              <SelectItem key={year.id} value={year.id}>
                <div className="flex items-center gap-2">
                  <span>{year.name}</span>
                  {year.is_current && (
                    <span className="text-xs text-green-600 font-medium">{ts('current')}</span>
                  )}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Quarter */}
      <div className="flex items-center gap-2 px-3 py-2 bg-white/10 rounded-lg border border-white/20">
        <Calendar className="h-4 w-4 text-white/80 shrink-0" />
        <Select
          dir={isAr ? 'rtl' : 'ltr'}
          value={selectedQuarter?.id ?? ''}
          onValueChange={(id) => setSelectedQuarter(quarters.find(q => q.id === id) ?? null)}
          disabled={loadingQ}
        >
          <SelectTrigger className="h-8 border-0 bg-transparent text-white font-medium text-sm focus:ring-0 hover:bg-white/5 disabled:opacity-50 text-start flex-1">
            <SelectValue placeholder={loadingQ ? ts('loading') : ts('noQuarters')}>
              {loadingQ ? ts('loading') : (selectedQuarter?.title ?? (quarters.length === 0 ? ts('noQuarters') : ts('selectQuarter')))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {quarters.length === 0 ? (
              <div className="px-2 py-4 text-center text-sm text-gray-500">
                <p>{ts('noQuartersDefined')}</p>
              </div>
            ) : (
              quarters.map((q) => (
                <SelectItem key={q.id} value={q.id}>
                  <div className="flex items-center gap-2">
                    <span>{q.title}</span>
                    {q.start_date && q.end_date &&
                      new Date().toISOString().split('T')[0] >= q.start_date &&
                      new Date().toISOString().split('T')[0] <= q.end_date && (
                        <span className="text-xs text-green-500 font-medium">{ts('active')}</span>
                      )}
                  </div>
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}

// Campus Switcher Component (replaces school switcher)
function CampusSelector() {
  const ts = useTranslations('sidebarSel')
  const { profile } = useAuth()
  const campusContext = useCampus()
  const locale = useLocale()
  const isAr = locale === 'ar'

  // Show for admin and super_admin when impersonating a school
  const isImpersonating = typeof window !== 'undefined' && !!sessionStorage.getItem('impersonatedSchoolId')
  const isAdminLike = profile?.role === 'admin' || (profile?.role === 'super_admin' && isImpersonating)
  if (!isAdminLike || !campusContext) return null

  const { campuses, selectedCampus, setSelectedCampus, loading } = campusContext

  // Loading state
  if (loading) {
    return (
      <div className="px-3 mb-2">
        <div className="flex items-center gap-2 px-3 py-2 bg-white/10 rounded-lg border border-white/20">
          <Building2 className="h-4 w-4 text-white/80 shrink-0 animate-pulse" />
          <span className="text-white/60 text-sm">{ts('loading')}</span>
        </div>
      </div>
    )
  }

  // No campuses
  if (campuses.length === 0) {
    return (
      <div className="px-3 mb-2">
        <div className="flex items-center gap-2 px-3 py-2 bg-orange-500/20 rounded-lg border border-orange-500/30">
          <Building2 className="h-4 w-4 text-orange-300 shrink-0" />
          <span className="text-orange-200 text-sm">{ts('noCampuses')}</span>
        </div>
      </div>
    )
  }

  const handleCampusChange = (campusId: string) => {
    const campus = campuses.find((c) => c.id === campusId)
    if (campus && campus.id !== selectedCampus?.id) {
      setSelectedCampus(campus)
      toast.success(`Switched to ${campus.name}`)
    }
  }

  return (
    <div className="px-3 mb-2">
      <div className="flex items-center gap-2 px-3 py-2 bg-white/10 rounded-lg border border-white/20">
        <Building2 className="h-4 w-4 text-white/80 shrink-0" />
        <Select
          dir={isAr ? 'rtl' : 'ltr'}
          value={selectedCampus?.id || ''}
          onValueChange={handleCampusChange}
        >
          <SelectTrigger className="h-8 border-0 bg-transparent text-white font-medium text-sm focus:ring-0 hover:bg-white/5 text-start flex-1 truncate">
            <SelectValue placeholder="Select Campus">
              {selectedCampus?.name || ts('selectCampus')}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {campuses.map((campus: any) => (
              <SelectItem key={campus.id} value={campus.id}>
                {campus.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}

// Viewed Profile Indicator Component
function ViewedProfileIndicator() {
  const router = useRouter()
  const locale = useLocale()
  const isAr = locale === 'ar'

  const context = React.useContext(ProfileViewContext);
  const viewedProfile = context?.viewedProfile ?? null;
  const clearViewedProfile = context?.clearViewedProfile ?? (() => {});

  if (!viewedProfile) return null

  const handleClose = () => {
    clearViewedProfile();
    router.push(viewedProfile.backUrl)
  }

  const getIcon = () => {
    switch (viewedProfile.type) {
      case 'student': return <GraduationCap className="h-4 w-4 text-[#EEA831] shrink-0" />
      case 'teacher': return <User className="h-4 w-4 text-[#EEA831] shrink-0" />
      case 'staff': return <User className="h-4 w-4 text-[#EEA831] shrink-0" />
      case 'parent': return <User className="h-4 w-4 text-[#EEA831] shrink-0" />
      default: return <User className="h-4 w-4 text-[#EEA831] shrink-0" />
    }
  }

  const getLabel = () => {
    switch (viewedProfile.type) {
      case 'student': return 'Viewing Student'
      case 'teacher': return 'Viewing Teacher'
      case 'staff': return 'Viewing Staff'
      case 'parent': return 'Viewing Parent'
      default: return 'Viewing Profile'
    }
  }

  return (
    <div className="px-3 mb-2">
      <div className="flex items-center gap-2 px-3 py-2.5 bg-linear-to-r from-[#EEA831]/30 to-[#F59E0B]/20 rounded-lg border-2 border-[#EEA831] shadow-lg shadow-[#EEA831]/20">
        {getIcon()}
        <div className="flex-1 min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-[#EEA831] font-semibold text-start">{getLabel()}</p>
          <p className="text-white text-sm font-bold truncate text-start">{viewedProfile.name}</p>
        </div>
        <button
          onClick={handleClose}
          className="p-1.5 bg-red-500 hover:bg-red-600 rounded-full transition-colors shadow-md shrink-0"
          title="Close profile view"
        >
          <X className="h-4 w-4 text-white" />
        </button>
      </div>
    </div>
  )
}

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [isCollapsed, setIsCollapsed] = React.useState(false)
  const [isMobileOpen, setIsMobileOpen] = React.useState(false)

  return (
    <SidebarContext.Provider
      value={{
        isCollapsed,
        setIsCollapsed,
        isMobileOpen,
        setIsMobileOpen,
      }}
    >
      {children}
    </SidebarContext.Provider>
  )
}

// --- Updated Sidebar Item Component ---
function SidebarItem({
  item,
  isActive,
  isCollapsed,
  expandedItemKey,
  setExpandedItemKey,
}: {
  item: SidebarMenuItem
  isActive: boolean
  isCollapsed: boolean
  expandedItemKey: string | null
  setExpandedItemKey: (key: string | null) => void
}) {
  const pathname = usePathname()
  const t = useTranslations('sidebar')
  const messages = useMessages()
  const sidebarMessages = (messages?.sidebar ?? {}) as Record<string, string>
  const label = (key: string): string => key in sidebarMessages ? t(key as any) : key

  const Icon = item.icon
  const hasSubItems = item.subItems && item.subItems.length > 0

  // Check if this item is currently expanded
  const isExpanded = expandedItemKey === item.href

  // Check if any subitem is active
  const hasActiveSubItem = item.subItems?.some(subItem =>
    !subItem.isLabel && (pathname === subItem.href || pathname.startsWith(subItem.href + '/'))
  )

  const handleToggle = () => {
    // If clicking the same item, close it; otherwise open the new one
    setExpandedItemKey(isExpanded ? null : item.href)
  }

  if (hasSubItems && !isCollapsed) {
    return (
      <div>
        <button
          onClick={handleToggle}
          className={cn(
            'sidebar-link group relative flex items-center gap-3 px-4 py-3 transition-all duration-200 w-full text-start',
            isActive || hasActiveSubItem ? 'active' : 'text-white/90 hover:bg-white/10 hover:text-white rounded-s-full'
          )}
        >
          <Icon
            className={cn(
              'h-5 w-5 shrink-0 transition-colors z-20 relative',
              isActive || hasActiveSubItem ? 'text-[#003dd6]' : 'text-white/80 group-hover:text-white'
            )}
          />
          <span className="text-sm truncate z-20 relative font-medium flex-1">
            {label(item.title)}
          </span>
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 transition-transform z-20 relative',
              isActive || hasActiveSubItem ? 'text-[#003dd6]' : 'text-white/80',
              isExpanded ? 'rotate-180' : ''
            )}
          />
          {(isActive || hasActiveSubItem) && (
            <div className="ms-auto w-2 h-2 bg-[#EEA831] rounded-full z-20 relative" />
          )}
        </button>

        {/* Submenu Items */}
        {isExpanded && item.subItems && (
          <div className="ms-8 mt-1 space-y-1">
            {item.subItems.map((subItem) => {
              const subItemActive = pathname === subItem.href || pathname.startsWith(subItem.href + '/')
              const SubIcon = subItem.icon

              // Render label (non-clickable separator)
              if (subItem.isLabel) {
                return (
                  <div
                    key={subItem.title}
                    className="mt-4 mb-2 px-4"
                  >
                    <div className="flex items-center gap-2 pb-1 border-b border-[#EEA831]/50">
                      <SubIcon className="h-3.5 w-3.5 shrink-0 text-[#EEA831]" />
                      <span className="text-xs font-semibold text-[#EEA831] uppercase tracking-wider">
                        {label(subItem.title)}
                      </span>
                    </div>
                  </div>
                )
              }

              return (
                <Link
                  key={subItem.href}
                  href={subItem.href}
                  className={cn(
                    'flex items-center gap-3 px-4 py-2 text-sm transition-all duration-200 rounded-s-full',
                    subItemActive
                      ? 'bg-white/20 text-white font-medium'
                      : 'text-white/70 hover:bg-white/10 hover:text-white'
                  )}
                >
                  <SubIcon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label(subItem.title)}</span>
                  {subItemActive && (
                    <div className="ms-auto w-1.5 h-1.5 bg-[#EEA831] rounded-full" />
                  )}
                </Link>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <Link
      href={item.href}
      className={cn(
        'sidebar-link group relative flex items-center gap-3 px-4 py-3 transition-all duration-200',
        isActive ? 'active' : 'text-white/90 hover:bg-white/10 hover:text-white rounded-s-full',
        isCollapsed ? 'justify-center px-2' : ''
      )}
    >
      <Icon
        className={cn(
          'h-5 w-5 shrink-0 transition-colors z-20 relative',
          isActive ? 'text-[#003dd6]' : 'text-white/80 group-hover:text-white'
        )}
      />

      {!isCollapsed && (
        <span className="text-sm truncate z-20 relative font-medium">
          {label(item.title)}
        </span>
      )}

      {/* Orange Dot Indicator */}
      {isActive && !isCollapsed && (
        <div className="ms-auto w-2 h-2 bg-[#EEA831] rounded-full z-20 relative" />
      )}
    </Link>
  )
}

// --- Updated Desktop Sidebar ---
function DesktopSidebar({ menuItems, className }: AppSidebarProps) {
  const pathname = usePathname()
  const { isCollapsed, setIsCollapsed } = useSidebarContext()
  const { config: theme } = useSidebarTheme()
  const [expandedItemKey, setExpandedItemKey] = React.useState<string | null>(() => {
    // Auto-expand the item that contains the current path
    const activeItem = menuItems.find(item =>
      item.subItems?.some(subItem =>
        !subItem.isLabel && pathname.startsWith(subItem.href)
      )
    )
    return activeItem?.href || null
  })

  return (
    <aside
      className={cn(
        // CHANGED: h-screen -> min-h-screen
        'hidden lg:flex flex-col min-h-screen sticky top-0 transition-all duration-300 ease-in-out pb-10',
        !theme?.bg_color ? 'sidebar-gradient' : '',
        'relative z-40',
        isCollapsed ? 'w-20' : 'w-72',
        className
      )}
      style={theme?.bg_color ? { background: theme.bg_color } : undefined}
      data-sidebar-textcolor=""
    >
      <SidebarTextColorStyle color={theme?.text_color} />
      {/* Custom background image overlay — only shown when the user uploads one */}
      {theme?.bg_image_url && (
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{
            backgroundImage: `url(${theme.bg_image_url})`,
            opacity: theme.bg_image_opacity ?? 0.15,
          }}
        />
      )}

{/* Collapse Toggle Button */}
<Button
  variant="ghost"
  size="icon"
  onClick={() => setIsCollapsed(!isCollapsed)}
  className={cn(
    "absolute z-50 flex items-center justify-center h-6 w-6 rounded-full",
    "bg-white dark:bg-[#1e2a3a] shadow-md",
    "text-[#003dd6] dark:text-white",
    "border border-gray-200 dark:border-white/30",
    "hover:bg-gray-100 dark:hover:bg-white/20",
    "transition-all duration-300",
    isCollapsed
      ? "top-15 inset-x-0 mx-auto"
      : "top-6 end-1.5"
  )}
>
  {isCollapsed ? (
    <ChevronRight className="h-3 w-3" />
  ) : (
    <ChevronLeft className="h-3 w-3" />
  )}
</Button>
      {/* Content Container */}
      <div className="relative z-10 flex flex-col h-full overflow-hidden">

        {/* Sidebar Header: campus logo + admin + date/time */}
        <SidebarHeader isCollapsed={isCollapsed} />

        {/* Campus Switcher */}
        {!isCollapsed && <CampusSelector />}

        {/* Academic Year & Quarter Selectors (admin/teacher/librarian) */}
        {!isCollapsed && <AcademicSelectors />}

        {/* Child + Academic Year + Quarter (parent role) */}
        {!isCollapsed && <ParentSelectors />}

        {/* Currently Viewed Profile Indicator */}
        {!isCollapsed && <ViewedProfileIndicator />}

        {/* Navigation Menu - pe-0 allows active item to touch the inner edge */}
        <nav className="flex-1 overflow-y-auto overflow-x-visible py-2 ps-3 pe-0 space-y-2 scrollbar-thin scrollbar-thumb-white/30 scrollbar-track-transparent">
          {menuItems.map((item) => (
            <SidebarItem
              key={item.href}
              item={item}
              isActive={pathname === item.href || pathname.startsWith(item.href + '/')}
              isCollapsed={isCollapsed}
              expandedItemKey={expandedItemKey}
              setExpandedItemKey={setExpandedItemKey}
            />
          ))}
        </nav>

        {/* Footer */}
        <div className={cn(
          'p-4 border-t border-white/10 text-center mx-4',
          isCollapsed ? 'px-2 mx-2' : ''
        )}>
          {!isCollapsed && (
            <p className="text-white/40 text-[10px]">
              © 2026 istudent.ly
            </p>
          )}
        </div>
      </div>
    </aside>
  )
}

// --- Mobile Sidebar (Simplified to match) ---
function MobileSidebar({ menuItems }: AppSidebarProps) {
  const pathname = usePathname()
  const locale = useLocale()
  const { isMobileOpen, setIsMobileOpen } = useSidebarContext()
  const { config: theme } = useSidebarTheme()
  const [expandedItemKey, setExpandedItemKey] = React.useState<string | null>(() => {
    // Auto-expand the item that contains the current path
    const activeItem = menuItems.find(item =>
      item.subItems?.some(subItem =>
        !subItem.isLabel && pathname.startsWith(subItem.href)
      )
    )
    return activeItem?.href || null
  })

  return (
    <Sheet open={isMobileOpen} onOpenChange={setIsMobileOpen}>
      <SheetContent
        // The hamburger trigger sits on the logical "start" side (Topbar.tsx uses
        // -ms-2, which visually flips to the right under dir="rtl"), but the drawer
        // itself used to always slide in from the physical left regardless of
        // locale — so in Arabic it opened on the opposite side from the trigger.
        side={locale === 'ar' ? 'right' : 'left'}
        className={cn(
          'w-72 p-0',
          locale === 'ar' ? 'border-l-0' : 'border-r-0',
          !theme?.bg_color ? 'sidebar-gradient' : ''
        )}
        style={theme?.bg_color ? { background: theme.bg_color } : undefined}
        data-sidebar-textcolor=""
      >
        <SidebarTextColorStyle color={theme?.text_color} />
        <SheetTitle className="sr-only">Navigation Menu</SheetTitle>

        {/* Custom background image overlay — only shown when the user uploads one */}
        {theme?.bg_image_url && (
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
            style={{
              backgroundImage: `url(${theme.bg_image_url})`,
              opacity: theme.bg_image_opacity ?? 0.15,
            }}
          />
        )}

        <div className="relative z-10 flex flex-col h-full overflow-y-auto scrollbar-thin scrollbar-thumb-white/30 scrollbar-track-transparent">
          <div className="flex items-center justify-end px-4 pt-3 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsMobileOpen(false)}
              className="text-white/70 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <SidebarHeader isCollapsed={false} />

          {/* Campus Switcher */}
          <CampusSelector />

          {/* Academic Year & Quarter Selectors (admin/teacher/librarian) */}
          <AcademicSelectors />

          {/* Child + Academic Year + Quarter (parent role) */}
          <ParentSelectors />

          <nav className="ps-3 pe-0 space-y-2 pb-6">
            {menuItems.map((item) => (
              <SidebarItem
                key={item.href}
                item={item}
                isActive={pathname === item.href || pathname.startsWith(item.href + '/')}
                isCollapsed={false}
                expandedItemKey={expandedItemKey}
                setExpandedItemKey={setExpandedItemKey}
              />
            ))}
          </nav>
        </div>
      </SheetContent>
    </Sheet>
  )
}

export function AppSidebar({ menuItems, className }: AppSidebarProps) {
  return (
    <>
      <DesktopSidebar menuItems={menuItems} className={className} />
      <MobileSidebar menuItems={menuItems} />
    </>
  )
}

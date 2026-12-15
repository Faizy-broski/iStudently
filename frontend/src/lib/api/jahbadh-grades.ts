// Jahbadh grades plugin (backend: /jahbadh-grades). Types come from the shared api-client module
// (type-only: the web does not import packages at runtime).
import type {
  JgAuditEntry, JgCellInput, JgGrade, JgGradeMapEntry, JgGrid, JgLock, JgResults, JgRuleUpdate,
  JgSecondRound, JgSectionListItem, JgSectionOverview, JgSettings, JgSubjectLinks,
  JgActivities, JgActivityInput, JgDashboard, JgEarlyWarning, JgLearningGroups, JgStudentProfile, JgSubjectAnalysisResponse,
  JgTestSummary, JgTest, JgTestInput, JgRubricSummary, JgRubric, JgRubricInput, JgReportCardSettings, JgReportCardPreview, JgReportCardOptions, JgPublication, JgMyReportCard, JgScope,
  JgStageParam, JgSubItemCellInput, JgMonthlyLog, JgMonthlyQuery, JgMonthlyKindFilter, JgMonthlyCellInput, JgUpgradePreview, JgUpgradeResult,
} from "@studently/api-client/modules/jahbadh-grades";
import { API_URL } from "@/config/api";
import type { ApiResponse } from "./index";
import { simpleFetch } from "./abortable-fetch";
import { handleSessionExpiry } from "@/context/AuthContext";
import { localizeJgError } from "@/lib/jahbadh-errors";
import { getAuthToken } from "./schools";

export type * from "@studently/api-client/modules/jahbadh-grades";

/** Error returned by the API, with its stable code (not_setup, not_mapped, invalid_marks…) and details. */
export interface JgApiError { error: string; code?: string; details?: unknown }

const BASE = "/jahbadh-grades";
const q = (params: Record<string, string | number | null | undefined>) => {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
};
const sec = (id: string) => `${BASE}/sections/${encodeURIComponent(id)}`;
const subj = (sectionId: string, subjectId: string) => `${sec(sectionId)}/subjects/${encodeURIComponent(subjectId)}`;
const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

/** Transport failures in the page's language (the request never reached a clear answer). */
const TRANSPORT_ERRORS: Record<"network" | "timeout" | "server" | "session", { ar: string; en: string }> = {
  network: { ar: "تعذّر الاتصال بالخادم. تحقّق من الاتصال ثم أعد المحاولة.", en: "Could not reach the server. Check the connection and try again." },
  timeout: { ar: "استغرق الطلب وقتاً طويلاً. لم يُحفظ شيء بعد، أعد المحاولة.", en: "The request took too long. Nothing is saved yet, try again." },
  server: { ar: "الخادم مشغول حالياً. أعد المحاولة بعد قليل.", en: "The server is busy right now. Try again in a moment." },
  session: { ar: "انتهت الجلسة. سجّل الدخول من جديد.", en: "Your session ended. Please sign in again." },
};
const pageLang = () => (typeof document !== "undefined" ? document.documentElement.lang : "en");
function transportError(kind: keyof typeof TRANSPORT_ERRORS) {
  const ar = pageLang() === "ar";
  return { success: false as const, error: TRANSPORT_ERRORS[kind][ar ? "ar" : "en"], code: kind };
}

/** Gateway / overload answers worth one more try. */
const RETRY_STATUS = new Set([502, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Like apiRequest, but keeps the error code and details the grades API returns. Reliability (test
 * report issues 3, 4): a 401 refreshes the session and retries once; GET and PUT (idempotent upserts)
 * are retried once on a network error, timeout or 502/503/504. POST is never repeated automatically
 * (it can send notices or regenerate numbers). Failures carry a code: network, timeout, server, session.
 */
export async function jgRequest<T>(
  endpoint: string,
  options: RequestInit & { timeout?: number } = {},
  attempt = 0,
): Promise<ApiResponse<T> & { code?: string; details?: unknown }> {
  const token = await getAuthToken();
  if (!token) return transportError("session");
  const method = (options.method ?? "GET").toUpperCase();
  const retryable = attempt === 0 && (method === "GET" || method === "PUT");
  const { timeout = method === "GET" ? 30000 : 45000, ...fetchOptions } = options;
  let res: Response;
  try {
    res = await simpleFetch(`${API_URL}${endpoint}`, {
      ...fetchOptions,
      timeout,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(fetchOptions.headers as Record<string, string> | undefined) },
    });
  } catch (e) {
    const timedOut = e instanceof Error && e.message === "TIMEOUT";
    if (retryable) {
      await sleep(800);
      return jgRequest<T>(endpoint, options, attempt + 1);
    }
    return transportError(timedOut ? "timeout" : "network");
  }
  if (res.status === 401) {
    if (attempt === 0) {
      // Refreshes the session when it is still valid (signs out only when it is really gone).
      await handleSessionExpiry();
      return jgRequest<T>(endpoint, options, attempt + 1);
    }
    return transportError("session");
  }
  if (RETRY_STATUS.has(res.status) && retryable) {
    await sleep(1000);
    return jgRequest<T>(endpoint, options, attempt + 1);
  }
  if (RETRY_STATUS.has(res.status)) return transportError(res.status === 504 ? "timeout" : "server");
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    return { success: false, error: localizeJgError(body.error || `HTTP ${res.status}`, pageLang()), code: body.code, details: body.details };
  }
  return { success: true, data: body.data as T };
}

export const jgApi = {
  rules: (campusId?: string | null) => jgRequest<{ source: "school" | "template"; grades: JgGrade[] }>(`${BASE}/rules${q({ campus_id: campusId })}`),
  rule: (gradeCode: number, campusId?: string | null) => jgRequest<JgGrade>(`${BASE}/rules/${gradeCode}${q({ campus_id: campusId })}`),
  updateRule: (gradeCode: number, body: JgRuleUpdate, campusId?: string | null) => jgRequest<JgGrade>(`${BASE}/rules/${gradeCode}${q({ campus_id: campusId })}`, json("PUT", body)),
  setup: (campusId?: string | null) => jgRequest<{ created: boolean; grades: number }>(`${BASE}/setup${q({ campus_id: campusId })}`, json("POST", {})),

  settings: (campusId?: string | null) => jgRequest<JgSettings>(`${BASE}/settings${q({ campus_id: campusId })}`),
  saveSettings: (body: Partial<JgSettings>, campusId?: string | null) => jgRequest<JgSettings>(`${BASE}/settings`, json("PUT", { ...body, campus_id: campusId ?? null })),
  gradeMap: (campusId?: string | null) => jgRequest<JgGradeMapEntry[]>(`${BASE}/grade-map${q({ campus_id: campusId })}`),
  saveGradeMap: (entries: { grade_level_id: string; grade_code: number | null; is_preschool?: boolean }[], campusId?: string | null) =>
    jgRequest<JgGradeMapEntry[]>(`${BASE}/grade-map`, json("PUT", { entries, campus_id: campusId ?? undefined })),
  subjectLinks: (gradeLevelId: string, campusId?: string | null) => jgRequest<JgSubjectLinks>(`${BASE}/subject-links${q({ grade_level_id: gradeLevelId, campus_id: campusId })}`),
  saveSubjectLinks: (gradeLevelId: string, entries: { jg_subject_id: string; subject_id: string | null }[], campusId?: string | null) =>
    jgRequest<JgSubjectLinks>(`${BASE}/subject-links`, json("PUT", { grade_level_id: gradeLevelId, entries, campus_id: campusId ?? undefined })),

  sections: (campusId?: string | null) => jgRequest<JgSectionListItem[]>(`${BASE}/sections${q({ campus_id: campusId })}`),
  sectionSubjects: (sectionId: string, campusId?: string | null) => jgRequest<JgSectionOverview>(`${sec(sectionId)}/subjects${q({ campus_id: campusId })}`),
  upgradePreview: (target?: string, academicYearId?: string | null) =>
    jgRequest<JgUpgradePreview>(`${BASE}/setup/upgrade-preview${q({ target, academic_year_id: academicYearId })}`),
  upgrade: (target?: string, academicYearId?: string | null) =>
    jgRequest<JgUpgradeResult>(`${BASE}/setup/upgrade`, json("POST", { target, academic_year_id: academicYearId ?? undefined })),

  grid: (sectionId: string, subjectId: string, campusId?: string | null, stage?: JgStageParam) =>
    jgRequest<JgGrid>(`${subj(sectionId, subjectId)}/grid${q({ stage, campus_id: campusId })}`),
  saveMarks: (sectionId: string, subjectId: string, cells: JgCellInput[], campusId?: string | null, stage?: JgStageParam) =>
    jgRequest<JgGrid>(`${subj(sectionId, subjectId)}/marks${q({ stage, campus_id: campusId })}`, json("PUT", { cells })),
  saveSubItemMarks: (sectionId: string, subjectId: string, cells: JgSubItemCellInput[], campusId?: string | null, stage?: JgStageParam) =>
    jgRequest<JgGrid>(`${subj(sectionId, subjectId)}/subitem-marks${q({ stage, campus_id: campusId })}`, json("PUT", { cells })),
  saveRound2: (sectionId: string, subjectId: string, entries: { student_id: string; value: number | null }[], campusId?: string | null, stage?: JgStageParam) =>
    jgRequest<JgGrid>(`${subj(sectionId, subjectId)}/round2${q({ stage, campus_id: campusId })}`, json("PUT", { entries })),
  monthly: (sectionId: string, subjectId: string, query: JgMonthlyQuery = {}, campusId?: string | null) =>
    jgRequest<JgMonthlyLog>(`${subj(sectionId, subjectId)}/monthly${q({ stage: query.stage, month: query.month, kind: query.kind, campus_id: campusId })}`),
  saveMonthly: (sectionId: string, subjectId: string, body: { stage: number; month_idx: number; kind?: JgMonthlyKindFilter; cells: JgMonthlyCellInput[] }, campusId?: string | null) =>
    jgRequest<JgMonthlyLog>(`${subj(sectionId, subjectId)}/monthly${q({ campus_id: campusId })}`, json("PUT", body)),
  locks: (sectionId: string, campusId?: string | null) => jgRequest<JgLock[]>(`${sec(sectionId)}/locks${q({ campus_id: campusId })}`),
  addLock: (sectionId: string, stage: number, subjectId: string | null, campusId?: string | null) =>
    jgRequest<JgLock[]>(`${sec(sectionId)}/locks${q({ campus_id: campusId })}`, json("POST", { stage, subject_id: subjectId })),
  removeLock: (sectionId: string, lockId: string, campusId?: string | null) =>
    jgRequest<JgLock[]>(`${sec(sectionId)}/locks/${encodeURIComponent(lockId)}${q({ campus_id: campusId })}`, { method: "DELETE" }),
  results: (sectionId: string, campusId?: string | null) => jgRequest<JgResults>(`${sec(sectionId)}/results${q({ campus_id: campusId })}`),
  secondRound: (sectionId: string, campusId?: string | null) => jgRequest<JgSecondRound>(`${sec(sectionId)}/second-round${q({ campus_id: campusId })}`),
  activities: (sectionId: string, stage: number, campusId?: string | null) => jgRequest<JgActivities>(`${sec(sectionId)}/activities${q({ stage, campus_id: campusId })}`),
  saveActivities: (sectionId: string, stage: number, body: { school_days?: number | null; entries: JgActivityInput[] }, campusId?: string | null) =>
    jgRequest<JgActivities>(`${sec(sectionId)}/activities${q({ campus_id: campusId })}`, json("PUT", { ...body, stage })),
  reportCardSettings: (sectionId: string, campusId?: string | null) => jgRequest<JgReportCardSettings>(`${sec(sectionId)}/report-card-settings${q({ campus_id: campusId })}`),
  saveReportCardSettings: (sectionId: string, body: Partial<JgReportCardSettings>, campusId?: string | null) =>
    jgRequest<JgReportCardSettings>(`${sec(sectionId)}/report-card-settings${q({ campus_id: campusId })}`, json("PUT", body)),
  reportCards: (sectionId: string, scope: JgScope, campusId?: string | null) =>
    jgRequest<{ cards: JgReportCardPreview[]; options: JgReportCardOptions }>(`${sec(sectionId)}/report-cards${q({ scope, campus_id: campusId })}`),
  publications: (sectionId: string, campusId?: string | null) => jgRequest<JgPublication[]>(`${sec(sectionId)}/publications${q({ campus_id: campusId })}`),
  /** 409 `audit_errors` (entry errors) or `students_without_marks` (details.students; resend with forceMissing to confirm). */
  publish: (sectionId: string, scope: JgScope, campusId?: string | null, forceMissing = false) =>
    jgRequest<JgPublication[]>(`${sec(sectionId)}/publications${q({ campus_id: campusId })}`, json("POST", forceMissing ? { scope, force_missing: true } : { scope })),
  unpublish: (sectionId: string, id: string, campusId?: string | null) =>
    jgRequest<JgPublication[]>(`${sec(sectionId)}/publications/${encodeURIComponent(id)}${q({ campus_id: campusId })}`, { method: "DELETE" }),
  dashboard: (sectionId: string, campusId?: string | null) => jgRequest<JgDashboard>(`${sec(sectionId)}/dashboard${q({ campus_id: campusId })}`),
  earlyWarning: (sectionId: string, campusId?: string | null) => jgRequest<JgEarlyWarning>(`${sec(sectionId)}/early-warning${q({ campus_id: campusId })}`),
  learningGroups: (sectionId: string, subjectId: string | null, campusId?: string | null) =>
    jgRequest<JgLearningGroups>(`${sec(sectionId)}/groups${q({ subject: subjectId, campus_id: campusId })}`),
  studentProfile: (sectionId: string, studentId: string, campusId?: string | null) =>
    jgRequest<JgStudentProfile>(`${sec(sectionId)}/students/${encodeURIComponent(studentId)}/profile${q({ campus_id: campusId })}`),
  subjectAnalysis: (sectionId: string, query: AnalysisQuery, campusId?: string | null) =>
    jgRequest<JgSubjectAnalysisResponse>(`${sec(sectionId)}/subject-analysis${q({ ...query, campus_id: campusId })}`),
  tests: (sectionId: string, campusId?: string | null) => jgRequest<JgTestSummary[]>(`${sec(sectionId)}/tests${q({ campus_id: campusId })}`),
  test: (sectionId: string, id: string, campusId?: string | null) => jgRequest<JgTest>(`${sec(sectionId)}/tests/${encodeURIComponent(id)}${q({ campus_id: campusId })}`),
  saveTest: (sectionId: string, id: string | null, body: JgTestInput, campusId?: string | null) =>
    id
      ? jgRequest<JgTest>(`${sec(sectionId)}/tests/${encodeURIComponent(id)}${q({ campus_id: campusId })}`, json("PUT", body))
      : jgRequest<JgTest>(`${sec(sectionId)}/tests${q({ campus_id: campusId })}`, json("POST", body)),
  deleteTest: (sectionId: string, id: string, campusId?: string | null) =>
    jgRequest<JgTestSummary[]>(`${sec(sectionId)}/tests/${encodeURIComponent(id)}${q({ campus_id: campusId })}`, { method: "DELETE" }),
  rubrics: (sectionId: string, campusId?: string | null) => jgRequest<JgRubricSummary[]>(`${sec(sectionId)}/rubrics${q({ campus_id: campusId })}`),
  rubric: (sectionId: string, id: string, campusId?: string | null) => jgRequest<JgRubric>(`${sec(sectionId)}/rubrics/${encodeURIComponent(id)}${q({ campus_id: campusId })}`),
  saveRubric: (sectionId: string, id: string | null, body: JgRubricInput, campusId?: string | null) =>
    id
      ? jgRequest<JgRubric>(`${sec(sectionId)}/rubrics/${encodeURIComponent(id)}${q({ campus_id: campusId })}`, json("PUT", body))
      : jgRequest<JgRubric>(`${sec(sectionId)}/rubrics${q({ campus_id: campusId })}`, json("POST", body)),
  deleteRubric: (sectionId: string, id: string, campusId?: string | null) =>
    jgRequest<JgRubricSummary[]>(`${sec(sectionId)}/rubrics/${encodeURIComponent(id)}${q({ campus_id: campusId })}`, { method: "DELETE" }),
  /** A monthly component needs `monthIdx` (400 `month_required`); 409 `no_change` when every mark already matches. */
  applyRubric: (sectionId: string, id: string, subjectId: string, componentId: string, campusId?: string | null, monthIdx?: number | null) =>
    jgRequest<{ applied: number; unchanged: number; component: string; month_idx: number | null }>(`${sec(sectionId)}/rubrics/${encodeURIComponent(id)}/apply${q({ campus_id: campusId })}`, json("POST", { subject_id: subjectId, component_id: componentId, ...(monthIdx == null ? {} : { month_idx: monthIdx }) })),
  myReportCards: () => jgRequest<JgMyReportCard[]>(`${BASE}/my/report-cards`),
  audit: (sectionId: string, campusId?: string | null) => jgRequest<JgAuditEntry[]>(`${sec(sectionId)}/audit${q({ campus_id: campusId })}`),
};

export type AnalysisQuery = { subject?: string; measure?: string; compare?: string; pass?: number }

/** Analytics PDFs: student profile, subject analysis card, test item analysis. */
export function openAnalyticsPdf(
  kind: { type: "profile"; studentId: string } | { type: "analysis"; query: AnalysisQuery } | { type: "test"; testId: string },
  sectionId: string,
  campusId?: string | null,
) {
  const path =
    kind.type === "profile"
      ? `${sec(sectionId)}/students/${encodeURIComponent(kind.studentId)}/profile/pdf${q({ campus_id: campusId })}`
      : kind.type === "analysis"
        ? `${sec(sectionId)}/subject-analysis/pdf${q({ ...kind.query, campus_id: campusId })}`
        : `${sec(sectionId)}/tests/${encodeURIComponent(kind.testId)}/pdf${q({ campus_id: campusId })}`;
  return jgOpenPdfPath(path);
}

/** Opens a server PDF (results, second round, sample card) in a new tab. */
export async function openJgPdf(kind: "results" | "second-round" | "sample", sectionId?: string, campusId?: string | null) {
  const path = kind === "sample" ? `${BASE}/sample-report-card.pdf` : `${sec(sectionId!)}/${kind}.pdf`;
  return jgOpenPdfPath(`${path}${q({ campus_id: campusId })}`);
}

/** Subject sheet of one stage (or «كل الكشف» with 'all'; omitted = the school default). */
export function openGridPdf(sectionId: string, subjectId: string, stage: JgStageParam | undefined, campusId?: string | null) {
  return jgOpenPdfPath(`${subj(sectionId, subjectId)}/grid.pdf${q({ stage, campus_id: campusId })}`);
}

/** «سجل الأنشطة الشهري» sheet of one subject × stage × month (blank = printed empty for pen entry). */
export function openMonthlyPdf(sectionId: string, subjectId: string, query: JgMonthlyQuery & { blank?: boolean }, campusId?: string | null) {
  return jgOpenPdfPath(`${subj(sectionId, subjectId)}/monthly.pdf${q({ stage: query.stage, month: query.month, kind: query.kind, blank: query.blank ? 1 : undefined, campus_id: campusId })}`);
}

/** Report cards of a section as one PDF (scope, optional list-number range or one student). */
export function openReportCardsPdf(sectionId: string, scope: JgScope, range: { from?: number; to?: number; studentId?: string }, campusId?: string | null) {
  return jgOpenPdfPath(`${sec(sectionId)}/report-cards.pdf${q({ scope, from: range.from, to: range.to, student_id: range.studentId, campus_id: campusId })}`);
}

/** Report cards of every section of a grade level as one PDF. */
export function openGradeReportCardsPdf(gradeLevelId: string, scope: JgScope, campusId?: string | null) {
  return jgOpenPdfPath(`${BASE}/grade-levels/${encodeURIComponent(gradeLevelId)}/report-cards.pdf${q({ scope, campus_id: campusId })}`);
}

/** A released report card (students and parents). */
export function openMyReportCard(studentId: string, scope: JgScope) {
  return jgOpenPdfPath(`${BASE}/my/report-cards/${encodeURIComponent(studentId)}/${scope}`);
}

export async function jgOpenPdfPath(pathWithQuery: string) {
  // Open the tab synchronously (inside the click) so pop-up blockers allow it, then load the PDF into it.
  const win = window.open("", "_blank");
  const token = await getAuthToken();
  const res = await fetch(`${API_URL}${pathWithQuery}`, { headers: { Authorization: `Bearer ${token ?? ""}` } });
  if (!res.ok) {
    win?.close();
    const body = await res.json().catch(() => ({}));
    throw Object.assign(new Error(localizeJgError(body.error || `HTTP ${res.status}`, pageLang())), { status: res.status, code: body.code as string | undefined });
  }
  const url = URL.createObjectURL(await res.blob());
  if (win) win.location.href = url;
  else window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

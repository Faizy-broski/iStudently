import { apiRequest, type ApiResponse } from "./index";

export type CurriculumLevel = "stages" | "grades" | "tracks" | "subjects" | "terms" | "units" | "lessons" | "outcomes";

export interface CurriculumNode {
  id: string;
  code?: string;
  key?: string;
  name_ar: string;
  name_en: string | null;
  sort_order: number;
  stage_id?: string;
  grade_id?: string;
  track_id?: string | null;
  subject_id?: string;
  term_id?: string | null;
  unit_id?: string;
  lesson_id?: string;
}

// campus_id is threaded through explicitly on every call because
// requireQirtasiEnabled resolves it from req.query.campus_id (admin
// accounts don't get campus_id auto-populated on req.profile the way
// teacher/student/parent/staff/librarian accounts do — see auth.middleware.ts)
// — without it, an admin's requests only ever check the school-wide
// (campus_id IS NULL) active_plugins row, even when the module was enabled
// on a specific campus.

function withCampus(path: string, campusId?: string): string {
  if (!campusId) return path
  return `${path}${path.includes("?") ? "&" : "?"}campus_id=${campusId}`
}

export function listCurriculumNodes(level: CurriculumLevel, parentId?: string, campusId?: string): Promise<ApiResponse<CurriculumNode[]>> {
  const suffix = parentId ? `?parent_id=${parentId}` : "";
  return apiRequest<CurriculumNode[]>(withCampus(`/qirtasi/curriculum/${level}${suffix}`, campusId));
}

/** A grade together with the stage it belongs to (KG, Basic education, ...). */
export interface GradeWithStage extends CurriculumNode {
  stage_name_ar: string;
  stage_name_en: string | null;
  stage_sort: number;
}

/**
 * Grades of EVERY stage, ordered by stage then grade. The curriculum is a stage -> grade tree, so
 * reading the grades of only the first stage (the old behaviour) hid every other stage's grades.
 */
export async function listAllGrades(campusId?: string): Promise<GradeWithStage[]> {
  const stagesRes = await listCurriculumNodes("stages", undefined, campusId);
  const stages = [...(stagesRes.data ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  const lists = await Promise.all(stages.map((s) => listCurriculumNodes("grades", s.id, campusId)));
  return stages.flatMap((s, i) =>
    [...(lists[i].data ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((g) => ({ ...g, stage_name_ar: s.name_ar, stage_name_en: s.name_en, stage_sort: s.sort_order })),
  );
}

export function createCurriculumNode(level: CurriculumLevel, data: Record<string, unknown>, campusId?: string): Promise<ApiResponse<CurriculumNode>> {
  return apiRequest<CurriculumNode>(withCampus(`/qirtasi/curriculum/${level}`, campusId), { method: "POST", body: JSON.stringify(data) });
}

export function updateCurriculumNode(level: CurriculumLevel, id: string, data: Record<string, unknown>, campusId?: string): Promise<ApiResponse<CurriculumNode>> {
  return apiRequest<CurriculumNode>(withCampus(`/qirtasi/curriculum/${level}/${id}`, campusId), { method: "PUT", body: JSON.stringify(data) });
}

export function deleteCurriculumNode(level: CurriculumLevel, id: string, campusId?: string): Promise<ApiResponse<{ success: true }>> {
  return apiRequest(withCampus(`/qirtasi/curriculum/${level}/${id}`, campusId), { method: "DELETE" });
}

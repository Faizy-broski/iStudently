import type { ApiResponse } from '@studently/api-client';

import { localName } from '@/features/admin/qirtasi';
import { adminQirtasi } from '@/lib/api';
import { useApi } from '@/lib/data';

export interface GradeOption {
  id: string;
  name_ar: string;
  /** "Stage · Grade" when the curriculum has more than one stage, else just the grade. */
  label: string;
}

/**
 * Grades of EVERY stage (KG, basic, ...), ordered by stage then grade. The curriculum is a
 * stage -> grade tree: reading the grades of only the first stage hid all the others.
 */
export async function fetchAllGrades(campusId?: string): Promise<ApiResponse<GradeOption[]>> {
  const stagesRes = await adminQirtasi.nodes('stages', undefined, campusId);
  if (!stagesRes.success) return { ...stagesRes, data: undefined };
  const stages = [...(stagesRes.data ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  const lists = await Promise.all(stages.map((s) => adminQirtasi.nodes('grades', s.id, campusId)));
  const failed = lists.find((l) => !l.success);
  if (failed) return { ...failed, data: undefined };
  const grouped = stages.length > 1;
  const data = stages.flatMap((s, i) =>
    [...(lists[i].data ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((g) => ({ id: g.id, name_ar: g.name_ar, label: grouped ? `${localName(s.name_ar, s.name_en)} · ${localName(g.name_ar, g.name_en)}` : localName(g.name_ar, g.name_en) })),
  );
  return { success: true, data };
}

export function useAllGrades(campusId: string | undefined) {
  return useApi(['admin', 'qirtasi-all-grades', campusId ?? 'school'], () => fetchAllGrades(campusId));
}

import type { TFunction } from 'i18next';

import type { ConfirmOptions } from '@/components/app/confirm';

/**
 * Publishing or approving a class where some students have no mark at all answers 409
 * `students_without_marks` with their names (test report issues 11, 35). Shows the list and resolves
 * true when the admin confirms (the action is then sent again with forceMissing), false when cancelled,
 * null when the answer is something else.
 */
export async function confirmMissingMarks(
  res: { code?: string; errorData?: { details?: unknown } },
  confirm: (o: ConfirmOptions) => Promise<boolean>,
  t: TFunction,
): Promise<boolean | null> {
  if (res.code !== 'students_without_marks') return null;
  const students = (res.errorData?.details as { students?: { id: string; name: string }[] } | undefined)?.students ?? [];
  const list = students.map((s, i) => `${i + 1}. ${s.name}`).join('\n');
  return confirm({
    title: t('grades.missingMarksTitle'),
    body: `${t('grades.missingMarksBody', { count: students.length })}\n\n${list}`,
    confirmLabel: t('grades.missingMarksConfirm'),
  });
}

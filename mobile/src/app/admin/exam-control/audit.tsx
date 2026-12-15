import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { DataList } from '@/components/app/data-list';
import { Text } from '@/components/ui/text';
import { auditAction, auditDate, auditDetails, auditRole, type Translate } from '@/features/exam-control/audit-format';
import { Note, useSessionId } from '@/features/exam-control/shared';
import { jahbadhControl } from '@/lib/api';
import { useApi } from '@/lib/data';

type Entry = { id: number; action: string; actor_role: string | null; actor_name: string; created_at: string; before?: unknown; after: unknown };

/** Append-only log of the session (web: exam control › Audit log; control chief only). */
export default function ExamControlAudit() {
  const { t, i18n } = useTranslation();
  const tr: Translate = Object.assign((key: string, values?: Record<string, string | number>) => t(`examControl.${key}`, values), {
    has: (key: string) => i18n.exists(`examControl.${key}`),
  });
  const id = useSessionId();
  const log = useApi(id ? (['jc', 'audit', id] as const) : null, ([, , s]) => jahbadhControl.audit(s));
  return (
    <>
      <Stack.Screen options={{ title: t('examControl.tab_audit') }} />
      <DataList
        className="bg-background"
        header={
          <View className="p-4 pb-2">
            <Note text={t('examControl.auditHint')} />
          </View>
        }
        items={log.data}
        error={log.error}
        isLoading={log.isLoading}
        isRefreshing={log.isValidating && !log.isLoading}
        onRefresh={() => log.mutate()}
        emptyTitle={t('examControl.noAudit')}
        keyExtractor={(e: Entry) => String(e.id)}
        renderItem={(e: Entry) => (
          <View className="gap-0.5 px-4 py-2.5">
            <View className="flex-row items-center gap-2">
              <Text className="flex-1 text-sm font-semibold">{auditAction(e.action, tr)}</Text>
              <Text variant="muted" className="text-xs">
                {auditDate(e.created_at, i18n.language)}
              </Text>
            </View>
            <Text variant="muted" className="text-xs">
              {[e.actor_name || '—', auditRole(e.actor_role, tr)].filter(Boolean).join(' · ')}
            </Text>
            {auditDetails(e.before, e.after, tr).map((line, i) => (
              <Text key={i} variant="muted" className="text-xs">
                {line}
              </Text>
            ))}
          </View>
        )}
      />
    </>
  );
}

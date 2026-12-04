import type { InspectorVisitType } from '@studently/api-client';
import { router, Stack } from 'expo-router';
import { CalendarPlus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSWRConfig } from 'swr';

import { KeyboardAvoidingView, ScrollView } from '@/components/app/keyboard';
import { DateField } from '@/components/app/date-field';
import { FormSection, StickyActions } from '@/components/app/layout';
import { Picker } from '@/components/app/picker';
import { TimeField } from '@/components/app/time-field';
import { useToast } from '@/components/app/toast';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { Textarea } from '@/components/ui/textarea';
import { inspector } from '@/lib/api';
import { useApi } from '@/lib/data';

const TYPES: InspectorVisitType[] = ['announced', 'unannounced', 'follow_up'];

/** Schedule a visit to an assigned campus (web: /inspector/visits/new). */
export default function NewInspectionVisit() {
  const { t } = useTranslation();
  const k = (key: string) => t(`inspections.visits.${key}`);
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const schools = useApi(['inspector', 'schools'], () => inspector.mySchools());
  const [f, setF] = useState({ school: '', type: 'announced' as InspectorVisitType, date: '', start: '', end: '', purpose: '' });
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  async function submit() {
    if (!f.school || !f.date) return;
    setBusy(true);
    const r = await inspector.createVisit({
      school_id: f.school,
      visit_type: f.type,
      scheduled_date: f.date,
      scheduled_start_time: f.start || undefined,
      scheduled_end_time: f.end || undefined,
      purpose: f.purpose.trim() || undefined,
    });
    setBusy(false);
    if (!r.success || !r.data) return toast.error(r.error || t('common.error'));
    toast.success(k('msg_visit_created'));
    mutate(['inspector', 'visits']);
    router.replace({ pathname: '/inspector/visits/[id]', params: { id: r.data.id } });
  }

  const list = schools.data ?? [];
  return (
    <>
      <Stack.Screen options={{ title: k('new_visit_title') }} />
      <KeyboardAvoidingView className="bg-background flex-1">
        <ScrollView contentContainerClassName="gap-4 p-4 pb-10" keyboardShouldPersistTaps="handled">
          <Text variant="muted" className="text-sm">
            {k('new_visit_subtitle')}
          </Text>
          <FormSection title={k('form_title')} description={k('form_subtitle')} icon={CalendarPlus}>
            <View className="gap-1.5">
              <Label>{k('field_campus')}</Label>
              {schools.isLoading ? (
                <Text className="text-muted-foreground text-sm">{k('loading_campuses')}</Text>
              ) : !list.length ? (
                <View className="border-border bg-muted/40 rounded-lg border p-3">
                  <Text className="text-foreground text-sm">{k('no_assigned_campuses')}</Text>
                </View>
              ) : (
                <Picker value={f.school || null} onChange={(v) => set({ school: v })} placeholder={k('field_campus_placeholder')} options={list.map((s) => ({ value: s.id, label: s.name }))} />
              )}
            </View>
            <View className="gap-1.5">
              <Label>{k('field_visit_type')}</Label>
              <Picker value={f.type} onChange={(v) => set({ type: v as InspectorVisitType })} options={TYPES.map((x) => ({ value: x, label: k(`visit_type_${x}`) }))} />
            </View>
            <DateField label={k('field_date')} value={f.date || null} onChange={(v) => set({ date: v })} />
            {/* One per row: two hour+minute pairs side by side are wider than a phone screen. */}
            <TimeField label={k('field_start_time')} value={f.start} onChange={(v) => set({ start: v })} />
            <TimeField label={k('field_end_time')} value={f.end} onChange={(v) => set({ end: v })} />
            <View className="gap-1.5">
              <Label>{k('field_purpose')}</Label>
              <Textarea value={f.purpose} onChangeText={(v) => set({ purpose: v })} placeholder={k('field_purpose_placeholder')} />
            </View>
          </FormSection>
        </ScrollView>
        <StickyActions>
          <Button className="flex-1" onPress={submit} disabled={busy || !f.school || !f.date}>
            <Icon as={CalendarPlus} className="text-primary-foreground size-4" />
            <Text>{k('btn_schedule')}</Text>
          </Button>
        </StickyActions>
      </KeyboardAvoidingView>
    </>
  );
}

'use client';

import useSWR from 'swr';
import { getSchoolSettings, CURRENCY_OPTIONS, type SchoolSettings } from '@/lib/api/school-settings';
import { useCampus } from '@/context/CampusContext';
import { useAuth } from '@/context/AuthContext';
import { useMemo } from 'react';
import { amountStep, currencyDecimals, formatMoney } from '@/lib/money';

/**
 * Hook to fetch and provide school-wide or campus-specific settings.
 */
export function useSchoolSettings() {
  const { selectedCampus } = useCampus();
  const { profile } = useAuth();
  
  const campusId = selectedCampus?.id || profile?.campus_id;

  const { data, error, mutate, isLoading } = useSWR(
    campusId ? `school-settings-${campusId}` : 'school-settings-default',
    () => getSchoolSettings(campusId || undefined)
  );

  const settings = data?.success ? data.data : null;

  const currencyCode = settings?.default_currency?.split(' ')[0]?.toUpperCase() ?? null;
  const currencySymbol = useMemo(() => {
    // No dollar sign while settings load (it flashed "$" on LYD schools).
    if (!currencyCode) return '';
    const match = CURRENCY_OPTIONS.find(opt => opt.value === currencyCode);
    return match?.symbol || currencyCode;
  }, [currencyCode]);

  /**
   * Formats an amount in the campus currency with that currency's decimals (3 for LYD).
   */
  const formatCurrency = (amount: number | string) => {
    const num = typeof amount === 'string' ? parseFloat(amount) : amount;
    if (isNaN(num)) return amount;
    return formatMoney(num, currencySymbol, currencyCode);
  };

  return {
    settings,
    currencySymbol,
    currencyCode,
    /** Decimals of the campus currency (3 for LYD) and the matching input step. */
    moneyDecimals: currencyDecimals(currencyCode),
    amountStep: amountStep(currencyCode),
    formatCurrency,
    isLoading,
    error,
    refresh: mutate,
  };
}

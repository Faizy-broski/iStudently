import { useTranslation } from 'react-i18next';

import { useCampus } from '@/features/campus/campus';
import { adminSchool } from '@/lib/api';
import { useApi } from '@/lib/data';
import { currencyMoney } from '@/lib/format';

/** The campus currency (school_settings.default_currency, e.g. "LYD - Libyan Dinar") and formatters. */
export function useCurrency() {
  const { t } = useTranslation();
  const { campusId } = useCampus();
  const settings = useApi(['admin', 'school-settings', campusId ?? 'school'], () => adminSchool.getSettings(campusId));
  const raw = settings.data?.default_currency;
  const code = typeof raw === 'string' && raw.trim() ? raw.trim().split(' ')[0].toUpperCase() : '';
  return currencyMoney(code, (amount) => t('app.fpay_credit_amount', { amount }));
}

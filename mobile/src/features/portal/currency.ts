import { useTranslation } from 'react-i18next';

import { currencyMoney } from '@/lib/format';

import { usePortalSettings } from './menu';

/** The user's campus currency code (school_settings.default_currency) and formatters. */
export function usePortalCurrency() {
  const { t } = useTranslation();
  const settings = usePortalSettings();
  const raw = settings.data?.default_currency;
  const code = typeof raw === 'string' && raw.trim() ? raw.trim().split(' ')[0].toUpperCase() : '';
  return currencyMoney(code, (amount) => t('app.fpay_credit_amount', { amount }));
}

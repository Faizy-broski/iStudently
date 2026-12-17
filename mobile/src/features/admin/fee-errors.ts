import type { ApiResponse, FeeErrorDetails } from '@studently/api-client';
import type { TFunction } from 'i18next';

import type { useConfirm } from '@/components/app/confirm';

type Money = (amount: number | string | null | undefined) => string;
type Confirm = ReturnType<typeof useConfirm>;

/** `details` of a refused fee write (codes from backend MoneyError). */
export function feeErrorDetails(res: ApiResponse<unknown>): FeeErrorDetails {
  const d = res.errorData?.details;
  return d && typeof d === 'object' ? (d as FeeErrorDetails) : {};
}

/** «This amount is {extra} more than the outstanding balance ({outstanding})» (client wording). */
function overpayVars(d: FeeErrorDetails, money: Money) {
  const outstanding = d.outstanding ?? 0;
  return { outstanding: money(outstanding), extra: money(Math.max(0, (d.amount ?? 0) - outstanding)) };
}

/** A translated message for a refused fee write; otherwise the server's text or `fallback`. */
export function feeErrorText(res: ApiResponse<unknown>, t: TFunction, money: Money, fallback: string): string {
  const d = feeErrorDetails(res);
  switch (res.code) {
    case 'invalid_amount':
      return t('app.fpay_invalid_amount');
    case 'duplicate_manual_receipt':
      return t('app.fpay_duplicate_receipt', { number: d.manual_receipt_number ?? '' });
    case 'discount_over_outstanding':
      return t('app.fpay_discount_over', { outstanding: money(d.outstanding ?? 0) });
    case 'overpayment':
      return t('app.fpay_overpay_body', overpayVars(d, money));
    case 'NETWORK_ERROR':
    case 'TIMEOUT':
      return t('app.offline_body');
    default:
      return res.error || fallback;
  }
}

/**
 * Runs a payment write. When the server refuses an amount above what the student owes
 * (409 `overpayment`), asks whether to record the extra as credit and, if so, sends it again
 * with `allow_credit`. Returns null when the user declined.
 */
export async function withCreditConfirm<T>(
  send: (allowCredit: boolean) => Promise<ApiResponse<T>>,
  confirm: Confirm,
  t: TFunction,
  money: Money,
): Promise<ApiResponse<T> | null> {
  const res = await send(false);
  if (res.success || res.code !== 'overpayment') return res;
  const ok = await confirm({
    title: t('app.fpay_overpay_title'),
    body: t('app.fpay_overpay_body', overpayVars(feeErrorDetails(res), money)),
    confirmLabel: t('app.fpay_overpay_confirm'),
  });
  return ok ? send(true) : null;
}

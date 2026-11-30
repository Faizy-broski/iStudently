"use client"

import { useLocale } from "next-intl"

/** Arabic name in Arabic; otherwise the English name when there is one, else the Arabic name. */
export function localName(ar: string, en: string | null | undefined, isAr: boolean): string {
  return isAr ? ar : en?.trim() || ar
}

export function useLocalName() {
  const isAr = useLocale() === "ar"
  return (ar: string, en: string | null | undefined) => localName(ar, en, isAr)
}

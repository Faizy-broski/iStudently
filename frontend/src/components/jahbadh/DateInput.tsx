"use client"

// Date field for Jahbadh screens (test report Dec 2026, issue 20): shows dd/mm/yyyy in the page's
// language, whatever the browser locale (the native <input type="date"> showed mm/dd/yyyy).
// Value in and out stays the API's YYYY-MM-DD string ("" = empty).

import { useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { CalendarDays, X } from "lucide-react"
import { ar, enGB } from "date-fns/locale"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { jgDate } from "@/lib/jahbadh-dates"
import { cn } from "@/lib/utils"

const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const fromIso = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`) : undefined)

export function JgDateInput({ value, onChange, disabled, className, id, clearable = true, "aria-label": ariaLabel }: {
  value: string | null | undefined
  onChange: (v: string) => void
  disabled?: boolean
  className?: string
  id?: string
  clearable?: boolean
  "aria-label"?: string
}) {
  const locale = useLocale()
  const t = useTranslations("grades")
  const [open, setOpen] = useState(false)
  const selected = value ? fromIso(value) : undefined
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={cn("relative", className)}>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" disabled={disabled} aria-label={ariaLabel} className="h-9 w-full justify-start gap-2 px-3 font-normal tabular-nums">
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
            {selected ? <bdi dir="ltr">{jgDate(selected, locale === "ar" ? "ar-LY" : "en-GB")}</bdi> : <span className="text-muted-foreground">{t("pickDate")}</span>}
          </Button>
        </PopoverTrigger>
        {clearable && selected && !disabled ? (
          <button type="button" className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label={t("clearDate")} onClick={() => onChange("")}>
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          locale={locale === "ar" ? ar : enGB}
          dir={locale === "ar" ? "rtl" : "ltr"}
          numerals="latn"
          captionLayout="dropdown"
          onSelect={(d) => {
            if (d) onChange(toIso(d))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

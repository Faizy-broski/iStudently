"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Scale, ChevronDown, ChevronRight } from "lucide-react";
import { useGradingScales, useGradingScaleGrades } from "@/hooks/useGradingScales";
import type { GradingScale } from "@/lib/api/teacher-setup";

function ScaleRow({ scale }: { scale: GradingScale }) {
  const t = useTranslations("teacherPages.gradingScales");
  const [open, setOpen] = useState(false);
  const { grades, loading } = useGradingScaleGrades(open ? scale.id : null);

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      <button
        className="w-full flex items-center justify-between px-4 py-3 bg-white hover:bg-gray-50 transition-colors text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <div className="flex items-center gap-3">
          {open ? <ChevronDown className="h-4 w-4 text-gray-400" /> : <ChevronRight className="h-4 w-4 text-gray-400" />}
          <span className="font-medium text-gray-800">{scale.title}</span>
          {scale.is_default && (
            <Badge className="bg-blue-100 text-blue-700 text-xs">{t("default")}</Badge>
          )}
        </div>
        <span className="text-xs text-muted-foreground">{t("viewGrades")}</span>
      </button>

      {open && (
        <div className="border-t border-gray-100 bg-gray-50 px-4 py-3">
          {loading ? (
            <div className="flex justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
            </div>
          ) : grades.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-2">{t("noGradeEntriesDefined")}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground uppercase tracking-wide border-b border-gray-200">
                  <th className="text-left py-1 pr-4">{t("letter")}</th>
                  <th className="text-left py-1 pr-4">{t("title")}</th>
                  <th className="text-right py-1 pr-4">{t("minPercent")}</th>
                  <th className="text-right py-1 pr-4">{t("maxPercent")}</th>
                  <th className="text-right py-1 pr-4">{t("gpa")}</th>
                  <th className="text-center py-1">{t("passing")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {grades.map((g) => {
                  // Backend rows only carry title / break_off (min %) / gpa_value:
                  // max % is just below the next higher break-off, passing = positive GPA.
                  const higher = grades.filter((o) => o.break_off > g.break_off).map((o) => o.break_off)
                  const maxPercent = higher.length ? Math.min(...higher) - 0.01 : 100
                  const isPassing = g.gpa_value > 0
                  return (
                  <tr key={g.id} className="hover:bg-white transition-colors">
                    <td className="py-1.5 pr-4 font-semibold text-blue-700">{g.title}</td>
                    <td className="py-1.5 pr-4 text-gray-700">{g.title}</td>
                    <td className="py-1.5 pr-4 text-right text-gray-600">{g.break_off}%</td>
                    <td className="py-1.5 pr-4 text-right text-gray-600">{Number(maxPercent.toFixed(2))}%</td>
                    <td className="py-1.5 pr-4 text-right text-gray-600">{g.gpa_value?.toFixed(2)}</td>
                    <td className="py-1.5 text-center">
                      {isPassing ? (
                        <Badge className="bg-green-100 text-green-700 text-xs">{t("yes")}</Badge>
                      ) : (
                        <Badge className="bg-red-100 text-red-700 text-xs">{t("no")}</Badge>
                      )}
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

export default function TeacherGradingScalesPage() {
  const t = useTranslations("teacherPages.gradingScales");
  const { scales, loading, error } = useGradingScales();

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-3">
        <Scale className="h-6 w-6 text-blue-600" />
        <div>
          <h1 className="text-2xl font-bold text-gray-800">{t("pageTitle")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("pageSubtitle")}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("activeScales")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-7 w-7 animate-spin text-gray-400" />
            </div>
          ) : error ? (
            <p className="text-sm text-red-500 text-center py-4">{error}</p>
          ) : scales.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              {t("noScalesConfigured")}
            </p>
          ) : (
            scales.map((scale) => <ScaleRow key={scale.id} scale={scale} />)
          )}
        </CardContent>
      </Card>
    </div>
  );
}

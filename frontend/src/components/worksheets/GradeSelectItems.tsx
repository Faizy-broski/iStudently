"use client"

import { SelectGroup, SelectItem, SelectLabel } from "@/components/ui/select"
import type { GradeWithStage } from "@/lib/api/qirtasi-curriculum"
import { useLocalName } from "./local-name"

/** Grade options grouped under their stage heading (a single stage needs no heading), named in the page language. */
export function GradeSelectItems({ grades }: { grades: GradeWithStage[] }) {
  const ln = useLocalName()
  const stages = [...new Set(grades.map((g) => g.stage_name_ar))]
  if (stages.length <= 1) return <>{grades.map((g) => <SelectItem key={g.id} value={g.id}>{ln(g.name_ar, g.name_en)}</SelectItem>)}</>
  return (
    <>
      {stages.map((stage) => {
        const inStage = grades.filter((g) => g.stage_name_ar === stage)
        return (
          <SelectGroup key={stage}>
            <SelectLabel>{ln(stage, inStage[0]?.stage_name_en)}</SelectLabel>
            {inStage.map((g) => <SelectItem key={g.id} value={g.id}>{ln(g.name_ar, g.name_en)}</SelectItem>)}
          </SelectGroup>
        )
      })}
    </>
  )
}

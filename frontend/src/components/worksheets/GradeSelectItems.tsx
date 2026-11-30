"use client"

import { SelectGroup, SelectItem, SelectLabel } from "@/components/ui/select"
import type { GradeWithStage } from "@/lib/api/qirtasi-curriculum"

/** Grade options grouped under their stage heading (a single stage needs no heading). */
export function GradeSelectItems({ grades }: { grades: GradeWithStage[] }) {
  const stages = [...new Set(grades.map((g) => g.stage_name_ar))]
  if (stages.length <= 1) return <>{grades.map((g) => <SelectItem key={g.id} value={g.id}>{g.name_ar}</SelectItem>)}</>
  return (
    <>
      {stages.map((stage) => (
        <SelectGroup key={stage}>
          <SelectLabel>{stage}</SelectLabel>
          {grades.filter((g) => g.stage_name_ar === stage).map((g) => <SelectItem key={g.id} value={g.id}>{g.name_ar}</SelectItem>)}
        </SelectGroup>
      ))}
    </>
  )
}

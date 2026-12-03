"use client"

// Student: Schedule — a student sees their own schedule directly.
// Uses the same StudentScheduleDetail component; student ID is pulled from auth context.
import { useAuth } from "@/context/AuthContext"
import { StudentScheduleDetail } from "@/components/scheduling/StudentScheduleDetail"
import { Loader2 } from "lucide-react"
import useSWR from "swr"
import { getStudentById } from "@/lib/api/students"

export default function StudentSchedulePage() {
  const { profile, user } = useAuth()

  // The student's own profile id is their student id
  const studentId = profile?.student_id as string | undefined

  // The auth profile has no student_number / grade_level; read them from the student's own record.
  const { data: studentRes } = useSWR(
    studentId ? ["student-own-record", studentId] : null,
    () => getStudentById(studentId!),
    { revalidateOnFocus: false }
  )
  const studentRecord = studentRes?.data

  if (!user || !studentId) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <StudentScheduleDetail
      student={{
        id: studentId,
        name: `${profile?.first_name || ""} ${profile?.last_name || ""}`.trim(),
        student_number: studentRecord?.student_number || "",
        grade_level: studentRecord?.grade_level || null,
      }}
      // Student views only their own schedule — back button is hidden by styling onBack as no-op
      onBack={() => {}}
    />
  )
}


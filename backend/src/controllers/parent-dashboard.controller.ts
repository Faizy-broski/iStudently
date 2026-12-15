import { Response } from 'express'
import { AuthRequest } from '../middlewares/auth.middleware'
import { parentDashboardService } from '../services/parent-dashboard.service'
import { supabase } from '../config/supabase'
import { TtlCache } from '../utils/ttl-cache'
import { onTableWrite, perfCachesOn } from '../utils/write-invalidation'

const parentIdCache = new TtlCache<string | null>(5 * 60 * 1000)
onTableWrite(['parents', 'profiles'], () => parentIdCache.clear())
const parentIdOn = () => perfCachesOn() && !process.env.JEST_WORKER_ID

export class ParentDashboardController {
  /**
   * Helper method to get parent ID from profile ID
   */
  private async getParentId(profileId: string): Promise<string | null> {
    // Read on every parent request (22 handlers): cached, cleared by any backend `parents` write.
    const hit = parentIdOn() ? parentIdCache.get(profileId) : undefined
    if (hit !== undefined) return hit
    const { data: parent } = await supabase
      .from('parents')
      .select('id')
      .eq('profile_id', profileId)
      .single()
    
    const id = parent?.id || null
    if (parentIdOn() && id) parentIdCache.set(profileId, id)
    return id
  }
  /**
   * GET /api/parent-dashboard/students
   * Get list of all children for logged-in parent
   */
  async getStudents(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      // First, get the parent ID from the parents table using profile_id
      const { data: parent, error: parentError } = await supabase
        .from('parents')
        .select('id')
        .eq('profile_id', profileId)
        .single()

      if (parentError || !parent) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      const students = await parentDashboardService.getStudentsList(parent.id)

      return res.json({
        success: true,
        data: students
      })
    } catch (error: any) {
      console.error('Error fetching parent students:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch students'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/dashboard/:studentId
   * Get consolidated dashboard data for a specific student
   */
  async getDashboardData(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      if (!studentId) {
        return res.status(400).json({
          success: false,
          error: 'Student ID is required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      const dashboardData = await parentDashboardService.getDashboardData(parentId, studentId)

      return res.json({
        success: true,
        data: dashboardData
      })
    } catch (error: any) {
      console.error('Error fetching dashboard data:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch dashboard data'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/attendance/:studentId/today
   * Get today's attendance for a student
   */
  async getAttendanceToday(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const attendance = await parentDashboardService.getAttendanceToday(studentId)

      return res.json({
        success: true,
        data: attendance
      })
    } catch (error: any) {
      console.error('Error fetching attendance:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch attendance'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/attendance/:studentId/history
   * Get attendance history for a student
   */
  async getAttendanceHistory(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      const days = parseInt(req.query.days as string) || 30

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const history = await parentDashboardService.getAttendanceHistory(studentId, days)

      return res.json({
        success: true,
        data: history
      })
    } catch (error: any) {
      console.error('Error fetching attendance history:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch attendance history'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/fees/:studentId/status
   * Get fee status for a student
   */
  async getFeeStatus(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const feeStatus = await parentDashboardService.getFeeStatus(studentId)

      return res.json({
        success: true,
        data: feeStatus
      })
    } catch (error: any) {
      console.error('Error fetching fee status:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch fee status'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/exams/:studentId/upcoming
   * Get upcoming exams for a student
   */
  async getUpcomingExams(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      const limit = parseInt(req.query.limit as string) || 5

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const exams = await parentDashboardService.getUpcomingExams(studentId, limit)

      return res.json({
        success: true,
        data: exams
      })
    } catch (error: any) {
      console.error('Error fetching upcoming exams:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch exams'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/grades/:studentId/recent
   * Get recent grades for a student
   */
  async getRecentGrades(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      const limit = parseInt(req.query.limit as string) || 5

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const grades = await parentDashboardService.getRecentGrades(studentId, limit)

      return res.json({
        success: true,
        data: grades
      })
    } catch (error: any) {
      console.error('Error fetching recent grades:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch grades'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/gradebook/:studentId
   * Get complete gradebook for a student
   */
  async getGradebook(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const gradebook = await parentDashboardService.getGradebook(studentId)

      return res.json({
        success: true,
        data: gradebook
      })
    } catch (error: any) {
      console.error('Error fetching gradebook:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch gradebook'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/homework/:studentId
   * Get homework/assignments for a student
   */
  async getHomework(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      const days = parseInt(req.query.days as string) || 7

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const homework = await parentDashboardService.getHomeworkDiary(studentId, days)

      return res.json({
        success: true,
        data: homework
      })
    } catch (error: any) {
      console.error('Error fetching homework:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch homework'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/timetable/:studentId
   * Get class timetable for a student's section
   */
  async getTimetable(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const timetable = await parentDashboardService.getTimetable(studentId)

      return res.json({
        success: true,
        data: timetable
      })
    } catch (error: any) {
      console.error('Error fetching timetable:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch timetable'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/attendance/:studentId/subject-wise
   * Get subject-wise monthly attendance summary
   */
  async getSubjectWiseAttendance(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      const month = req.query.month as string | undefined

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const attendance = await parentDashboardService.getSubjectWiseAttendance(studentId, month)

      return res.json({
        success: true,
        data: attendance
      })
    } catch (error: any) {
      console.error('Error fetching subject-wise attendance:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch attendance'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/attendance/:studentId/detailed
   * Get detailed attendance records for a specific month/subject
   */
  async getDetailedAttendance(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      const month = req.query.month ? parseInt(req.query.month as string) : undefined
      const year = req.query.year ? parseInt(req.query.year as string) : undefined
      // Accept both subject_name and subject_id for backwards compatibility
      const subjectName = (req.query.subject_name || req.query.subject_id) as string | undefined

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const records = await parentDashboardService.getDetailedAttendance(studentId, month, year, subjectName)

      return res.json({
        success: true,
        data: records
      })
    } catch (error: any) {
      console.error('Error fetching detailed attendance:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch detailed attendance'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/fees/:studentId/payment-history
   * Get fee payment history for a student
   */
  async getPaymentHistory(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const history = await parentDashboardService.getPaymentHistory(studentId)

      return res.json({
        success: true,
        data: history
      })
    } catch (error: any) {
      console.error('Error fetching payment history:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch payment history'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/billing-elements/:studentId
   * Get billing element charges (extra/one-off charges) for a student
   */
  async getBillingElements(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      const students = await parentDashboardService.getStudentsList(parentId)
      const student = students.find(s => s.id === studentId)
      if (!student) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const { billingElementsService } = await import('../services/billing-elements.service')
      const data = await billingElementsService.getStudentElements(student.campus_id, studentId, {})

      return res.json({
        success: true,
        data
      })
    } catch (error: any) {
      console.error('Error fetching billing elements for parent:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch billing elements'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/id-card/:studentId
   * Get student's ID card data
   */
  async getStudentIdCard(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const idCard = await parentDashboardService.getStudentIdCard(studentId)

      return res.json({
        success: true,
        data: idCard
      })
    } catch (error: any) {
      console.error('Error fetching student ID card:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch ID card'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/report-card/:studentId
   * Get student's report card for download
   */
  async getReportCard(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      const academicYear = req.query.academic_year as string | undefined

      if (!profileId) {
        return res.status(401).json({
          success: false,
          error: 'Parent authentication required'
        })
      }

      const parentId = await this.getParentId(profileId)
      if (!parentId) {
        return res.status(404).json({
          success: false,
          error: 'Parent record not found'
        })
      }

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied to this student'
        })
      }

      const reportCard = await parentDashboardService.getReportCard(studentId, academicYear)

      return res.json({
        success: true,
        data: reportCard
      })
    } catch (error: any) {
      console.error('Error fetching report card:', error)
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch report card'
      })
    }
  }

  /**
   * GET /api/parent-dashboard/discipline/:studentId
   * Get discipline referrals for a student (parent view)
   */
  async getDiscipline(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) return res.status(401).json({ success: false, error: 'Parent authentication required' })

      const parentId = await this.getParentId(profileId)
      if (!parentId) return res.status(404).json({ success: false, error: 'Parent record not found' })

      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied to this student' })
      }

      const data = await parentDashboardService.getDisciplineReferrals(studentId)
      return res.json({ success: true, data })
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error.message || 'Failed to fetch discipline records' })
    }
  }

  /**
   * GET /api/parent-dashboard/activities/:studentId
   * Get activities a student is enrolled in (parent view)
   */
  async getActivities(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) return res.status(401).json({ success: false, error: 'Parent authentication required' })

      const parentId = await this.getParentId(profileId)
      if (!parentId) return res.status(404).json({ success: false, error: 'Parent record not found' })

      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied to this student' })
      }

      const data = await parentDashboardService.getEnrolledActivities(studentId)
      return res.json({ success: true, data })
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error.message || 'Failed to fetch activities' })
    }
  }

  /**
   * GET /api/parent-dashboard/grades/:studentId/final
   * Get exam-based final grades for a student (grouped by subject)
   */
  async getFinalGrades(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      if (!profileId) return res.status(401).json({ success: false, error: 'Parent authentication required' })
      const parentId = await this.getParentId(profileId)
      if (!parentId) return res.status(404).json({ success: false, error: 'Parent record not found' })
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied to this student' })
      }
      const data = await parentDashboardService.getFinalGrades(studentId)
      return res.json({ success: true, data })
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error.message || 'Failed to fetch final grades' })
    }
  }

  /**
   * GET /api/parent-dashboard/grades/:studentId/gpa-rank
   * Get GPA and class rank for a student
   */
  async getGpaRank(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      if (!profileId) return res.status(401).json({ success: false, error: 'Parent authentication required' })
      const parentId = await this.getParentId(profileId)
      if (!parentId) return res.status(404).json({ success: false, error: 'Parent record not found' })
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied to this student' })
      }
      const data = await parentDashboardService.getGpaRank(studentId)
      return res.json({ success: true, data })
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error.message || 'Failed to fetch GPA/rank' })
    }
  }

  /**
   * GET /api/parent-dashboard/lesson-plans/:studentId
   * Get published lesson plans for a child student
   * Query params: ?course_period_id=xxx (optional)
   */
  async getLessonPlans(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      const { course_period_id } = req.query

      if (!profileId) return res.status(401).json({ success: false, error: 'Parent authentication required' })
      if (!studentId) return res.status(400).json({ success: false, error: 'Student ID is required' })

      const parentId = await this.getParentId(profileId)
      if (!parentId) return res.status(404).json({ success: false, error: 'Parent record not found' })

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied to this student' })
      }

      const data = await parentDashboardService.getLessonPlans(studentId, course_period_id as string | undefined)

      return res.json({ success: true, data })
    } catch (error: any) {
      console.error('Error fetching student lesson plans for parent:', error)
      return res.status(500).json({ success: false, error: error.message || 'Failed to fetch lesson plans' })
    }
  }

  /**
   * GET /api/parent-dashboard/class-diary/:studentId
   * Get class diary entries for a student's section (parent view)
   */
  async getDiaryEntries(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) return res.status(401).json({ success: false, error: 'Parent authentication required' })

      const parentId = await this.getParentId(profileId)
      if (!parentId) return res.status(404).json({ success: false, error: 'Parent record not found' })

      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied to this student' })
      }

      const data = await parentDashboardService.getClassDiaryEntries(studentId)
      return res.json({ success: true, data })
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error.message || 'Failed to fetch class diary' })
    }
  }

  /**
   * GET /api/parent-dashboard/student-info/:studentId
   */
  async getStudentInfo(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) return res.status(401).json({ success: false, error: 'Parent authentication required' })
      if (!studentId) return res.status(400).json({ success: false, error: 'Student ID is required' })

      const parentId = await this.getParentId(profileId)
      if (!parentId) return res.status(404).json({ success: false, error: 'Parent record not found' })

      const data = await parentDashboardService.getStudentInfo(parentId, studentId)
      return res.json({ success: true, data })
    } catch (error: any) {
      console.error('Error fetching student info:', error)
      return res.status(500).json({ success: false, error: error.message || 'Failed to fetch student info' })
    }
  }

  /**
   * GET /api/parent-dashboard/assignments/:studentId
   * Get gradebook assignments for a child (same data as student dashboard)
   * Reuses StudentDashboardService so data is always consistent with what
   * the student sees, including proper submission status.
   */
  async getStudentAssignments(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params
      const { status } = req.query

      if (!profileId) return res.status(401).json({ success: false, error: 'Parent authentication required' })
      if (!studentId) return res.status(400).json({ success: false, error: 'Student ID is required' })

      const parentId = await this.getParentId(profileId)
      if (!parentId) return res.status(404).json({ success: false, error: 'Parent record not found' })

      // Verify parent owns this student
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied to this student' })
      }

      // Reuse the student-dashboard service for consistent data
      const { StudentDashboardService } = await import('../services/student-dashboard.service')
      const studentDashboardService = new StudentDashboardService()
      const data = await studentDashboardService.getStudentAssignments(studentId, status as string | undefined)

      return res.json({ success: true, data })
    } catch (error: any) {
      console.error('Error fetching student assignments for parent:', error)
      return res.status(500).json({ success: false, error: error.message || 'Failed to fetch assignments' })
    }
  }

  /**
   * GET /api/parent-dashboard/student-courses/:studentId
   * Get all enrolled courses for a child (no end_date filter so production data shows)
   */
  async getStudentCourses(req: AuthRequest, res: Response) {
    try {
      const profileId = req.profile?.id
      const { studentId } = req.params

      if (!profileId) return res.status(401).json({ success: false, error: 'Parent authentication required' })
      if (!studentId) return res.status(400).json({ success: false, error: 'Student ID is required' })

      const parentId = await this.getParentId(profileId)
      if (!parentId) return res.status(404).json({ success: false, error: 'Parent record not found' })

      // Verify ownership
      // Ownership: one link check instead of loading every child with their school and section.
      if (!(await parentDashboardService.hasStudent(parentId, studentId))) {
        return res.status(403).json({ success: false, error: 'Access denied to this student' })
      }

      // Reuse the student-dashboard service for consistent data (same source as student portal)
      const { StudentDashboardService } = await import('../services/student-dashboard.service')
      const studentDashboardService = new StudentDashboardService()
      const data = await studentDashboardService.getStudentCourses(studentId)
      return res.json({ success: true, data })
    } catch (error: any) {
      console.error('Error fetching student courses for parent:', error)
      return res.status(500).json({ success: false, error: error.message || 'Failed to fetch courses' })
    }
  }
}

export const parentDashboardController = new ParentDashboardController()


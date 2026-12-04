import {
  LayoutDashboard,
  PieChart,
  CalendarDays,
  Lock,
  Users,
  GraduationCap,
  DoorOpen,
  BookMarked,
  UserCheck,
  BookOpen,
  CalendarCheck,
  FileText,
  RotateCcw,
  ClipboardList,
  Clock,
  Library,
  Calendar,
  BarChart3,
  Settings,
  Building2,
  CreditCard,
  School,
  DollarSign,
  Receipt,
  Plus,
  FolderOpen,
  CheckSquare,
  Award,
  Upload,
  Megaphone,
  Calculator,
  TrendingUp,
  TrendingDown,
  Layers,
  Sliders,
  BedDouble,
  Eye,
  ShoppingBag,
  Package,
  Bell,
  Link2,
  Camera,
  RefreshCw,
  MessageSquare,
  History,
  AlertCircle,
  Star,
  UserPlus,
  ClipboardCheck,
  CalendarPlus,
  ShieldX,
  ShieldPlus,
  ShieldCheck,
  Timer,
  CalendarOff,
  HelpCircle,
  Mail,
  Send,
  Puzzle,
  UserCircle,
  Paintbrush,
  Globe,
  FlaskConical,
  Table2,
  CircuitBoard,
  Gamepad2,
  Compass,
  FileStack,
  Languages,
  Dna,
  Gauge,
  Mic,
  MessageSquareWarning,
  Palette,
  Video,
  ScanLine,
  Smartphone,
  CloudLightning,
  type LucideIcon,
  CalendarCheck2,
  FileInput,
} from "lucide-react";
import { UserRole } from "@/types";
import { SchoolKhalwaIcon } from "@/components/icons/SchoolKhalwaIcon";
import { FormWorksheetIcon } from "@/components/icons/FormWorksheetIcon";
import { AbacusIcon } from "@/components/icons/AbacusIcon";

export interface SidebarMenuItem {
  title: string;
  href: string;
  icon: LucideIcon;
  badge?: string | number;
  subItems?: SidebarMenuItem[];
  isLabel?: boolean;
  /** If set, this item is hidden unless the named plugin is active */
  pluginRequired?: string;
}

export interface SidebarConfig {
  role: UserRole;
  menuItems: SidebarMenuItem[];
}

// Super Admin Menu Items
const superAdminMenuItems: SidebarMenuItem[] = [
  { title: "dashboard", href: "/superadmin/dashboard", icon: LayoutDashboard },
  { title: "school_directory", href: "/superadmin/school-directory", icon: Building2 },
  { title: "onboard_school", href: "/superadmin/onboard-school", icon: School },
  { title: "billing_status", href: "/superadmin/billing-status", icon: CreditCard },
  { title: "login_quotes", href: "/superadmin/quotes", icon: MessageSquare },
  { title: "feedback", href: "/superadmin/feedback", icon: MessageSquareWarning },
  { title: "sidebar_customization", href: "/superadmin/settings/sidebar", icon: Paintbrush },
  { title: "login_page_customization", href: "/superadmin/settings/login-page", icon: Palette },
  { title: "public_pages", href: "/superadmin/settings/public-pages", icon: Globe },
  { title: "settings", href: "/superadmin/settings", icon: Settings },
];

// Admin Menu Items (School Admin)
const adminMenuItems: SidebarMenuItem[] = [
  { title: "dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
  {
    title: "school",
    href: "/admin/academics",
    icon: School,
    subItems: [
      { title: "school_details", href: "/admin/school-details", icon: Building2 },
      { title: "overview", href: "/admin/academics", icon: LayoutDashboard },
      { title: "grade_levels", href: "/admin/academics/grades", icon: GraduationCap },
      { title: "sections", href: "/admin/academics/sections", icon: Users },
      { title: "subjects", href: "/admin/academics/subjects", icon: BookOpen },
      { title: "periods", href: "/admin/periods", icon: Clock },
      { title: "marking_periods", href: "/admin/marking-periods", icon: Layers },
      { title: "timetable", href: "/admin/timetable", icon: Clock },
      { title: "bulk_import_timetable", href: "/admin/timetable/import", icon: Upload },
      { title: "calendar", href: "/admin/events", icon: Calendar },
      { title: "portal_notes", href: "/admin/portal/notes", icon: FileText },
      { title: "portal_polls", href: "/admin/portal/polls", icon: BarChart3 },
      { title: "utilities", href: "#", icon: Settings, isLabel: true },
      { title: "year_end_rollover", href: "/admin/rollover", icon: RefreshCw },
      { title: "semester_rollover", href: "/admin/rollover/semester", icon: RefreshCw },
      { title: "configuration", href: "#", icon: Settings, isLabel: true },
      { title: "plugins", href: "/admin/settings/plugins", icon: Puzzle },
    ],
  },
  {
    title: "scheduling",
    href: "/admin/scheduling",
    icon: CalendarCheck,
    subItems: [
      { title: "dashboard", href: "/admin/scheduling/dashboard", icon: CalendarCheck },
      { title: "courses", href: "/admin/scheduling/courses", icon: Layers },
      { title: "student_schedule", href: "/admin/scheduling/student-schedule", icon: CalendarCheck },
      { title: "group_schedule", href: "/admin/scheduling/group-schedule", icon: Users },
      { title: "group_requests", href: "/admin/scheduling/group-requests", icon: ClipboardList },
      { title: "group_drops", href: "/admin/scheduling/group-drops", icon: TrendingDown },
      { title: "lesson_plans", href: "#", icon: BookOpen, isLabel: true },
      { title: "lesson_plans", href: "/admin/scheduling/lesson-plans", icon: BookOpen },
      { title: "lesson_plan_read", href: "/admin/scheduling/lesson-plan-read", icon: Eye },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "print_schedules", href: "/admin/scheduling/print-schedules", icon: FileText },
      { title: "print_class_pictures", href: "/admin/scheduling/print-class-pictures", icon: FileText },
      { title: "schedule_report", href: "/admin/scheduling/schedule-report", icon: FileText },
      { title: "requests_report", href: "/admin/scheduling/requests-report", icon: FileText },
      { title: "incomplete_schedules", href: "/admin/scheduling/incomplete-schedules", icon: FileText },
      { title: "add_drop_report", href: "/admin/scheduling/add-drop-report", icon: FileText },
    ],
  },
  {
    title: "students",
    href: "/admin/students",
    icon: GraduationCap,
    subItems: [
      { title: "student_info", href: "/admin/students/student-info", icon: GraduationCap },
      { title: "group_assign", href: "/admin/students/group-assign", icon: Users },
      { title: "add_student", href: "/admin/students/add-student", icon: Users },
      { title: "bulk_import", href: "/admin/students/bulk-import", icon: Upload },
      { title: "custom_fields", href: "/admin/students/custom-fields", icon: Settings },
      { title: "student_id_card", href: "/admin/students/id-card", icon: CreditCard },
      { title: "certificate", href: "/admin/students/certificate-enrollment", icon: Award },
      { title: "certificate_templates", href: "/admin/certificate-templates", icon: Award },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "print_student_info", href: "/admin/students/print-info", icon: FileText },
      { title: "print_letters", href: "/admin/students/print-letters", icon: FileText },
      { title: "student_breakdown", href: "/admin/students/breakdown", icon: BarChart3 },
      { title: "withdrawal_chart", href: "/admin/students/withdrawal-chart", icon: TrendingDown },
      { title: "advanced_report", href: "/admin/students/advanced-report", icon: FileText },
      { title: "email_students", href: "#", icon: Mail, isLabel: true },
      { title: "send_email", href: "/admin/email/students", icon: Mail },
    ],
  },
  {
    title: "email",
    href: "/admin/email/students",
    icon: Mail,
    subItems: [
      { title: "send_to_students", href: "/admin/email/students", icon: Send },
      { title: "send_to_staff", href: "/admin/email/staff", icon: Send },
      { title: "email_log", href: "/admin/email/log", icon: FileText },
      { title: "notifications", href: "#", icon: Bell, isLabel: true },
      { title: "email_notifications", href: "/admin/email/notifications", icon: Bell },
    ],
  },
  {
    title: "activities",
    href: "/admin/activities",
    icon: Star,
    subItems: [
      { title: "student_screen", href: "/admin/activities", icon: Star },
      { title: "add_activity", href: "/admin/activities/add-activity", icon: UserPlus },
      { title: "enter_eligibility", href: "/admin/activities/enter-eligibility", icon: ClipboardCheck },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "student_list", href: "/admin/activities/reports/student-list", icon: Users },
      { title: "teacher_completion", href: "/admin/activities/reports/teacher-completion", icon: CheckSquare },
      { title: "setup", href: "#", icon: Settings, isLabel: true },
      { title: "activities", href: "/admin/activities/setup/activities", icon: Settings },
      { title: "entry_times", href: "/admin/activities/setup/entry-times", icon: Clock },
    ],
  },
  {
    title: "discipline",
    href: "/admin/discipline",
    icon: AlertCircle,
    subItems: [
      { title: "add_referral_student", href: "/admin/discipline/add-referral-student", icon: Plus },
      { title: "add_referral_teacher", href: "/admin/discipline/add-referral-teacher", icon: Plus },
      { title: "add_referral_staff", href: "/admin/discipline/add-referral-staff", icon: Plus },
      { title: "referrals", href: "/admin/discipline", icon: ClipboardList },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "category_breakdown", href: "/admin/discipline/reports/category-breakdown", icon: BarChart3 },
      { title: "breakdown_over_time", href: "/admin/discipline/reports/category-breakdown-time", icon: TrendingUp },
      { title: "breakdown_by_student_field", href: "/admin/discipline/reports/breakdown-student-field", icon: Users },
      { title: "discipline_log", href: "/admin/discipline/reports/log", icon: FileText },
      { title: "setup", href: "#", icon: Settings, isLabel: true },
      { title: "referral_form", href: "/admin/discipline/referral-form", icon: Settings },
    ],
  },
  {
    title: "quiz",
    href: "/admin/quiz",
    icon: HelpCircle,
    subItems: [
      { title: "quizzes", href: "/admin/quiz/quizzes", icon: HelpCircle },
      { title: "questions", href: "/admin/quiz/questions", icon: BookOpen },
      { title: "exam_builder", href: "/admin/quiz/exam-builder", icon: FileText },
      { title: "premium", href: "#", icon: BarChart3, isLabel: true },
      { title: "answer_breakdown", href: "/admin/quiz/answer-breakdown", icon: BarChart3 },
      { title: "configuration", href: "/admin/quiz/configuration", icon: Settings },
    ],
  },
  {
    title: "online_classes",
    href: "/admin/online-classes",
    icon: Globe,
    pluginRequired: "online_classes",
    subItems: [
      { title: "review_queue", href: "/admin/online-classes", icon: Globe },
      { title: "active_sessions", href: "/admin/online-classes/active", icon: Video },
      { title: "meet", href: "/admin/jitsi-meet", icon: Video },
      { title: "my_rooms", href: "/admin/jitsi-meet/rooms", icon: Settings },
      { title: "configuration", href: "/admin/jitsi-meet/configuration", icon: Settings },
    ],
  },
  {
    title: "speed_reading",
    href: "/admin/speed-reading",
    icon: Gauge,
    subItems: [
      { title: "overview", href: "/admin/speed-reading", icon: LayoutDashboard },
      { title: "manage_texts", href: "/admin/speed-reading/texts", icon: BookOpen },
      { title: "student_sessions", href: "/admin/speed-reading/sessions", icon: Mic },
    ],
  },
  {
    title: "staff_absences",
    href: "/admin/staff-absences",
    icon: CalendarOff,
    subItems: [
      { title: "add_absence", href: "/admin/staff-absences/add-absence", icon: Plus },
      { title: "absences", href: "/admin/staff-absences/absences", icon: CalendarOff },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "cancelled_classes", href: "/admin/staff-absences/cancelled-classes", icon: BookOpen },
      { title: "days_absent_breakdown", href: "/admin/staff-absences/breakdown", icon: BarChart3 },
      { title: "setup", href: "#", icon: Settings, isLabel: true },
      { title: "absence_fields", href: "/admin/staff-absences/fields", icon: Settings },
    ],
  },
  {
    title: "teachers",
    href: "/admin/teachers",
    icon: Users,
    subItems: [
      { title: "all_teachers", href: "/admin/teachers", icon: Users },
      { title: "add_teacher", href: "/admin/teachers/add", icon: Plus },
      { title: "bulk_import", href: "/admin/teachers/bulk-import", icon: Upload },
      { title: "group_assign", href: "/admin/teachers/group-assign", icon: Users },
      { title: "workload", href: "/admin/teachers/workload", icon: ClipboardList },
      { title: "custom_fields", href: "/admin/teachers/custom-fields", icon: Settings },
      { title: "teacher_programs", href: "#", icon: UserCheck, isLabel: true },
      { title: "input_final_grades", href: "/admin/teacher-programs/final-grades", icon: CheckSquare },
      { title: "gradebook", href: "/admin/teacher-programs/gradebook", icon: Award },
      { title: "anomalous_grades", href: "/admin/teacher-programs/anomalous-grades", icon: AlertCircle },
      { title: "take_attendance", href: "/admin/teacher-programs/attendance", icon: CalendarCheck },
      { title: "enter_eligibility", href: "/admin/activities/enter-eligibility", icon: ClipboardCheck },
    ],
  },
  {
    title: "staff",
    href: "/admin/staff",
    icon: Users,
    subItems: [
      { title: "all_staff", href: "/admin/staff", icon: Users },
      { title: "add_staff", href: "/admin/staff/add-staff", icon: Plus },
      { title: "bulk_import", href: "/admin/staff/bulk-import", icon: Upload },
      { title: "group_assign", href: "/admin/staff/group-assign", icon: Users },
      { title: "financial_statements", href: "/admin/staff/financial-statements", icon: FileText },
      { title: "custom_fields", href: "/admin/staff/custom-fields", icon: Settings },
      { title: "settings", href: "/admin/staff/settings", icon: Settings },
    ],
  },
  {
    title: "performance_efficiency",
    href: "/admin/performance",
    icon: BarChart3,
    subItems: [
      { title: "incidents_log", href: "/admin/performance", icon: ClipboardList },
      { title: "catalog", href: "/admin/performance/catalog", icon: Settings },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "category_breakdown", href: "/admin/performance/reports/category-breakdown", icon: BarChart3 },
      { title: "breakdown_over_time", href: "/admin/performance/reports/category-breakdown-time", icon: TrendingUp },
      { title: "breakdown_by_staff_field", href: "/admin/performance/reports/breakdown-staff-field", icon: Users },
      { title: "performance_log", href: "/admin/performance/reports/log", icon: FileText },
    ],
  },

  {
    title: "user_management",
    href: "/admin/signup-links",
    icon: UserPlus,
    subItems: [
      { title: "signup_links", href: "/admin/signup-links", icon: Link2 },
      { title: "pending_approvals", href: "/admin/pending-approvals", icon: UserCheck },
    ],
  },
  {
    title: "parents",
    href: "/admin/parents",
    icon: UserCheck,
    subItems: [
      { title: "parent_info", href: "/admin/parents/parent-info", icon: UserCheck },
      { title: "add_parent", href: "/admin/parents/add-parent", icon: UserCheck },
      { title: "associate_parent", href: "/admin/parents/associate-parent", icon: Users },
      { title: "custom_fields", href: "/admin/parents/custom-fields", icon: Settings },
      { title: "email_parents", href: "#", icon: Mail, isLabel: true },
      { title: "notifications", href: "/admin/email/notifications", icon: Bell },
    ],
  },
  {
    title: "attendance",
    href: "/admin/attendance",
    icon: CalendarCheck,
    subItems: [
      { title: "administration", href: "/admin/attendance/administration", icon: Eye },
      { title: "add_absences", href: "/admin/attendance/add-absences", icon: Plus },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "teacher_completion", href: "/admin/attendance/teacher-completion", icon: CheckSquare },
      { title: "average_daily_attendance", href: "/admin/attendance/average-daily", icon: BarChart3 },
      { title: "attendance_chart", href: "/admin/attendance/chart", icon: BarChart3 },
      { title: "monthly_attendance_sheet", href: "/admin/attendance/monthly-sheet", icon: FileText },
      { title: "utilities", href: "#", icon: Settings, isLabel: true },
      { title: "recalculate_daily_attendance", href: "/admin/attendance/recalculate", icon: RefreshCw },
      { title: "delete_duplicate_attendance", href: "/admin/attendance/delete-duplicates", icon: AlertCircle },
      { title: "setup", href: "#", icon: Settings, isLabel: true },
      { title: "attendance_codes", href: "/admin/attendance/codes", icon: Settings },
    ],
  },
  {
    title: "grades",
    href: "/admin/grades",
    icon: Award,
    subItems: [
      { title: "report_cards", href: "/admin/grades/report-cards", icon: FileText },
      { title: "transcripts", href: "/admin/grades/transcripts", icon: GraduationCap },
      { title: "student_grades", href: "/admin/grades/student-grades", icon: GraduationCap },
      { title: "progress_reports", href: "/admin/grades/progress-reports", icon: ClipboardList },
      { title: "teacher_completion", href: "/admin/grades/teacher-completion", icon: CheckSquare },
      { title: "gradebook_breakdown", href: "/admin/grades/gradebook", icon: BarChart3 },
      { title: "final_grades", href: "/admin/grades/final-grades", icon: CheckSquare },
      { title: "mass_create_assignments", href: "/admin/grades/mass-create-assignments", icon: ClipboardList },
      { title: "setup", href: "#", icon: Settings, isLabel: true },
      { title: "configuration", href: "/admin/grades/configuration", icon: Settings },
      { title: "grading_scales", href: "/admin/grades/grading-scales", icon: Sliders },
      { title: "report_card_comments", href: "/admin/grades/report-card-comments", icon: MessageSquare },
      { title: "comment_codes", href: "/admin/grades/comment-codes", icon: MessageSquare },
      { title: "history_marking_periods", href: "/admin/grades/history-marking-periods", icon: History },
      { title: "historical_grades", href: "/admin/grades/historical-grades", icon: FileText },
      { title: "graduation_paths", href: "/admin/grades/graduation-paths", icon: Award },
      { title: "import_grades", href: "/admin/grades/import-grades", icon: Upload },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "honor_roll", href: "/admin/grades/honor-roll", icon: Award },
      { title: "gpa_class_ranks", href: "/admin/grades/class-ranks", icon: TrendingUp },
      { title: "email_students", href: "#", icon: Mail, isLabel: true },
      { title: "send_report_cards_students", href: "/admin/grades/email-students", icon: Mail },
      { title: "email_parents", href: "#", icon: Mail, isLabel: true },
      { title: "send_report_cards_parents", href: "/admin/grades/email-parents", icon: Mail },
    ],
  },
  {
    title: "jahbadh_grades",
    href: "/admin/jahbadh-grades",
    icon: ClipboardCheck,
    pluginRequired: "jahbadh_grades",
    subItems: [
      { title: "jahbadh_class_home", href: "/admin/jahbadh-grades", icon: ClipboardCheck },
      { title: "jahbadh_monthly_log", href: "/admin/jahbadh-grades/monthly", icon: CalendarDays },
      { title: "jahbadh_quiz_grading", href: "/admin/jahbadh-grades/quiz-grading", icon: ScanLine },
      { title: "jahbadh_report_cards", href: "/admin/jahbadh-grades/report-cards", icon: FileText },
      { title: "jahbadh_activities", href: "/admin/jahbadh-grades/activities", icon: Palette },
      { title: "jahbadh_official", href: "/admin/jahbadh-grades/official", icon: FileText },
      { title: "jahbadh_monthly_cards", href: "/admin/jahbadh-grades/monthly-cards", icon: CalendarDays },
      { title: "jahbadh_marking_sheets", href: "/admin/jahbadh-grades/marking-sheets", icon: ClipboardList },
      { title: "jahbadh_infographics", href: "/admin/jahbadh-grades/infographics", icon: PieChart },
      { title: "jahbadh_daily_attendance", href: "/admin/jahbadh-grades/daily-attendance", icon: CalendarCheck2 },
      { title: "jahbadh_import_names", href: "/admin/jahbadh-grades/import", icon: FileInput },
      { title: "jahbadh_rollover", href: "/admin/jahbadh-grades/rollover", icon: GraduationCap },
      { title: "jahbadh_insight_hub", href: "/admin/jahbadh-grades/insight", icon: BarChart3 },
      { title: "jahbadh_workflow", href: "/admin/jahbadh-grades/workflow", icon: ClipboardCheck },
      { title: "jahbadh_entry_progress", href: "/admin/jahbadh-grades/entry-progress", icon: ClipboardList },
      { title: "jahbadh_entry_audit", href: "/admin/jahbadh-grades/entry-audit", icon: ShieldCheck },
      { title: "jahbadh_principal_dashboard", href: "/admin/jahbadh-grades/principal-dashboard", icon: BarChart3 },
      { title: "jahbadh_insight_settings", href: "/admin/jahbadh-grades/insight-settings", icon: Settings },
      { title: "jahbadh_analytics", href: "#", icon: BarChart3, isLabel: true },
      { title: "jahbadh_dashboard", href: "/admin/jahbadh-grades/dashboard", icon: BarChart3 },
      { title: "jahbadh_early_warning", href: "/admin/jahbadh-grades/early-warning", icon: AlertCircle },
      { title: "jahbadh_test_analysis", href: "/admin/jahbadh-grades/test-analysis", icon: ClipboardList },
      { title: "jahbadh_rubrics", href: "/admin/jahbadh-grades/rubrics", icon: Sliders },
      { title: "jahbadh_ideas", href: "/admin/jahbadh-grades/ideas", icon: BookOpen },
      { title: "jahbadh_exam_control", href: "/admin/exam-control", icon: ShieldCheck },
      { title: "jahbadh_exam_timer", href: "/admin/exam-timer", icon: Timer },
      { title: "jahbadh_distribution", href: "/admin/jahbadh-grades/distribution", icon: BookMarked },
      { title: "jahbadh_setup", href: "/admin/jahbadh-grades/setup", icon: Settings },
    ],
  },
  {
    title: "student_billing",
    href: "/admin/fees",
    icon: CreditCard,
    subItems: [
      { title: "dashboard", href: "/admin/fees", icon: LayoutDashboard },
      { title: "payments", href: "/admin/fees/payments", icon: Receipt },
      { title: "generate_fees", href: "/admin/fees/generate", icon: FileText },
      { title: "fee_overrides", href: "/admin/fees/overrides", icon: Sliders },
      { title: "student_balances", href: "/admin/fees/student-balances", icon: Users },
      { title: "fee_structures", href: "/admin/fees/structures", icon: Layers },
      { title: "fee_categories", href: "/admin/fees/fee-categories", icon: FolderOpen },
      { title: "print_invoices", href: "/admin/fees/print-invoices", icon: FileText },
      { title: "print_receipts", href: "/admin/fees/print-receipts", icon: Receipt },
      { title: "daily_transactions", href: "/admin/billing-elements/daily-transactions", icon: Receipt },
      { title: "settings", href: "/admin/fees/settings", icon: Settings },
      { title: "email_students", href: "#", icon: Mail, isLabel: true },
      { title: "send_balances_students", href: "/admin/fees/email-students", icon: Mail },
      { title: "email_parents", href: "#", icon: Mail, isLabel: true },
      { title: "send_balances_parents", href: "/admin/fees/email-parents", icon: Mail },
    ],
  },
  {
    title: "billing_elements",
    href: "/admin/billing-elements",
    icon: ShoppingBag,
    subItems: [
      { title: "elements", href: "/admin/billing-elements", icon: Package },
      { title: "mass_assign", href: "/admin/billing-elements/mass-assign", icon: Users },
      { title: "student_elements", href: "/admin/billing-elements/student-elements", icon: UserCheck },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "category_breakdown", href: "/admin/billing-elements/category-breakdown", icon: BarChart3 },
    ],
  },
  {
    title: "salary",
    href: "/admin/salary",
    icon: DollarSign,
    subItems: [
      { title: "dashboard", href: "/admin/salary", icon: LayoutDashboard },
      { title: "generate_salaries", href: "/admin/salary/generate", icon: FileText },
      { title: "advances", href: "/admin/salary/advances", icon: CreditCard },
      { title: "settings", href: "/admin/salary/settings", icon: Settings },
    ],
  },
  {
    title: "accounting",
    href: "/admin/accounting/incomes",
    icon: Calculator,
    subItems: [
      { title: "incomes", href: "/admin/accounting/incomes", icon: TrendingUp },
      { title: "expenses", href: "/admin/accounting/expenses", icon: TrendingDown },
      { title: "staff_payments", href: "/admin/accounting/staff-payments", icon: Receipt },
      { title: "teacher_hours", href: "/admin/accounting/teacher-hours", icon: Clock },
      { title: "payees", href: "/admin/accounting/payees", icon: Users },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "daily_transactions", href: "/admin/accounting/daily-transactions", icon: FileText },
      { title: "staff_balances", href: "/admin/accounting/staff-balances", icon: Users },
      { title: "category_rollup", href: "/admin/accounting/reports", icon: BarChart3 },
      { title: "setup", href: "#", icon: Settings, isLabel: true },
      { title: "categories", href: "/admin/accounting/categories", icon: Layers },
    ],
  },
  {
    title: "library",
    href: "/admin/library",
    icon: Library,
    subItems: [
      { title: "overview", href: "/admin/library", icon: BookOpen },
      { title: "books", href: "/admin/library/books", icon: BookOpen },
      { title: "e_library", href: "/admin/library/e-library", icon: BookMarked },
      { title: "loan_directory", href: "/admin/library/loans", icon: ClipboardList },
      { title: "fines", href: "/admin/library/fines", icon: DollarSign },
      { title: "textbooks", href: "#", icon: Table2, isLabel: true },
      { title: "textbooks_overview", href: "/admin/textbooks", icon: BookOpen },
      { title: "textbooks_matrix", href: "/admin/textbooks/matrix", icon: Table2 },
      { title: "textbooks_dashboard", href: "/admin/textbooks/dashboard", icon: Gauge },
      { title: "textbooks_return_mode", href: "/admin/textbooks/return-mode", icon: RotateCcw },
      { title: "setup", href: "#", icon: Settings, isLabel: true },
      { title: "document_categories", href: "/admin/library/categories", icon: FolderOpen },
      { title: "document_fields", href: "/admin/library/document-fields", icon: Sliders },
    ],
  },
  {
    title: "my_worksheet",
    href: "/admin/qirtasi/worksheets",
    icon: FormWorksheetIcon,
    pluginRequired: "qirtasi",
    subItems: [
      { title: "my_worksheet", href: "/admin/qirtasi/worksheets", icon: FormWorksheetIcon },
      { title: "qirtasi_curriculum", href: "/admin/qirtasi/curriculum", icon: Settings },
    ],
  },
  {
    title: "reports",
    href: "/admin/reports/calculations",
    icon: BarChart3,
    subItems: [
      { title: "calculations", href: "/admin/reports/calculations", icon: Calculator },
      { title: "calculation_reports", href: "/admin/reports/calculation-reports", icon: FileText },
    ],
  },
  {
    title: "entry_exit",
    href: "/admin/entry-exit",
    icon: DoorOpen,
    subItems: [
      { title: "dashboard", href: "/admin/entry-exit", icon: LayoutDashboard },
      { title: "add_records", href: "/admin/entry-exit/add-records", icon: UserPlus },
      { title: "records", href: "/admin/entry-exit/report", icon: ClipboardList },
      { title: "checkpoints", href: "/admin/entry-exit/checkpoints", icon: Building2 },
      { title: "evening_leaves", href: "/admin/entry-exit/evening-leaves", icon: Clock },
      { title: "mass_evening_leaves", href: "/admin/entry-exit/mass-evening-leaves", icon: CalendarPlus },
      { title: "packages", href: "/admin/entry-exit/packages", icon: FileText },
      { title: "automatic_records", href: "/admin/entry-exit/automatic-records", icon: ClipboardCheck },
      { title: "exceptions", href: "/admin/entry-exit/exceptions", icon: ShieldX },
      { title: "add_exceptions", href: "/admin/entry-exit/add-exceptions", icon: ShieldPlus },
      { title: "take_attendance", href: "/admin/entry-exit/take-attendance", icon: UserCheck },
    ],
  },
  {
    title: "hostel",
    href: "/admin/hostel",
    icon: BedDouble,
    subItems: [
      { title: "dashboard", href: "/admin/hostel", icon: LayoutDashboard },
      { title: "buildings", href: "/admin/hostel/buildings", icon: Building2 },
      { title: "rooms", href: "/admin/hostel/rooms", icon: DoorOpen },
      { title: "assignments", href: "/admin/hostel/assignments", icon: Users },
      { title: "visits", href: "/admin/hostel/visits", icon: Eye },
      { title: "fees", href: "/admin/hostel/fees", icon: DollarSign },
      { title: "room_fields", href: "/admin/hostel/fields", icon: Settings },
      { title: "configuration", href: "/admin/hostel/settings", icon: Settings },
    ],
  },
  {
    title: "resources",
    href: "/admin/resources/links",
    icon: FolderOpen,
    subItems: [
      { title: "resources", href: "/admin/resources/links", icon: Link2 },
      { title: "dashboards", href: "/admin/resources/dashboards", icon: LayoutDashboard },
      { title: "school_inventory", href: "/admin/resources/school-inventory", icon: Package },
      { title: "inventory_snapshots", href: "/admin/resources/inventory-snapshots", icon: Camera },
      { title: "physics_labs", href: "/admin/physics-labs", icon: FlaskConical },
      { title: "physics_virtual_labs", href: "/admin/resources/physics-virtual-labs", icon: Globe },
      { title: "chemistry_virtual_labs", href: "/admin/resources/chemistry-virtual-labs", icon: FlaskConical },
      { title: "virtual_labs", href: "/admin/resources/virtual-labs", icon: FlaskConical },
      { title: "periodic_table", href: "/admin/resources/jperiod", icon: Table2 },
      { title: "circuit_simulator", href: "/admin/resources/circuit-simulator", icon: CircuitBoard },
      { title: "calculators_arena", href: "/admin/resources/calculators-arena", icon: Gamepad2 },
      { title: "interactive_geometry", href: "/admin/resources/interactive-geometry", icon: Compass },
      { title: "mental_math", href: "/admin/resources/mental-math", icon: AbacusIcon },
      { title: "arabic_fluency", href: "/admin/resources/arabic-fluency", icon: Languages },
      { title: "anatomy_3d", href: "/admin/resources/anatomy-3d", icon: Dna },
      { title: "qaida_al_jahabidha", href: "/admin/resources/qaida", icon: FileText },
    ],
  },
  {
    title: "training",
    href: "/admin/training",
    icon: ClipboardList,
    subItems: [
      { title: "all_sessions", href: "/admin/training", icon: LayoutDashboard },
      { title: "new_session", href: "/admin/training/create", icon: Plus },
    ],
  },
  {
    title: "messaging",
    href: "/admin/messaging",
    icon: Send,
    subItems: [
      { title: "inbox", href: "/admin/messaging", icon: Send },
      { title: "write", href: "/admin/messaging/write", icon: Mail },
      { title: "teacher_messaging_permissions", href: "/admin/settings/teacher-messaging", icon: Settings },
    ],
  },
  {
    title: "vault",
    href: "/admin/vault",
    icon: Lock,
    pluginRequired: "vault",
  },
  {
    title: "hifzi",
    href: "/admin/hifzi",
    icon: SchoolKhalwaIcon,
    pluginRequired: "hifzi",
    subItems: [
      { title: "circles", href: "/admin/hifzi/circles", icon: Users },
      { title: "students", href: "/admin/hifzi/students", icon: UserCheck },
      { title: "curriculum", href: "/admin/hifzi/curriculum", icon: GraduationCap },
      { title: "quran", href: "/admin/hifzi/quran", icon: BookOpen },
      { title: "gradebook", href: "/admin/hifzi/gradebook", icon: Award },
      { title: "compliance", href: "/admin/hifzi/compliance", icon: TrendingUp },
      { title: "plans", href: "/admin/hifzi/plans", icon: Calendar },
      { title: "attendance", href: "/admin/hifzi/attendance", icon: CalendarCheck },
      { title: "reports", href: "/admin/hifzi/reports", icon: BarChart3 },
      { title: "settings", href: "/admin/hifzi/settings", icon: Settings },
    ],
  },
  {
    title: "miqat",
    href: "/admin/miqat/dashboard",
    icon: ScanLine,
    pluginRequired: "miqat",
    subItems: [
      { title: "dashboard", href: "/admin/miqat/dashboard", icon: LayoutDashboard },
      { title: "devices", href: "/admin/miqat/devices", icon: Smartphone },
      { title: "cards", href: "/admin/miqat/cards", icon: CreditCard },
      { title: "permissions", href: "/admin/miqat/permissions", icon: ClipboardCheck },
      { title: "reports", href: "/admin/miqat/reports", icon: BarChart3 },
      { title: "settings", href: "/admin/miqat/settings", icon: Settings },
    ],
  },
  {
    title: "weather_alerts",
    href: "/admin/weather-alerts/dashboard",
    icon: CloudLightning,
    pluginRequired: "weather_alerts",
    subItems: [
      { title: "pending_alerts", href: "/admin/weather-alerts/dashboard", icon: LayoutDashboard },
      { title: "settings", href: "/admin/weather-alerts/settings", icon: Settings },
    ],
  },
  {
    title: "hadith_forty",
    href: "/admin/resources/hadith-forty",
    icon: BookOpen,
    pluginRequired: "hadith_forty",
    subItems: [
      { title: "hadiths", href: "/admin/resources/hadith-forty", icon: BookOpen },
      { title: "class_progress", href: "/admin/resources/hadith-forty/class", icon: Users },
    ],
  },
  {
    title: "grievances",
    href: "/admin/grievances",
    icon: MessageSquareWarning,
    pluginRequired: "grievance_portal",
    subItems: [
      { title: "all_complaints", href: "/admin/grievances", icon: MessageSquareWarning },
      { title: "submit_complaint", href: "/admin/grievances/submit", icon: Plus },
      { title: "dashboard", href: "/admin/grievances/dashboard", icon: Gauge },
      { title: "reports", href: "/admin/grievances/reports", icon: BarChart3 },
      { title: "categories", href: "/admin/grievances/categories", icon: FolderOpen },
      { title: "settings", href: "/admin/grievances/settings", icon: Settings },
    ],
  },
  {
    // Educational Inspection & Quality Assurance module — Phase 0 (role/access
    // foundation) only exposes campus assignment management so far; visit
    // scheduling, observations, reports, appeals and the community hub get
    // their own subItems here as each later phase ships.
    title: "inspections",
    href: "/admin/inspections/assignments",
    icon: ClipboardCheck,
    subItems: [
      { title: "dashboard", href: "/admin/inspections/dashboard", icon: Gauge },
      { title: "assignments", href: "/admin/inspections/assignments", icon: UserPlus },
      { title: "visits", href: "/admin/inspections/visits", icon: CalendarPlus },
      { title: "rubrics", href: "/admin/inspections/rubrics", icon: ClipboardList },
      { title: "training", href: "/admin/inspections/training-prescriptions", icon: GraduationCap },
      { title: "reports", href: "/admin/inspections/reports", icon: FileText },
      { title: "appeals", href: "/admin/inspections/appeals", icon: MessageSquareWarning },
    ],
  },
  {
    // Al-Fina' module — reports, appeals, and the dashboard get their own
    // subItems here as each later phase ships.
    title: "fina",
    href: "/admin/fina/wall",
    icon: Camera,
    subItems: [
      { title: "fina_wall", href: "/admin/fina/wall", icon: Camera },
      { title: "fina_compose", href: "/admin/fina/compose", icon: Megaphone },
      { title: "media", href: "/admin/fina/media", icon: Camera },
      { title: "fina_albums", href: "/admin/fina/albums", icon: FolderOpen },
      { title: "fina_approvals", href: "/admin/fina/approvals", icon: ClipboardCheck },
      { title: "fina_groups", href: "/admin/fina/groups", icon: Users },
      { title: "fina_events", href: "/admin/fina/events", icon: Calendar },
      { title: "fina_threads", href: "/admin/fina/threads", icon: MessageSquare },
      { title: "fina_notifications", href: "/admin/fina/notifications", icon: Bell },
      { title: "fina_audit", href: "/admin/fina/audit", icon: ClipboardCheck },
      { title: "fina_reports", href: "/admin/fina/reports", icon: FileText },
    ],
  },
  {
    title: "settings",
    href: "/admin/settings",
    icon: Settings,
    subItems: [
      { title: "general", href: "/admin/settings", icon: Settings },
      { title: "campuses", href: "/admin/settings/campuses", icon: Building2 },
      { title: "sidebar_theme", href: "/admin/settings/sidebar-theme", icon: Paintbrush },
      { title: "academic_years", href: "/admin/settings/academic-years", icon: Calendar },
      { title: "services", href: "/admin/settings/services", icon: Settings },
      { title: "user_agreements", href: "/admin/settings/user-agreements", icon: FileText },
      { title: "user_profiles", href: "/admin/settings/user-profiles", icon: ShieldCheck },
      { title: "id_card_designer", href: "/admin/id-card", icon: CreditCard },
      { title: "push_notifications", href: "/admin/settings/push-notifications", icon: Bell },
      // email_reminders, email_smtp, public_pages are injected by their plugins — see config/plugins.ts
      { title: "profile", href: "/admin/profile", icon: UserCircle },
    ],
  },
];

// Teacher Menu Items
const teacherMenuItems: SidebarMenuItem[] = [
  { title: "dashboard", href: "/teacher/dashboard", icon: LayoutDashboard },
  {
    title: "school",
    href: "/teacher/school-information",
    icon: School,
    subItems: [
      { title: "school_information", href: "/teacher/school-information", icon: Building2 },
      { title: "calendar", href: "/teacher/events", icon: Calendar },
      { title: "marking_periods", href: "/teacher/marking-periods", icon: Layers },
      { title: "periods", href: "/teacher/periods", icon: Clock },
    ],
  },
  {
    title: "students",
    href: "/teacher/students",
    icon: GraduationCap,
    subItems: [
      { title: "student_info", href: "/teacher/students", icon: GraduationCap },
      { title: "associated_parents", href: "/teacher/students/associated-parents", icon: UserCheck },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "advanced_report", href: "/teacher/students/advanced-report", icon: FileText },
      { title: "print_student_labels", href: "/teacher/students/student-labels", icon: FileText },
      { title: "print_letters", href: "/teacher/students/print-letters", icon: FileText },
    ],
  },
  {
    title: "scheduling",
    href: "/teacher/scheduling/schedule",
    icon: CalendarCheck,
    subItems: [
      { title: "schedule", href: "/teacher/scheduling/schedule", icon: CalendarCheck },
      { title: "courses", href: "/teacher/scheduling/courses", icon: Layers },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "print_schedules", href: "/teacher/scheduling/print-schedules", icon: FileText },
      { title: "print_class_pictures", href: "/teacher/scheduling/print-class-pictures", icon: Camera },
    ],
  },
  {
    title: "grades",
    href: "/teacher/grades",
    icon: Award,
    subItems: [
      { title: "input_final_grades", href: "/teacher/grades/input-final-grades", icon: CheckSquare },
      { title: "report_cards", href: "/teacher/grades/report-cards", icon: FileText },
      { title: "gradebook", href: "#", icon: BookOpen, isLabel: true },
      { title: "gradebook", href: "/teacher/grades/gradebook", icon: Award },
      { title: "jahbadh_class_home", href: "/teacher/jahbadh-grades", icon: ClipboardCheck, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_monthly_log", href: "/teacher/jahbadh-grades/monthly", icon: CalendarDays, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_quiz_grading", href: "/teacher/jahbadh-grades/quiz-grading", icon: ScanLine, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_report_cards", href: "/teacher/jahbadh-grades/report-cards", icon: FileText, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_activities", href: "/teacher/jahbadh-grades/activities", icon: Palette, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_official", href: "/teacher/jahbadh-grades/official", icon: FileText, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_monthly_cards", href: "/teacher/jahbadh-grades/monthly-cards", icon: CalendarDays, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_marking_sheets", href: "/teacher/jahbadh-grades/marking-sheets", icon: ClipboardList, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_infographics", href: "/teacher/jahbadh-grades/infographics", icon: PieChart, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_daily_attendance", href: "/teacher/jahbadh-grades/daily-attendance", icon: CalendarCheck2, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_insight_hub", href: "/teacher/jahbadh-grades/insight", icon: BarChart3, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_workflow", href: "/teacher/jahbadh-grades/workflow", icon: ClipboardCheck, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_entry_progress", href: "/teacher/jahbadh-grades/entry-progress", icon: ClipboardList, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_entry_audit", href: "/teacher/jahbadh-grades/entry-audit", icon: ShieldCheck, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_dashboard", href: "/teacher/jahbadh-grades/dashboard", icon: BarChart3, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_early_warning", href: "/teacher/jahbadh-grades/early-warning", icon: AlertCircle, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_test_analysis", href: "/teacher/jahbadh-grades/test-analysis", icon: ClipboardList, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_rubrics", href: "/teacher/jahbadh-grades/rubrics", icon: Sliders, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_ideas", href: "/teacher/jahbadh-grades/ideas", icon: BookOpen, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_distribution", href: "/teacher/jahbadh-grades/distribution", icon: BookMarked, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_exam_control", href: "/teacher/exam-control", icon: ShieldCheck, pluginRequired: "jahbadh_grades" },
      { title: "jahbadh_exam_timer", href: "/teacher/exam-timer", icon: Timer, pluginRequired: "jahbadh_grades" },
      { title: "assignments", href: "/teacher/grades/assignments", icon: ClipboardList },
      { title: "exam_builder", href: "/teacher/exams/builder", icon: FileText },
      { title: "anomalous_grades", href: "/teacher/grades/anomalous-grades", icon: AlertCircle },
      { title: "progress_reports", href: "/teacher/grades/progress-reports", icon: ClipboardList },
      { title: "grade_breakdown", href: "/teacher/grades/gradebook-breakdown", icon: BarChart3 },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "student_grades", href: "/teacher/grades/student-grades", icon: GraduationCap },
      { title: "final_grades", href: "/teacher/grades/final-grades", icon: CheckSquare },
      { title: "gpa_class_rank_list", href: "/teacher/grades/gpa-rank-list", icon: TrendingUp },
      { title: "setup", href: "#", icon: Settings, isLabel: true },
      { title: "configuration", href: "/teacher/grades/configuration", icon: Settings },
      { title: "grading_scales", href: "/teacher/grades/grading-scales", icon: Sliders },
      { title: "report_card_comments", href: "/teacher/grades/report-card-comments", icon: MessageSquare },
      { title: "comment_codes", href: "/teacher/grades/comment-codes", icon: MessageSquare },
    ],
  },
  {
    title: "attendance",
    href: "/teacher/attendance",
    icon: CalendarCheck,
    subItems: [
      { title: "take_attendance", href: "/teacher/attendance/take-attendance", icon: UserCheck },
      { title: "attendance_chart", href: "/teacher/attendance/daily-summary", icon: BarChart3 },
    ],
  },
  {
    title: "activities",
    href: "/teacher/activities",
    icon: Star,
    subItems: [
      { title: "enter_eligibility", href: "/teacher/activities/eligibility", icon: Star },
    ],
  },
  {
    title: "discipline",
    href: "/teacher/discipline",
    icon: AlertCircle,
    subItems: [
      { title: "add_referral", href: "/teacher/discipline/add-referral", icon: Plus },
      { title: "referrals", href: "/teacher/discipline/referrals", icon: ClipboardList },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "category_breakdown", href: "/teacher/discipline/reports/category-breakdown", icon: BarChart3 },
      { title: "breakdown_over_time", href: "/teacher/discipline/reports/category-breakdown-time", icon: TrendingUp },
      { title: "breakdown_by_student_field", href: "/teacher/discipline/reports/breakdown-student-field", icon: Users },
      { title: "discipline_log", href: "/teacher/discipline/reports/log", icon: FileText },
    ],
  },
  {
    title: "performance_efficiency",
    href: "/teacher/performance",
    icon: BarChart3,
  },
  {
    title: "accounting",
    href: "/teacher/accounting",
    icon: DollarSign,
    subItems: [
      { title: "staff_payroll", href: "#", icon: DollarSign, isLabel: true },
      { title: "salaries", href: "/teacher/accounting/salaries", icon: DollarSign },
      { title: "staff_payments", href: "/teacher/accounting/staff-payments", icon: DollarSign },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "print_statements", href: "/teacher/accounting/print-statements", icon: FileText },
    ],
  },
  {
    title: "resources",
    href: "/teacher/learning-resources",
    icon: FolderOpen,
    subItems: [
      { title: "resources", href: "/teacher/resources", icon: Link2 },
      { title: "learning_resources", href: "/teacher/learning-resources", icon: Upload },
      { title: "class_reports", href: "/teacher/reports", icon: BarChart3 },
      { title: "physics_virtual_labs", href: "/teacher/resources/physics-virtual-labs", icon: Globe },
      { title: "chemistry_virtual_labs", href: "/teacher/resources/chemistry-virtual-labs", icon: FlaskConical },
      { title: "virtual_labs", href: "/teacher/resources/virtual-labs", icon: FlaskConical },
      { title: "periodic_table", href: "/teacher/resources/jperiod", icon: Table2 },
      { title: "circuit_simulator", href: "/teacher/resources/circuit-simulator", icon: CircuitBoard },
      { title: "calculators_arena", href: "/teacher/resources/calculators-arena", icon: Gamepad2 },
      { title: "interactive_geometry", href: "/teacher/resources/interactive-geometry", icon: Compass },
      { title: "mental_math", href: "/teacher/resources/mental-math", icon: AbacusIcon },
      { title: "my_worksheet", href: "/teacher/qirtasi/worksheets", icon: FormWorksheetIcon, pluginRequired: "qirtasi" },
      { title: "arabic_fluency", href: "/teacher/resources/arabic-fluency", icon: Languages },
      { title: "anatomy_3d", href: "/teacher/resources/anatomy-3d", icon: Dna },
      { title: "qaida_al_jahabidha", href: "/teacher/resources/qaida", icon: FileText },
    ],
  },
  {
    title: "portal",
    href: "/teacher/portal/notes",
    icon: Megaphone,
    subItems: [
      { title: "announcements", href: "/teacher/portal/notes", icon: FileText },
      { title: "polls", href: "/teacher/portal/polls", icon: BarChart3 },
    ],
  },
  {
    title: "academic_management",
    href: "/teacher/timetable",
    icon: Clock,
    subItems: [
      { title: "my_timetable", href: "/teacher/timetable", icon: Clock },
      { title: "subjects", href: "/teacher/subjects", icon: BookOpen },
      { title: "class_diary", href: "/teacher/class-diary", icon: ClipboardList },
      { title: "lesson_plan_add", href: "/teacher/lesson-plans", icon: BookOpen },
      { title: "lesson_plan_read", href: "/teacher/lesson-plan-read", icon: Eye },
    ],
  },
  {
    title: "student_learning",
    href: "/teacher/assignments",
    icon: ClipboardList,
    subItems: [
      { title: "assignments", href: "/teacher/assignments", icon: ClipboardList },
      { title: "submissions", href: "/teacher/submissions", icon: CheckSquare },
      { title: "exams_grading", href: "/teacher/exams", icon: Award },
      { title: "quizzes", href: "/teacher/quiz", icon: HelpCircle },
    ],
  },
  {
    title: "online_classes",
    href: "/teacher/online-classes",
    icon: Globe,
    pluginRequired: "online_classes",
    subItems: [
      { title: "meet", href: "/teacher/jitsi-meet", icon: Video },
      { title: "my_rooms", href: "/teacher/jitsi-meet/rooms", icon: Settings },
    ],
  },
  {
    title: "inspections",
    href: "/teacher/inspections",
    icon: ClipboardCheck,
    subItems: [
      { title: "visits", href: "/teacher/inspections", icon: CalendarPlus },
      { title: "training", href: "/teacher/inspections/training", icon: GraduationCap },
      { title: "reports", href: "/teacher/inspections/reports", icon: FileText },
      { title: "appeals", href: "/teacher/inspections/appeals", icon: MessageSquareWarning },
      { title: "community", href: "/teacher/inspections/community", icon: MessageSquare },
    ],
  },
  {
    // Al-Fina' module — see the matching comment on adminMenuItems's "fina" entry.
    title: "fina",
    href: "/teacher/fina/wall",
    icon: Camera,
    subItems: [
      { title: "fina_wall", href: "/teacher/fina/wall", icon: Camera },
      { title: "fina_compose", href: "/teacher/fina/compose", icon: Megaphone },
      { title: "fina_my_posts", href: "/teacher/fina/my-posts", icon: ClipboardList },
      { title: "media", href: "/teacher/fina/media", icon: Camera },
      { title: "fina_albums", href: "/teacher/fina/albums", icon: FolderOpen },
      { title: "fina_groups", href: "/teacher/fina/groups", icon: Users },
      { title: "fina_events", href: "/teacher/fina/events", icon: Calendar },
      { title: "fina_threads", href: "/teacher/fina/threads", icon: MessageSquare },
    ],
  },
  {
    title: "messaging",
    href: "/teacher/messaging",
    icon: Send,
    subItems: [
      { title: "inbox", href: "/teacher/messaging", icon: Send },
      { title: "write", href: "/teacher/messaging/write", icon: Mail },
    ],
  },
  {
    title: "hifzi",
    href: "/teacher/hifzi",
    icon: SchoolKhalwaIcon,
    pluginRequired: "hifzi",
    subItems: [
      { title: "recite", href: "/teacher/hifzi/recite", icon: Mic },
      { title: "quran", href: "/teacher/hifzi/quran", icon: BookOpen },
      { title: "attendance", href: "/teacher/hifzi/attendance", icon: CalendarCheck },
      { title: "plans", href: "/teacher/hifzi/plans", icon: Calendar },
    ],
  },
  {
    title: "hadith_forty",
    href: "/teacher/resources/hadith-forty",
    icon: BookOpen,
    pluginRequired: "hadith_forty",
    subItems: [
      { title: "hadiths", href: "/teacher/resources/hadith-forty", icon: BookOpen },
      { title: "class_progress", href: "/teacher/resources/hadith-forty/class", icon: Users },
    ],
  },
  {
    title: "grievances",
    href: "/teacher/grievances",
    icon: MessageSquareWarning,
    pluginRequired: "grievance_portal",
    subItems: [
      { title: "my_complaints", href: "/teacher/grievances", icon: MessageSquareWarning },
      { title: "submit_complaint", href: "/teacher/grievances/submit", icon: Plus },
    ],
  },
  { title: "id_card", href: "/teacher/id-card", icon: CreditCard },
  { title: "agreement", href: "/teacher/agreement", icon: FileText },
  { title: "settings", href: "/teacher/settings", icon: Settings },
];

// Student Menu Items
const studentMenuItems: SidebarMenuItem[] = [
  { title: "dashboard", href: "/student/dashboard", icon: LayoutDashboard },
  { title: "fina_wall", href: "/student/fina/wall", icon: Camera },
  { title: "fina_groups", href: "/student/fina/groups", icon: Users },
  { title: "fina_events", href: "/student/fina/events", icon: Calendar },
  {
    title: "school",
    href: "/student/school-information",
    icon: School,
    subItems: [
      { title: "school_information", href: "/student/school-information", icon: Building2 },
      { title: "calendar", href: "/student/events", icon: Calendar },
      { title: "marking_periods", href: "/student/marking-periods", icon: Layers },
    ],
  },
  {
    title: "portal",
    href: "/student/portal/notes",
    icon: Megaphone,
    subItems: [
      { title: "announcements", href: "/student/portal/notes", icon: FileText },
      { title: "polls", href: "/student/portal/polls", icon: BarChart3 },
    ],
  },
  { title: "students", href: "/student/students", icon: UserCheck },
  {
    title: "scheduling",
    href: "/student/scheduling/schedule",
    icon: CalendarCheck,
    subItems: [
      { title: "schedule", href: "/student/scheduling/schedule", icon: CalendarCheck },
      { title: "student_requests", href: "/student/scheduling/student-requests", icon: ClipboardList },
      { title: "courses", href: "/student/scheduling/courses", icon: BookOpen },
      { title: "lesson_plans", href: "#", icon: BookOpen, isLabel: true },
      { title: "lesson_plan_read", href: "/student/scheduling/lesson-plan-read", icon: Eye },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "print_schedules", href: "/student/scheduling/print-schedules", icon: FileText },
      { title: "class_pictures", href: "/student/scheduling/print-class-pictures", icon: Camera },
    ],
  },
  {
    title: "grades",
    href: "/student/grades/student-grades",
    icon: Award,
    subItems: [
      { title: "gradebook_grades", href: "/student/grades/student-grades", icon: Award },
      { title: "assignments", href: "/student/assignments", icon: ClipboardList },
      { title: "quizzes", href: "/student/quizzes", icon: HelpCircle },
      { title: "final_grades", href: "/student/grades/final-grades", icon: CheckSquare },
      { title: "jahbadh_report_cards", href: "/student/jahbadh-report-cards", icon: FileText, pluginRequired: "jahbadh_grades" },
      { title: "report_cards", href: "/student/grades/report-cards", icon: FileText },
      { title: "progress_reports", href: "/student/grades/progress-reports", icon: ClipboardList },
      { title: "transcripts", href: "/student/grades/transcripts", icon: GraduationCap },
      { title: "gpa_class_rank_list", href: "/student/grades/gpa-rank-list", icon: TrendingUp },
    ],
  },
  {
    title: "attendance",
    href: "/student/attendance",
    icon: CalendarCheck,
    subItems: [
      { title: "daily_summary", href: "/student/attendance", icon: CalendarCheck },
    ],
  },
  {
    title: "student_billing",
    href: "/student/billing/fees",
    icon: Receipt,
    subItems: [
      { title: "fees", href: "/student/billing/fees", icon: Receipt },
      { title: "payment_timeline", href: "/student/billing/timeline", icon: Calendar },
      { title: "payments", href: "/student/billing/payments", icon: CreditCard },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "daily_transactions", href: "/student/billing/daily-transactions", icon: DollarSign },
      { title: "print_statements", href: "/student/billing/print-statements", icon: FileText },
    ],
  },
  {
    title: "discipline",
    href: "/student/discipline",
    icon: AlertCircle,
    subItems: [
      { title: "referrals", href: "/student/discipline", icon: ClipboardList },
    ],
  },
  { title: "activities", href: "/student/activities", icon: Star },
  {
    title: "speed_reading",
    href: "/student/speed-reading",
    icon: Gauge,
    subItems: [
      { title: "leaderboard", href: "/student/speed-reading", icon: LayoutDashboard },
      { title: "my_history", href: "/student/speed-reading/history", icon: History },
    ],
  },
  {
    title: "library",
    href: "/student/library",
    icon: Library,
    subItems: [
      { title: "my_loans", href: "/student/library", icon: BookOpen },
      { title: "e_library", href: "/student/e-library", icon: BookOpen },
    ],
  },
  { title: "hostel", href: "/student/hostel", icon: BedDouble },
  {
    title: "resources",
    href: "/student/learning-resources",
    icon: FolderOpen,
    subItems: [
      { title: "resources", href: "/student/resources", icon: Link2 },
      { title: "learning_resources", href: "/student/learning-resources", icon: Upload },
      { title: "syllabus", href: "/student/syllabus", icon: BookOpen },
      { title: "learning_materials", href: "/student/materials", icon: Library },
      { title: "premium_resources", href: "#", icon: Star, isLabel: true },
      { title: "physics_virtual_labs", href: "/student/resources/physics-virtual-labs", icon: Globe },
      { title: "physics_labs", href: "/student/resources/physics-labs", icon: FlaskConical },
      { title: "virtual_labs", href: "/student/resources/virtual-labs", icon: FlaskConical },
      { title: "periodic_table", href: "/student/resources/jperiod", icon: Table2 },
      { title: "circuit_simulator", href: "/student/resources/circuit-simulator", icon: CircuitBoard },
      { title: "calculators_arena", href: "/student/resources/calculators-arena", icon: Gamepad2 },
      { title: "interactive_geometry", href: "/student/resources/interactive-geometry", icon: Compass },
      { title: "mental_math", href: "/student/resources/mental-math", icon: AbacusIcon },
      { title: "my_worksheet", href: "/student/qirtasi/worksheets", icon: FormWorksheetIcon, pluginRequired: "qirtasi" },
      { title: "arabic_fluency", href: "/student/resources/arabic-fluency", icon: Languages },
      { title: "anatomy_3d", href: "/student/resources/anatomy-3d", icon: Dna },
      { title: "qaida_al_jahabidha", href: "/student/resources/qaida", icon: FileText },
    ],
  },
  {
    title: "online_classes",
    href: "/student/online-classes",
    icon: Globe,
    pluginRequired: "online_classes",
    subItems: [
      { title: "browse_open_courses", href: "/student/online-classes", icon: Globe },
      { title: "my_enrolled_classes", href: "/student/online-classes/enrolled", icon: Video },
      // Ad-hoc rooms created via "My Rooms" (teacher/admin) have no
      // course-period roster to auto-enroll from — this is the join-only
      // discovery list for those (see SchoolRoomsList.tsx). Previously
      // there was no student-facing path to these at all.
      { title: "meet", href: "/student/jitsi-meet", icon: Video },
    ],
  },
  {
    title: "messaging",
    href: "/student/messaging",
    icon: Send,
    subItems: [
      { title: "inbox", href: "/student/messaging", icon: Send },
      { title: "write", href: "/student/messaging/write", icon: Mail },
    ],
  },
  {
    title: "hifzi",
    href: "/student/hifzi",
    icon: SchoolKhalwaIcon,
    pluginRequired: "hifzi",
    subItems: [
      // "reports" used to point to /student/hifzi/heatmap, a page that
      // never existed — the single page below already shows the heatmap,
      // so this was a dead duplicate link, not a missing feature.
      { title: "recitation", href: "/student/hifzi", icon: Mic },
      { title: "quran", href: "/student/hifzi/quran", icon: BookOpen },
    ],
  },
  {
    title: "hadith_forty",
    href: "/student/resources/hadith-forty",
    icon: BookOpen,
    pluginRequired: "hadith_forty",
  },
  {
    title: "grievances",
    href: "/student/grievances",
    icon: MessageSquareWarning,
    pluginRequired: "grievance_portal",
    subItems: [
      { title: "my_complaints", href: "/student/grievances", icon: MessageSquareWarning },
      { title: "submit_complaint", href: "/student/grievances/submit", icon: Plus },
    ],
  },
  {
    title: "profile",
    href: "/student/profile",
    icon: UserCheck,
    subItems: [
      { title: "id_card", href: "/student/id-card", icon: CreditCard },
      { title: "my_profile", href: "/student/profile", icon: UserCheck },
      { title: "advanced_report", href: "/student/students/advanced-report", icon: BarChart3 },
      { title: "agreement", href: "/student/agreement", icon: FileText },
    ],
  },
];

// Parent Menu Items
const parentMenuItems: SidebarMenuItem[] = [
  { title: "dashboard", href: "/parent/dashboard", icon: LayoutDashboard },
  // Al-Fina' module — grows with appeals/community as each later phase ships.
  {
    title: "fina",
    href: "/parent/fina/consent",
    icon: ShieldCheck,
    subItems: [
      { title: "fina_consent", href: "/parent/fina/consent", icon: ShieldCheck },
      { title: "fina_wall", href: "/parent/fina/wall", icon: Camera },
      { title: "fina_albums", href: "/parent/fina/albums", icon: FolderOpen },
      { title: "fina_groups", href: "/parent/fina/groups", icon: Users },
      { title: "fina_events", href: "/parent/fina/events", icon: Calendar },
      { title: "fina_threads", href: "/parent/fina/threads", icon: MessageSquare },
      { title: "fina_notifications", href: "/parent/fina/notifications", icon: Bell },
    ],
  },
  {
    title: "school",
    href: "/parent/school-information",
    icon: School,
    subItems: [
      { title: "school_information", href: "/parent/school-information", icon: Building2 },
      { title: "calendar", href: "/parent/events", icon: Calendar },
      { title: "marking_periods", href: "/parent/marking-periods", icon: Layers },
    ],
  },
  {
    title: "portal",
    href: "/parent/portal/notes",
    icon: Megaphone,
    subItems: [
      { title: "announcements", href: "/parent/portal/notes", icon: FileText },
      { title: "polls", href: "/parent/portal/polls", icon: BarChart3 },
    ],
  },
  { title: "students", href: "/parent/students", icon: GraduationCap },
  // Join-only discovery list for ad-hoc rooms created via "My Rooms"
  // (teacher/admin) — see SchoolRoomsList.tsx. The [roomId] join page has
  // existed for this role all along; there was just never a way to find one.
  { title: "jitsi_meet", href: "/parent/jitsi-meet", icon: Video, pluginRequired: "online_classes" },
  {
    title: "scheduling",
    href: "/parent/scheduling/schedule",
    icon: CalendarCheck,
    subItems: [
      { title: "schedule", href: "/parent/scheduling/schedule", icon: CalendarCheck },
      { title: "student_requests", href: "/parent/scheduling/student-requests", icon: ClipboardList },
      { title: "courses", href: "/parent/scheduling/courses", icon: Layers },
      { title: "lesson_plans", href: "#", icon: BookOpen, isLabel: true },
      { title: "lesson_plan_read", href: "/parent/scheduling/lesson-plan-read", icon: Eye },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "print_schedules", href: "/parent/scheduling/print-schedules", icon: FileText },
      { title: "class_pictures", href: "/parent/scheduling/print-class-pictures", icon: Camera },
    ],
  },
  {
    title: "grades",
    href: "/parent/grades/student-grades",
    icon: Award,
    subItems: [
      { title: "gradebook_grades", href: "/parent/grades/student-grades", icon: Award },
      { title: "assignments", href: "/parent/grades/student-assignments", icon: ClipboardList },
      { title: "final_grades", href: "/parent/grades/final-grades", icon: CheckSquare },
      { title: "report_cards", href: "/parent/grades/report-cards", icon: FileText },
      { title: "jahbadh_report_cards", href: "/parent/jahbadh-report-cards", icon: FileText, pluginRequired: "jahbadh_grades" },
      { title: "progress_reports", href: "/parent/grades/progress-reports", icon: ClipboardList },
      { title: "transcripts", href: "/parent/grades/transcripts", icon: GraduationCap },
      { title: "gpa_class_rank_list", href: "/parent/grades/gpa-rank-list", icon: TrendingUp },
    ],
  },
  {
    title: "attendance",
    href: "/parent/attendance",
    icon: CalendarCheck,
    subItems: [
      { title: "daily_summary", href: "/parent/attendance", icon: CalendarCheck },
    ],
  },
  {
    title: "student_billing",
    href: "/parent/billing/fees",
    icon: Receipt,
    subItems: [
      { title: "fees", href: "/parent/billing/fees", icon: Receipt },
      { title: "payment_timeline", href: "/parent/billing/timeline", icon: Calendar },
      { title: "payments", href: "/parent/billing/payments", icon: CreditCard },
      { title: "reports", href: "#", icon: BarChart3, isLabel: true },
      { title: "daily_transactions", href: "/parent/billing/daily-transactions", icon: DollarSign },
      { title: "print_statements", href: "/parent/billing/print-statements", icon: FileText },
    ],
  },
  { title: "class_diary", href: "/parent/class-diary", icon: BookOpen },
  { title: "timetable", href: "/parent/timetable", icon: Clock },
  {
    title: "messaging",
    href: "/parent/messaging",
    icon: Send,
    subItems: [
      { title: "inbox", href: "/parent/messaging", icon: Send },
      { title: "write", href: "/parent/messaging/write", icon: Mail },
    ],
  },
  {
    title: "hifzi",
    href: "/parent/hifzi",
    icon: SchoolKhalwaIcon,
    pluginRequired: "hifzi",
    subItems: [
      // "reports" used to point to /parent/hifzi/heatmap, a page that never
      // existed — the single page below already shows the heatmap, session
      // history, milestones, and report-card download, so this was a dead
      // duplicate link, not a missing feature.
      { title: "recitation", href: "/parent/hifzi", icon: Mic },
      { title: "quran", href: "/parent/hifzi/quran", icon: BookOpen },
    ],
  },
  {
    title: "miqat",
    href: "/parent/miqat",
    icon: ScanLine,
    pluginRequired: "miqat",
  },
  {
    title: "hadith_forty",
    href: "/parent/resources/hadith-forty",
    icon: BookOpen,
    pluginRequired: "hadith_forty",
  },
  {
    title: "grievances",
    href: "/parent/grievances",
    icon: MessageSquareWarning,
    pluginRequired: "grievance_portal",
    subItems: [
      { title: "my_complaints", href: "/parent/grievances", icon: MessageSquareWarning },
      { title: "submit_complaint", href: "/parent/grievances/submit", icon: Plus },
    ],
  },
  {
    title: "discipline",
    href: "/parent/discipline",
    icon: AlertCircle,
    subItems: [
      { title: "referrals", href: "/parent/discipline", icon: ClipboardList },
    ],
  },
  { title: "activities", href: "/parent/activities", icon: Star },
  { title: "id_card", href: "/parent/id-card", icon: CreditCard },
  { title: "advanced_report", href: "/parent/students/advanced-report", icon: BarChart3 },
  { title: "agreement", href: "/parent/agreement", icon: FileText },
  {
    title: "resources",
    href: "/parent/resources",
    icon: FolderOpen,
    subItems: [
      { title: "resources", href: "/parent/resources", icon: Link2 },
      { title: "physics_virtual_labs", href: "/parent/resources/physics-virtual-labs", icon: Globe },
      { title: "chemistry_virtual_labs", href: "/parent/resources/chemistry-virtual-labs", icon: FlaskConical },
      { title: "virtual_labs", href: "/parent/resources/virtual-labs", icon: FlaskConical },
      { title: "periodic_table", href: "/parent/resources/jperiod", icon: Table2 },
      { title: "circuit_simulator", href: "/parent/resources/circuit-simulator", icon: CircuitBoard },
      { title: "calculators_arena", href: "/parent/resources/calculators-arena", icon: Gamepad2 },
      { title: "interactive_geometry", href: "/parent/resources/interactive-geometry", icon: Compass },
      { title: "mental_math", href: "/parent/resources/mental-math", icon: AbacusIcon },
      { title: "my_worksheet", href: "/parent/qirtasi/worksheets", icon: FormWorksheetIcon, pluginRequired: "qirtasi" },
      { title: "arabic_fluency", href: "/parent/resources/arabic-fluency", icon: Languages },
      { title: "anatomy_3d", href: "/parent/resources/anatomy-3d", icon: Dna },
      { title: "qaida_al_jahabidha", href: "/parent/resources/qaida", icon: FileText },
    ],
  },
  { title: "settings", href: "/parent/settings", icon: Settings },
];

// Librarian Menu Items
const librarianMenuItems: SidebarMenuItem[] = [
  { title: "dashboard", href: "/librarian/dashboard", icon: LayoutDashboard },
  { title: "books", href: "/librarian/books", icon: BookOpen },
  { title: "e_library", href: "/librarian/e-library", icon: BookMarked },
  { title: "loan_directory", href: "/librarian/loans", icon: ClipboardList },
  { title: "my_worksheet", href: "/librarian/qirtasi/worksheets", icon: FormWorksheetIcon, pluginRequired: "qirtasi" },
  {
    title: "library",
    href: "/librarian/library",
    icon: Library,
    subItems: [
      { title: "document_categories", href: "/librarian/library/categories", icon: FolderOpen },
      { title: "document_fields", href: "/librarian/library/document-fields", icon: Sliders },
    ],
  },
  { title: "discipline", href: "/librarian/discipline", icon: AlertCircle },
  {
    title: "grievances",
    href: "/librarian/grievances",
    icon: MessageSquareWarning,
    pluginRequired: "grievance_portal",
    subItems: [
      { title: "my_complaints", href: "/librarian/grievances", icon: MessageSquareWarning },
      { title: "submit_complaint", href: "/librarian/grievances/submit", icon: Plus },
    ],
  },
  { title: "id_card", href: "/librarian/id-card", icon: CreditCard },
  { title: "agreement", href: "/librarian/agreement", icon: FileText },
  { title: "advanced_report", href: "/librarian/students/advanced-report", icon: BarChart3 },
  { title: "my_profile", href: "/profile", icon: UserCheck },
];

// Inspector Menu Items — shell only for now (Phase 0 of the Educational
// Inspection module); grows with visits/observations/reports/community
// items in later phases.
const inspectorMenuItems: SidebarMenuItem[] = [
  { title: "dashboard", href: "/inspector/dashboard", icon: LayoutDashboard },
  { title: "visits", href: "/inspector/visits", icon: CalendarPlus },
  { title: "reports", href: "/inspector/reports", icon: FileText },
  { title: "community", href: "/inspector/community", icon: MessageSquare },
  // Ministerial Decree 1205 compliance (Phase 3) — a separate inspection
  // program (inspector_school_assignments.program='hifzi_compliance') from
  // the teacher-evaluation items above. No pluginRequired gate: unlike the
  // admin/teacher menus, isPluginActive() resolves against ONE school's
  // settings — meaningless for an inspector spanning many schools with
  // potentially differing Hifzi enablement, so this item stays unconditional
  // (a backend safety net: the dashboard itself is empty if this inspector
  // has no hifzi_compliance assignments — same as every other inspector item).
  { title: "hifzi_compliance", href: "/inspector/hifzi-compliance", icon: SchoolKhalwaIcon },
];

// Media Officer Menu Items — Al-Fina' module's first-review moderator role.
// Single-purpose for now (Phase 2 only ships the review queue); grows if a
// later phase gives this role more surface area.
const mediaOfficerMenuItems: SidebarMenuItem[] = [
  { title: "fina_review", href: "/media-officer/fina/review", icon: ClipboardCheck },
  { title: "fina_notifications", href: "/media-officer/fina/notifications", icon: Bell },
];

// Fina Supervisor Menu Items — Al-Fina' module's cross-school municipal
// oversight role (Phase 5). Aggregate dashboard + searchable audit log +
// compliance reports only — never post/media content (see
// supervisor-dashboard.service.ts's structural "numbers, never content" rule).
const finaSupervisorMenuItems: SidebarMenuItem[] = [
  { title: "fina_supervisor_dashboard", href: "/fina-supervisor/dashboard", icon: LayoutDashboard },
  { title: "fina_supervisor_audit", href: "/fina-supervisor/audit", icon: ClipboardCheck },
  { title: "fina_supervisor_reports", href: "/fina-supervisor/reports", icon: FileText },
];

// Financial Admin Menu Items — AdminVault's finance-facing role (Phase 1
// Foundation Slice). Reuses the same /admin/vault pages an 'admin' account
// uses (no separate route tree) — admin/layout.tsx's RoleGuard allows this
// role in alongside admin/super_admin. Used by Topbar.tsx and the
// admin/settings/custom-menu + user-profiles config pages, which all key
// off the real profile.role. NOT yet used by DashboardLayout's own primary
// sidebar — that layout hardcodes role="admin" for every /admin/* visitor
// (see AdminLayout's <DashboardLayout role="admin">), so a financial_admin
// currently sees the full admin sidebar there, not this narrowed one, and
// can reach any /admin/* page by URL. Narrowing that is a known gap for a
// future pass (the same usePermissions/canUse scoping the 'staff' role
// already uses would need extending to cover this role too) — out of scope
// for this foundation slice.
const financialAdminMenuItems: SidebarMenuItem[] = [
  { title: "vault", href: "/admin/vault", icon: Lock, pluginRequired: "vault" },
];

// Get menu items based on user role
export const getSidebarConfig = (role: UserRole): SidebarMenuItem[] => {
  switch (role) {
    case "super_admin":
      return superAdminMenuItems;
    case "admin":
      return adminMenuItems;
    case "teacher":
      return teacherMenuItems;
    case "student":
      return studentMenuItems;
    case "parent":
      return parentMenuItems;
    case "librarian":
      return librarianMenuItems;
    case "inspector":
      return inspectorMenuItems;
    case "media_officer":
      return mediaOfficerMenuItems;
    case "fina_supervisor":
      return finaSupervisorMenuItems;
    case "financial_admin":
      return financialAdminMenuItems;
    case "staff":
      // Staff accounts have no dedicated /staff/* routes — they log into the
      // admin app shell and are scoped down entirely by their User Profile
      // permissions (see usePermissions/canUse in DashboardLayout), so they
      // need the full admin menu as their base before that filter applies.
      // On top of that, give them the same self-service payroll section
      // teachers get (reusing /teacher/accounting/* — the RoleGuard on that
      // layout and the backend's requireStaff middleware both already permit
      // the "staff" role, this was just missing a way to discover it).
      return [
        ...adminMenuItems,
        {
          title: "my_payroll",
          href: "/teacher/accounting",
          icon: DollarSign,
          subItems: [
            { title: "salaries", href: "/teacher/accounting/salaries", icon: DollarSign },
            { title: "staff_payments", href: "/teacher/accounting/staff-payments", icon: DollarSign },
            { title: "print_statements", href: "/teacher/accounting/print-statements", icon: FileText },
          ],
        },
      ];
    default:
      return [];
  }
};

// Get dashboard path based on role
export function getDashboardPathByRole(role: UserRole): string {
  switch (role) {
    case "super_admin":
      return "/superadmin/dashboard";
    case "admin":
      return "/admin/dashboard";
    case "teacher":
      return "/teacher/dashboard";
    case "student":
      return "/student/dashboard";
    case "parent":
      return "/parent/dashboard";
    case "librarian":
      return "/librarian/dashboard";
    case "staff":
      return "/staff/dashboard";
    case "inspector":
      return "/inspector/dashboard";
    case "media_officer":
      return "/media-officer/fina/review";
    case "fina_supervisor":
      return "/fina-supervisor/dashboard";
    case "financial_admin":
      return "/admin/vault";
    default:
      return "/";
  }
}

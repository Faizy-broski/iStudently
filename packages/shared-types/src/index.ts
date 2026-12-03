export * from './admin-menu'
export * from './features'
export * from './roles'
export * from './plugins'
export * from './sidebar-sections'
export * from './setup-steps'
export * from './jahbadh-lab'

export type UserRole = 'super_admin' | 'admin' | 'teacher' | 'student' | 'parent' | 'staff' | 'librarian' | 'counselor' | 'inspector' | 'media_officer' | 'fina_supervisor' | 'financial_admin'
export type SchoolStatus = 'active' | 'suspended'

// Library Types
export type BookCopyStatus = 'available' | 'issued' | 'lost' | 'maintenance' | 'damaged'
export type LoanStatus = 'active' | 'returned' | 'overdue' | 'lost'
export type BorrowerType = 'student' | 'user'
export type DocumentFieldType = 'select_multiple' | 'select_single' | 'text' | 'long_text' | 'checkbox' | 'number' | 'date' | 'files'

export interface Book {
  id: string
  school_id: string
  title: string
  author: string
  isbn: string | null
  category: string | null
  category_id: string | null
  reference: string | null
  document_type: string
  file_url: string | null
  cover_image_url: string | null
  custom_fields: Record<string, any>
  publisher: string | null
  publication_year: number | null
  description: string | null
  total_copies: number
  available_copies: number
  created_at: string
  updated_at: string
}

export interface BookCopy {
  id: string
  book_id: string
  school_id: string
  accession_number: string
  status: BookCopyStatus
  purchase_date: Date | null
  price: number | null
  condition_notes: string | null
  created_at: string
  updated_at: string
  book?: Book
}

export interface BookLoan {
  id: string
  book_copy_id: string
  student_id: string
  school_id: string
  borrower_type: BorrowerType
  borrower_id: string
  issue_date: string
  due_date: string
  return_date?: string
  return_comment?: string
  status: LoanStatus
  fine_amount?: number
  collected_amount?: number
  notes?: string
  created_at: string
  updated_at: string
  // Additional fields for display
  book_title?: string
  student_name?: string
  accession_number?: string
  book_price?: number
}

export interface Student {
  id: string
  school_id: string
  first_name: string
  last_name: string
  admission_number: string
  class_name: string
  email?: string
  phone?: string
  status: 'active' | 'inactive'
  created_at: string
  updated_at: string
}

export interface LibraryFine {
  id: string
  loan_id: string
  student_id: string
  school_id: string
  amount: number
  paid: boolean
  paid_at: Date | null
  reason: string
  created_at: string
  updated_at: string
}

export interface LibraryCategory {
  id: string
  school_id: string
  name: string
  color_code: string
  sort_order: number
  visible_to_roles: string[]
  visible_to_grade_levels: string[]
  is_active: boolean
  parent_category_id: string | null
  is_global: boolean
  is_featured: boolean
  featured_order: number | null
  created_at: string
  updated_at: string
}

export interface LibraryDocumentField {
  id: string
  school_id: string
  category_id: string | null
  field_name: string
  field_type: DocumentFieldType
  is_required: boolean
  sort_order: number
  options: any[]
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Profile {
  id: string
  school_id: string | null
  role: UserRole
  first_name: string | null
  last_name: string | null
  father_name?: string | null
  grandfather_name?: string | null
  phone?: string | null
  /** 'accepted' | 'rejected' | null: user-agreement gate (profiles.agreement_status) */
  agreement_status?: 'accepted' | 'rejected' | null
  email: string | null
  username: string | null
  avatar_url?: string | null
  profile_photo_url?: string | null
  logo_shape?: 'circle' | 'square' | 'rounded' | 'rectangle' | null
  logo_border_width?: number | null
  logo_border_color?: string | null
  gender?: 'male' | 'female' | string | null
  is_active: boolean
  force_password_change: boolean
  created_at: string
  updated_at: string
  // Extended fields for role-specific data
  staff_id?: string // For teachers and staff
  student_id?: string // For students
  parent_id?: string // For parents
  section_id?: string // For students - their assigned class section
  campus_id?: string // For students - their campus
  user_profile_id?: string | null // Assigned permission profile (for staff roles)
  school?: {
    name: string
    logo_url: string | null
    logo_shape?: 'circle' | 'square' | 'rounded' | 'rectangle' | null
    logo_border_width?: number | null
    logo_border_color?: string | null
  } // Joined from schools table
}

export interface School {
  id: string
  name: string
  slug: string
  status: SchoolStatus
  logo_url: string | null
  website: string | null
  contact_email: string
  address: string | null
  settings?: {
    grading_scale: number
    currency: string
    library: {
      max_books: number
      fine_per_day: number
    }
  }
  modules?: {
    food_service: boolean
    discipline: boolean
    billing: boolean
    activities: boolean
  }
  created_at: string
  updated_at: string
}

export interface OnboardSchoolData {
  school: {
    name: string
    slug: string
    contact_email: string
    address: string
    website?: string | null
    settings?: School['settings']
    modules?: School['modules']
  }
  admin: {
    email: string
    password: string
    first_name: string
    last_name: string
  }
}


export interface AuthContextType {
  user: any | null
  profile: Profile | null
  loading: boolean
  // True when user exists but profile fetch failed due to network/server issues (retrying)
  // RoleGuard should NOT redirect when this is true
  profileFetchPending: boolean
  // True when the user must change their password before accessing any page
  mustChangePassword: boolean
  // True when the user must complete 2FA before accessing any page
  mustCompleteTwoFA: boolean
  // True when the user must set up 2FA before accessing any page
  twoFASetupRequired: boolean
  // Called by the 2FA page once verification is complete
  completeTwoFA: () => void
  // Access token for authenticated API calls (optional)
  access_token?: string | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  // Recovery function to clear stuck loading states
  recoverFromError?: () => void
  // Helper to update profile in memory
  updateProfileState?: (updates: Partial<Profile>) => void
}

// Student Types
export type StudentStatus = 'active' | 'inactive' | 'suspended'
export type Gender = 'male' | 'female'
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'O+' | 'O-' | 'AB+' | 'AB-'

export interface PreviousSchoolHistory {
  schoolName: string
  transferDate: string
  lastGradeCompleted: string
}

export interface EmergencyContact {
  name: string
  relationship: string
  phone: string
  address: string
}

export type CustomFieldType = 'text' | 'long-text' | 'number' | 'date' | 'checkbox' | 'select' | 'multi-select' | 'file'
export type CampusScope = 'this_campus' | 'selected_campuses' | 'all_campuses' | 'all_schools'

export interface CustomField {
  id: string
  label: string
  /** Arabic translation of `label` — undefined/null falls back to `label`. */
  label_ar?: string | null
  type: CustomFieldType
  value: any
  options?: string[] // For select/multi-select
  /** Position-matched Arabic translation of `options` — undefined/null falls back to `options`. */
  options_ar?: string[] | null
  required?: boolean
  sort_order?: number // Position in form
  campus_scope?: CampusScope // Which campuses this field applies to
  applicable_school_ids?: string[] // For selected_campuses scope
}

export interface CustomFieldCategory {
  id: string
  name: string
  fields: CustomField[]
}

export interface StudentFormData {
  // System & Identity
  studentId: string
  username: string
  password: string
  status: StudentStatus

  // Personal Information (4 Name Fields)
  firstName: string
  fatherName: string
  grandfatherName: string
  lastName: string
  dateOfBirth: Date | null
  gender: Gender | null
  nationalId: string
  /** Report-card fields (Jahbadh grades). */
  nationality?: string
  motherName?: string
  placeOfBirth?: string
  registrationNumber?: string
  enrollmentStatus?: string
  registrationType?: string
  studentPhoto: string
  address: string
  email: string
  phoneNumber: string

  // Academic Information
  gradeLevel: string // Legacy field
  grade_level_id?: string // New: UUID reference to grade_levels table
  section_id?: string // New: UUID reference to sections table
  admissionDate: Date | null
  previousSchoolHistory: PreviousSchoolHistory

  // Medical Information
  bloodGroup: BloodGroup | null
  hasAllergies: boolean
  allergiesList: string[]
  medicalNotes: string

  // Family & Emergency
  linkedParentId: string
  parentRelationType?: 'father' | 'mother' | 'guardian' | 'other'
  emergencyContacts: EmergencyContact[]

  // Custom Fields
  customCategories: CustomFieldCategory[]
}

// ─── Entry & Exit module (re-exported for barrel resolution) ──────────────────

export type CheckpointMode = "entry" | "exit" | "both"
export type RecordType = "ENTRY" | "EXIT"
export type PersonType = "STUDENT" | "STAFF"

export interface Checkpoint {
  id: string
  school_id: string
  name: string
  mode: CheckpointMode
  description?: string | null
  campus_id?: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export type AutoRecordTargetType =
  | "all_students"
  | "grade_level"
  | "all_staff"
  | "staff_profile"

export interface AutomaticRecord {
  id: string
  school_id: string
  checkpoint_id: string
  record_type: RecordType
  day_of_week: number
  scheduled_time: string
  target_type: AutoRecordTargetType
  target_value: string | null
  is_active: boolean
  created_by: string | null
  created_at: string
  updated_at: string
  checkpoint_name?: string
}

export interface AutomaticRecordException {
  id: string
  school_id: string
  automatic_record_id: string
  person_id: string
  person_type: PersonType
  from_date: string
  to_date: string
  reason: string | null
  created_by: string | null
  created_at: string
  person_name?: string
}

export interface AttendanceIntegrationRecord {
  student_id: string
  last_record_type: RecordType | null
  last_record_time: string | null
  evening_leave_return_time: string | null
  suggest_absent: boolean
}

// ============================================================================
// ENTRY & EXIT / HOSTEL TYPES (merged from the former frontend/src/types/index.tsx)
// ============================================================================

export interface CheckpointAuthorizedTime {
  id: string;
  checkpoint_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
}

export type EntryStatus = "authorized" | "late" | "unauthorized";

export interface EntryExitRecord {
  id: string;
  school_id: string;
  checkpoint_id: string;
  person_id: string;
  person_type: PersonType;
  record_type: RecordType;
  status: EntryStatus;
  description: string | null;
  recorded_at: string;
  created_at: string;
  // Joined
  checkpoint_name?: string;
  person_name?: string;
  student_number?: string;
}

export interface EveningLeave {
  id: string;
  school_id: string;
  student_id: string;
  checkpoint_id: string | null;
  start_date: string;
  end_date: string;
  days_of_week: number[];
  authorized_return_time: string;
  reason: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  // Joined
  student_name?: string;
  student_number?: string;
  checkpoint_name?: string;
  // Report fields
  has_returned?: boolean;
  return_time?: string | null;
  is_late?: boolean;
}

export type PackageStatus = "pending" | "collected";

export interface PackageDelivery {
  id: string;
  school_id: string;
  student_id: string;
  description: string | null;
  sender: string | null;
  status: PackageStatus;
  received_at: string;
  collected_at: string | null;
  created_at: string;
  // Joined
  student_name?: string;
  student_number?: string;
  students?: {
    id: string;
    profiles: {
      first_name: string;
      last_name: string;
    };
  };
}

export interface StudentCheckpointNote {
  id: string;
  school_id: string;
  student_id: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface EntryExitStats {
  entries: number;
  exits: number;
  inside: number;
  packages: number;
}

export interface HostelBuilding {
  id: string;
  school_id: string;
  campus_id?: string | null;
  name: string;
  address?: string;
  floors: number;
  description?: string;
  custom_fields: Record<string, any>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  room_count?: number;
}

export interface HostelRoom {
  id: string;
  building_id: string;
  school_id: string;
  campus_id?: string | null;
  room_number: string;
  floor: number;
  capacity: number;
  room_type: string;
  price_per_month: number;
  description?: string;
  custom_fields: Record<string, any>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  building_name?: string;
  occupancy?: number;
}

export interface HostelRoomAssignment {
  id: string;
  room_id: string;
  student_id: string;
  school_id: string;
  campus_id?: string | null;
  assigned_date: string;
  released_date?: string;
  is_active: boolean;
  notes?: string;
  created_at: string;
  updated_at: string;
  student_name?: string;
  room_number?: string;
  building_name?: string;
}

export interface HostelVisit {
  id: string;
  student_id: string;
  room_id?: string;
  school_id: string;
  campus_id?: string | null;
  visitor_name: string;
  visitor_phone?: string;
  visitor_relation?: string;
  purpose?: string;
  check_in: string;
  check_out?: string;
  notes?: string;
  recorded_by?: string;
  created_at: string;
  student_name?: string;
  room_number?: string;
}

export interface HostelRentalFee {
  id: string;
  room_assignment_id: string;
  student_id: string;
  room_id: string;
  school_id: string;
  campus_id?: string | null;
  period_start: string;
  period_end: string;
  base_amount: number;
  factor: number;
  final_amount: number;
  status: "pending" | "paid" | "partial" | "waived";
  amount_paid: number;
  paid_at?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
  student_name?: string;
  room_number?: string;
}

export interface HostelStats {
  total_buildings: number;
  total_rooms: number;
  total_capacity: number;
  occupied_beds: number;
  occupancy_rate: number;
  active_visitors: number;
}

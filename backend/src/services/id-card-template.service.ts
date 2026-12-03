import { SAFE_PROFILE_COLUMNS } from '../utils/profile-columns'
import { supabase } from '../config/supabase';

// Campus/school tokens are identical for every recipient type — shared here instead of
// repeated (with drifting, inconsistent subsets) inside each role's token block below.
const CAMPUS_SCHOOL_TOKENS: Record<string, string> = {
  '{{campus_name}}': 'Campus Name',
  '{{campus_address}}': 'Campus Address',
  '{{campus_phone}}': 'Campus Phone',
  '{{campus_code}}': 'Campus Code',
  '{{campus_email}}': 'Campus Email',
  '{{school_name}}': 'School Name',
  '{{school_address}}': 'School Address',
  '{{school_phone}}': 'School Phone',
  '{{school_email}}': 'School Email',
  '{{school_logo}}': 'School Logo',
  '{{school_website}}': 'School Website',
  '{{school_motto}}': 'School Motto',
};

// Shared base for every "staff table" role (teacher/staff/librarian/counselor/media_officer/
// fina_supervisor/admin all live in the same `staff` table with the same columns — see
// backend/schema.sql `staff`).
const STAFF_TABLE_TOKENS: Record<string, string> = {
  '{{first_name}}': 'First Name',
  '{{last_name}}': 'Last Name',
  '{{email}}': 'Email Address',
  '{{phone}}': 'Phone Number',
  '{{date_of_birth}}': 'Date of Birth',
  '{{gender}}': 'Gender',
  '{{address}}': 'Address',
  '{{photo_url}}': 'Profile Photo',
  '{{employee_id}}': 'Employee ID',
  '{{role}}': 'Role/Position',
  '{{department}}': 'Department',
  '{{joining_date}}': 'Joining Date',
  '{{qualification}}': 'Qualification',
  '{{specialization}}': 'Specialization',
  '{{blood_group}}': 'Blood Group',
  '{{emergency_contact}}': 'Emergency Contact',
  ...CAMPUS_SCHOOL_TOKENS,
};

// Parent-specific fields sourced from the real `parents` table columns (backend/schema.sql).
const PARENT_TOKENS: Record<string, string> = {
  '{{first_name}}': 'First Name',
  '{{last_name}}': 'Last Name',
  '{{full_name}}': 'Full Name',
  '{{email}}': 'Email Address',
  '{{phone}}': 'Phone Number',
  '{{photo_url}}': 'Profile Photo',
  '{{occupation}}': 'Occupation',
  '{{workplace}}': 'Workplace',
  '{{cnic}}': 'CNIC / National ID',
  '{{address}}': 'Address',
  '{{city}}': 'City',
  '{{state}}': 'State/Province',
  '{{zip_code}}': 'Zip/Postal Code',
  '{{country}}': 'Country',
  '{{emergency_contact_name}}': 'Emergency Contact Name',
  '{{emergency_contact_relation}}': 'Emergency Contact Relation',
  '{{emergency_contact_phone}}': 'Emergency Contact Phone',
  '{{children_names}}': "Child(ren)'s Name(s)",
  '{{children_count}}': 'Number of Children',
  ...CAMPUS_SCHOOL_TOKENS,
};

// Available substitution tokens by user type
export const SUBSTITUTION_TOKENS = {
  student: {
    // === BASIC INFORMATION ===
    '{{first_name}}': 'First Name',
    '{{last_name}}': 'Last Name',
    '{{full_name}}': 'Full Name',
    '{{email}}': 'Email Address',
    '{{phone}}': 'Phone Number',
    '{{photo_url}}': 'Profile Photo',
    
    // === STUDENT IDENTIFICATION ===
    '{{student_id}}': 'Student ID Number',
    '{{student_number}}': 'Student Number',
    '{{admission_number}}': 'Admission Number',
    '{{roll_number}}': 'Roll Number',
    '{{registration_number}}': 'Registration Number',
    
    // === ACADEMIC INFORMATION ===
    '{{grade_level}}': 'Grade Level',
    '{{class_name}}': 'Class Name',
    '{{section}}': 'Section Name',
    '{{section_name}}': 'Section Name',
    '{{academic_year}}': 'Academic Year',
    '{{admission_date}}': 'Admission Date',
    '{{joining_date}}': 'Joining Date',
    
    // === PERSONAL DETAILS ===
    '{{date_of_birth}}': 'Date of Birth',
    '{{age}}': 'Age',
    '{{gender}}': 'Gender',
    '{{blood_group}}': 'Blood Group',
    '{{nationality}}': 'Nationality',
    '{{religion}}': 'Religion',
    '{{caste}}': 'Caste',
    '{{mother_tongue}}': 'Mother Tongue',
    
    // === ADDRESS & CONTACT ===
    '{{address}}': 'Address',
    '{{street_address}}': 'Street Address',
    '{{city}}': 'City',
    '{{state}}': 'State',
    '{{country}}': 'Country',
    '{{postal_code}}': 'Postal/ZIP Code',
    '{{permanent_address}}': 'Permanent Address',
    '{{current_address}}': 'Current Address',
    
    // === PARENT/GUARDIAN INFORMATION ===
    '{{father_name}}': 'Father\'s Name',
    '{{mother_name}}': 'Mother\'s Name',
    '{{parent_name}}': 'Parent Name',
    '{{guardian_name}}': 'Guardian Name',
    '{{parent_phone}}': 'Parent Phone',
    '{{father_phone}}': 'Father\'s Phone',
    '{{mother_phone}}': 'Mother\'s Phone',
    '{{parent_email}}': 'Parent Email',
    '{{father_occupation}}': 'Father\'s Occupation',
    '{{mother_occupation}}': 'Mother\'s Occupation',
    
    // === EMERGENCY CONTACT ===
    '{{emergency_contact}}': 'Emergency Contact',
    '{{emergency_phone}}': 'Emergency Phone Number',
    '{{emergency_name}}': 'Emergency Contact Name',
    '{{emergency_relation}}': 'Emergency Contact Relation',
    
    // === MEDICAL INFORMATION ===
    '{{medical_conditions}}': 'Medical Conditions',
    '{{allergies}}': 'Allergies',
    '{{medications}}': 'Medications',
    '{{special_needs}}': 'Special Needs',
    
    // === TRANSPORT ===
    '{{bus_route}}': 'Bus Route',
    '{{transport_mode}}': 'Transport Mode',
    '{{pickup_point}}': 'Pickup Point',
    '{{drop_point}}': 'Drop Point',
    
    // === PREVIOUS SCHOOL ===
    '{{previous_school}}': 'Previous School',
    '{{previous_class}}': 'Previous Class',
    '{{transfer_certificate}}': 'Transfer Certificate Number',
    
    // === CAMPUS & SCHOOL INFORMATION ===
    ...CAMPUS_SCHOOL_TOKENS,

    // === VALIDITY ===
    '{{valid_from}}': 'Valid From',
    '{{valid_until}}': 'Valid Until',
    '{{issue_date}}': 'Issue Date',
    '{{expiry_date}}': 'Expiry Date',
    
    // === DATES ===
    '{{current_date}}': 'Current Date',
    '{{current_year}}': 'Current Year',
  },
  teacher: {
    // Profile fields
    '{{first_name}}': 'First Name',
    '{{last_name}}': 'Last Name',
    '{{email}}': 'Email Address',
    '{{phone}}': 'Phone Number',
    '{{date_of_birth}}': 'Date of Birth',
    '{{gender}}': 'Gender',
    '{{address}}': 'Address',
    '{{photo_url}}': 'Profile Photo',

    // Teacher-specific fields
    '{{employee_id}}': 'Employee ID',
    '{{designation}}': 'Designation',
    '{{department}}': 'Department',
    '{{subjects}}': 'Subjects Teaching',
    '{{joining_date}}': 'Joining Date',
    '{{qualification}}': 'Qualification',
    '{{specialization}}': 'Specialization',
    '{{experience}}': 'Years of Experience',
    '{{blood_group}}': 'Blood Group',
    '{{emergency_contact}}': 'Emergency Contact',

    ...CAMPUS_SCHOOL_TOKENS,
  },
  // staff/librarian/counselor/media_officer/fina_supervisor/admin are all rows in the same
  // `staff` table (see backend/schema.sql), distinguished only by `staff.role` — same fields.
  staff: { ...STAFF_TABLE_TOKENS },
  librarian: { ...STAFF_TABLE_TOKENS },
  counselor: { ...STAFF_TABLE_TOKENS },
  media_officer: { ...STAFF_TABLE_TOKENS },
  fina_supervisor: { ...STAFF_TABLE_TOKENS },
  admin: { ...STAFF_TABLE_TOKENS },
  parent: { ...PARENT_TOKENS },
};

// Arabic label for every token above. Flat and keyed by the token string itself
// (not mirroring the nested/spread role structure above) since a token's Arabic
// label doesn't depend on which recipient type it happens to be listed under —
// this avoids re-deriving the same composition twice and staying in sync.
export const TOKEN_LABELS_AR: Record<string, string> = {
  // Campus/school
  '{{campus_name}}': 'اسم الفرع',
  '{{campus_address}}': 'عنوان الفرع',
  '{{campus_phone}}': 'هاتف الفرع',
  '{{campus_code}}': 'رمز الفرع',
  '{{campus_email}}': 'بريد الفرع الإلكتروني',
  '{{school_name}}': 'اسم المدرسة',
  '{{school_address}}': 'عنوان المدرسة',
  '{{school_phone}}': 'هاتف المدرسة',
  '{{school_email}}': 'بريد المدرسة الإلكتروني',
  '{{school_logo}}': 'شعار المدرسة',
  '{{school_website}}': 'الموقع الإلكتروني للمدرسة',
  '{{school_motto}}': 'الشعار النصي للمدرسة',
  // Shared profile fields
  '{{first_name}}': 'الاسم الأول',
  '{{last_name}}': 'اسم العائلة',
  '{{full_name}}': 'الاسم الكامل',
  '{{email}}': 'البريد الإلكتروني',
  '{{phone}}': 'رقم الهاتف',
  '{{date_of_birth}}': 'تاريخ الميلاد',
  '{{gender}}': 'الجنس',
  '{{address}}': 'العنوان',
  '{{photo_url}}': 'الصورة الشخصية',
  '{{blood_group}}': 'فصيلة الدم',
  '{{emergency_contact}}': 'جهة اتصال الطوارئ',
  // Staff/teacher
  '{{employee_id}}': 'الرقم الوظيفي',
  '{{role}}': 'الدور / المنصب',
  '{{department}}': 'القسم',
  '{{joining_date}}': 'تاريخ الالتحاق',
  '{{qualification}}': 'المؤهل العلمي',
  '{{specialization}}': 'التخصص',
  '{{designation}}': 'المسمى الوظيفي',
  '{{subjects}}': 'المواد التي يدرّسها',
  '{{experience}}': 'سنوات الخبرة',
  // Parent
  '{{occupation}}': 'المهنة',
  '{{workplace}}': 'مكان العمل',
  '{{cnic}}': 'الرقم الوطني / الهوية',
  '{{city}}': 'المدينة',
  '{{state}}': 'المحافظة',
  '{{zip_code}}': 'الرمز البريدي',
  '{{country}}': 'الدولة',
  '{{emergency_contact_name}}': 'اسم جهة اتصال الطوارئ',
  '{{emergency_contact_relation}}': 'صلة جهة اتصال الطوارئ',
  '{{emergency_contact_phone}}': 'هاتف جهة اتصال الطوارئ',
  '{{children_names}}': 'أسماء الأبناء',
  '{{children_count}}': 'عدد الأبناء',
  // Student identification
  '{{student_id}}': 'رقم هوية الطالب',
  '{{student_number}}': 'رقم الطالب',
  '{{admission_number}}': 'رقم القبول',
  '{{roll_number}}': 'الرقم التسلسلي',
  '{{registration_number}}': 'رقم التسجيل',
  // Student academic
  '{{grade_level}}': 'الصف الدراسي',
  '{{class_name}}': 'اسم الفصل',
  '{{section}}': 'الشعبة',
  '{{section_name}}': 'اسم الشعبة',
  '{{academic_year}}': 'العام الدراسي',
  '{{admission_date}}': 'تاريخ القبول',
  // Student personal
  '{{age}}': 'العمر',
  '{{nationality}}': 'الجنسية',
  '{{religion}}': 'الديانة',
  '{{caste}}': 'الطائفة',
  '{{mother_tongue}}': 'اللغة الأم',
  // Address
  '{{street_address}}': 'عنوان الشارع',
  '{{postal_code}}': 'الرمز البريدي',
  '{{permanent_address}}': 'العنوان الدائم',
  '{{current_address}}': 'العنوان الحالي',
  // Student parent/guardian
  '{{father_name}}': 'اسم الأب',
  '{{mother_name}}': 'اسم الأم',
  '{{parent_name}}': 'اسم ولي الأمر',
  '{{guardian_name}}': 'اسم الوصي',
  '{{parent_phone}}': 'هاتف ولي الأمر',
  '{{father_phone}}': 'هاتف الأب',
  '{{mother_phone}}': 'هاتف الأم',
  '{{parent_email}}': 'بريد ولي الأمر الإلكتروني',
  '{{father_occupation}}': 'مهنة الأب',
  '{{mother_occupation}}': 'مهنة الأم',
  // Student emergency
  '{{emergency_phone}}': 'هاتف الطوارئ',
  '{{emergency_name}}': 'اسم جهة اتصال الطوارئ',
  '{{emergency_relation}}': 'صلة جهة اتصال الطوارئ',
  // Student medical
  '{{medical_conditions}}': 'الحالات الطبية',
  '{{allergies}}': 'الحساسية',
  '{{medications}}': 'الأدوية',
  '{{special_needs}}': 'الاحتياجات الخاصة',
  // Transport
  '{{bus_route}}': 'خط الحافلة',
  '{{transport_mode}}': 'وسيلة النقل',
  '{{pickup_point}}': 'نقطة الاصطحاب',
  '{{drop_point}}': 'نقطة الإنزال',
  // Previous school
  '{{previous_school}}': 'المدرسة السابقة',
  '{{previous_class}}': 'الصف السابق',
  '{{transfer_certificate}}': 'رقم شهادة النقل',
  // Validity/dates
  '{{valid_from}}': 'صالح من',
  '{{valid_until}}': 'صالح حتى',
  '{{issue_date}}': 'تاريخ الإصدار',
  '{{expiry_date}}': 'تاريخ الانتهاء',
  '{{current_date}}': 'التاريخ الحالي',
  '{{current_year}}': 'السنة الحالية',
  // Certificate-only extras (certificate-template.service.ts's CERTIFICATE_EXTRA_TOKENS)
  '{{achievement_title}}': 'عنوان الإنجاز',
  '{{award_title}}': 'عنوان الجائزة',
  '{{issuing_authority}}': 'الجهة المانحة',
  '{{signature_1_name}}': 'اسم التوقيع الأول',
  '{{signature_1_title}}': 'المنصب - التوقيع الأول',
  '{{signature_2_name}}': 'اسم التوقيع الثاني',
  '{{signature_2_title}}': 'المنصب - التوقيع الثاني',
};

/**
 * Swaps each token's label for its Arabic translation when `locale` is 'ar'
 * (falling back to the English label for any token that somehow has none),
 * otherwise returns the English catalog unchanged.
 */
export function localizeTokens(tokens: Record<string, string>, locale?: string): Record<string, string> {
  if (locale !== 'ar') return tokens
  const result: Record<string, string> = {}
  for (const [token, label] of Object.entries(tokens)) {
    result[token] = TOKEN_LABELS_AR[token] || label
  }
  return result
}

interface TemplateConfig {
  fields: Array<{
    id: string;
    label: string;
    token: string;
    type: 'text' | 'image';
    position: { x: number; y: number };
    size: { width: number; height: number };
    style?: {
      fontSize?: number;
      fontWeight?: string;
      fontFamily?: string;
      color?: string;
      align?: string;
    };
  }>;
  layout: {
    width: number;
    height: number;
    orientation: 'portrait' | 'landscape';
  };
  design: {
    backgroundColor: string;
    borderColor: string;
    borderWidth: number;
    borderRadius: number;
    backgroundImage?: string;
  };
  qrCode?: {
    enabled: boolean;
    position: { x: number; y: number };
    size: number;
    data: string; // Template string with tokens
  };
}

export class IdCardTemplateService {
  /**
   * Get all templates for a campus
   */
  async getTemplatesByCampus(campusId: string, userType?: string) {
    let query = supabase
      .from('id_card_templates')
      .select('*')
      .eq('campus_id', campusId)
      .order('created_at', { ascending: false });

    if (userType) {
      query = query.eq('user_type', userType);
    }

    const { data, error } = await query;
    
    if (error) throw new Error(`Failed to fetch templates: ${error.message}`);
    return data;
  }

  /**
   * Get active template for a specific user type
   */
  async getActiveTemplate(campusId: string, userType: string) {
    const { data, error } = await supabase
      .from('id_card_templates')
      .select('*')
      .eq('campus_id', campusId)
      .eq('user_type', userType)
      .eq('is_active', true)
      .single();

    if (error && error.code !== 'PGRST116') { // PGRST116 = no rows returned
      throw new Error(`Failed to fetch active template: ${error.message}`);
    }

    return data;
  }

  /**
   * Get template by ID
   */
  async getTemplateById(templateId: string) {
    const { data, error } = await supabase
      .from('id_card_templates')
      .select('*')
      .eq('id', templateId)
      .single();

    if (error) throw new Error(`Failed to fetch template: ${error.message}`);
    return data;
  }

  /**
   * Create new template
   */
  async createTemplate(
    campusId: string,
    name: string,
    description: string,
    userType: string,
    templateConfig: TemplateConfig,
    createdBy: string,
    occasion?: string
  ) {
    // Validate template config
    this.validateTemplateConfig(templateConfig, userType);

    const { data, error } = await supabase
      .from('id_card_templates')
      .insert({
        campus_id: campusId,
        name,
        description,
        user_type: userType,
        template_config: templateConfig,
        occasion: occasion || 'general',
        is_active: false,
        created_by: createdBy,
      })
      .select()
      .single();

    if (error) throw new Error(`Failed to create template: ${error.message}`);
    return data;
  }

  /**
   * Update template
   */
  async updateTemplate(
    templateId: string,
    updates: {
      name?: string;
      description?: string;
      occasion?: string;
      template_config?: TemplateConfig;
    }
  ) {
    if (updates.template_config) {
      // Get template to validate user type
      const template = await this.getTemplateById(templateId);
      this.validateTemplateConfig(updates.template_config, template.user_type);
    }

    const { data, error } = await supabase
      .from('id_card_templates')
      .update(updates)
      .eq('id', templateId)
      .select()
      .single();

    if (error) throw new Error(`Failed to update template: ${error.message}`);
    return data;
  }

  /**
   * Set template as active (deactivates others of same user type)
   */
  async setActiveTemplate(templateId: string) {
    const template = await this.getTemplateById(templateId);

    // Deactivate all other templates for this user type
    await supabase
      .from('id_card_templates')
      .update({ is_active: false })
      .eq('campus_id', template.campus_id)
      .eq('user_type', template.user_type);

    // Activate this template
    const { data, error } = await supabase
      .from('id_card_templates')
      .update({ is_active: true })
      .eq('id', templateId)
      .select()
      .single();

    if (error) throw new Error(`Failed to activate template: ${error.message}`);
    return data;
  }

  /**
   * Delete template
   */
  async deleteTemplate(templateId: string) {
    const { error } = await supabase
      .from('id_card_templates')
      .delete()
      .eq('id', templateId);

    if (error) throw new Error(`Failed to delete template: ${error.message}`);
    return { success: true };
  }

  /**
   * Validate template configuration
   */
  private validateTemplateConfig(config: TemplateConfig, userType: string) {
    // Templates saved by the drag-and-drop ID Card Designer (admin/id-card page)
    // are a different, self-contained shape/token vocabulary (it resolves its
    // own tokens client-side and supports librarian/parent user types that
    // SUBSTITUTION_TOKENS doesn't define) — skip the form-builder token
    // allowlist check for those.
    if ((config as any)?.__designer) return

    const allowedTokens = Object.keys(SUBSTITUTION_TOKENS[userType as keyof typeof SUBSTITUTION_TOKENS] || {});

    // Check all tokens in fields are valid
    for (const field of config.fields) {
      const tokens = field.token.match(/\{\{[^}]+\}\}/g) || [];
      for (const token of tokens) {
        if (!allowedTokens.includes(token)) {
          throw new Error(`Invalid token "${token}" for user type "${userType}"`);
        }
      }
    }

    // Check QR code data tokens
    if (config.qrCode?.enabled && config.qrCode.data) {
      const tokens = config.qrCode.data.match(/\{\{[^}]+\}\}/g) || [];
      for (const token of tokens) {
        if (!allowedTokens.includes(token)) {
          throw new Error(`Invalid token "${token}" in QR code data for user type "${userType}"`);
        }
      }
    }
  }

  /**
   * Substitute tokens with actual user data
   */
  substituteTokens(template: string, data: Record<string, any>): string {
    let result = template;
    
    // Replace all tokens with actual values
    Object.keys(data).forEach((key) => {
      const token = `{{${key}}}`;
      const value = data[key] !== null && data[key] !== undefined ? String(data[key]) : 'N/A';
      result = result.replace(new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), value);
    });

    // Replace any remaining tokens with 'N/A'
    result = result.replace(/\{\{[^}]+\}\}/g, 'N/A');

    return result;
  }

  /**
   * Generate ID card data for a student
   */
  async generateStudentIdCard(studentId: string) {
    // Fetch student with all related data
    const { data: student, error: studentError } = await supabase
      .from('students')
      .select('*')
      .eq('id', studentId)
      .single();

    if (studentError) throw new Error(`Failed to fetch student: ${studentError.message}`);

    // Fetch profile
    const { data: profile } = await supabase
      .from('profiles')
      .select(`${SAFE_PROFILE_COLUMNS}, address`)
      .eq('id', student.profile_id)
      .single();

    // Fetch section (students in a section-less grade have no section_id at
    // all — see grade_levels/sections docs in academics.service.ts — so this
    // can legitimately come back null; grade level is resolved separately
    // below rather than solely through this join).
    const { data: section } = student.section_id
      ? await supabase
          .from('sections')
          .select('*, grade_levels(*)')
          .eq('id', student.section_id)
          .single()
      : { data: null };

    // Grade level: prefer the section's grade (keeps it consistent with
    // whatever section the student is actually placed in), fall back to the
    // student's own grade_level_id for section-less grades — without this
    // fallback, a section-less student's ID card/profile always showed a
    // blank grade level even though students.grade_level_id was set.
    let gradeLevelName = section?.grade_levels?.name || '';
    if (!gradeLevelName && student.grade_level_id) {
      const { data: gradeLevel } = await supabase
        .from('grade_levels')
        .select('name')
        .eq('id', student.grade_level_id)
        .single();
      gradeLevelName = gradeLevel?.name || '';
    }

    // Fetch campus (campus is also a school record)
    const { data: campus } = await supabase
      .from('schools')
      .select('*')
      .eq('id', student.school_id)
      .single();

    // Fetch parent school if this is a campus
    const { data: school } = campus?.parent_school_id ? await supabase
      .from('schools')
      .select('*')
      .eq('id', campus.parent_school_id)
      .single() : { data: campus };

    // Fetch parent info via parent_student_links (active links only)
    const { data: parentLinks } = await supabase
      .from('parent_student_links')
      .select(`
        parent:parents!inner(
          profile:profiles!inner(first_name, last_name, phone)
        )
      `)
      .eq('student_id', studentId)
      .eq('is_active', true)
      .limit(1);

    const firstParentProfile = (parentLinks?.[0] as any)?.parent?.profile;

    // DOB: custom_fields takes priority (where the student form stores it), fallback to profile
    const dateOfBirth =
      (student.custom_fields as any)?.personal?.date_of_birth ||
      profile?.date_of_birth ||
      '';

    // Prepare data object for substitution
    const userData = {
      first_name: profile?.first_name || '',
      last_name: profile?.last_name || '',
      email: profile?.email || '',
      phone: profile?.phone || '',
      date_of_birth: dateOfBirth,
      gender: (student.custom_fields as any)?.personal?.gender || profile?.gender || '',
      address: (student.custom_fields as any)?.personal?.address || profile?.address || '',
      photo_url: (profile as any)?.photo_url || '',
      student_id: student.student_id || '',
      admission_number: student.admission_number || '',
      admission_date: student.created_at ? new Date(student.created_at).toLocaleDateString() : '',
      section: section?.name || '',
      grade_level: gradeLevelName,
      roll_number: student.roll_number || '',
      blood_group: student.blood_group || '',
      parent_name: firstParentProfile
        ? `${firstParentProfile.first_name || ''} ${firstParentProfile.last_name || ''}`.trim()
        : '',
      parent_phone: firstParentProfile?.phone || '',
      emergency_contact: student.emergency_contact || '',
      campus_name: campus?.name || '',
      campus_address: campus?.address || '',
      campus_phone: campus?.phone || '',
      campus_code: campus?.code || '',
      school_name: school?.name || '',
      school_address: school?.address || '',
      school_phone: school?.phone || '',
      school_logo: school?.logo_url || '',
    };

    // Get active template (student.school_id is their campus)
    const template = await this.getActiveTemplate(student.school_id, 'student');
    if (!template) {
      throw new Error('No active student ID card template found for this campus');
    }

    // Substitute tokens in template config
    const processedTemplate = this.processTemplate(template.template_config, userData);

    return {
      ...template,
      template_config: processedTemplate,
      user_data: userData,
    };
  }

  /**
   * Generate ID card data for a teacher
   */
  async generateTeacherIdCard(teacherId: string) {
    // Fetch teacher with all related data
    const { data: teacher, error: teacherError } = await supabase
      .from('teachers')
      .select('*')
      .eq('id', teacherId)
      .single();

    if (teacherError) throw new Error(`Failed to fetch teacher: ${teacherError.message}`);

    // Fetch profile
    const { data: profile } = await supabase
      .from('profiles')
      .select(`${SAFE_PROFILE_COLUMNS}, address`)
      .eq('id', teacher.profile_id)
      .single();

    // Fetch campus (campus is also a school record)
    const { data: campus } = await supabase
      .from('schools')
      .select('*')
      .eq('id', teacher.school_id)
      .single();

    // Fetch parent school if this is a campus
    const { data: school } = campus?.parent_school_id ? await supabase
      .from('schools')
      .select('*')
      .eq('id', campus.parent_school_id)
      .single() : { data: campus };

    // Fetch subjects
    const { data: assignments } = await supabase
      .from('teacher_subject_assignments')
      .select('subjects(name)')
      .eq('teacher_id', teacherId);

    const subjects = assignments?.map((a: any) => a.subjects?.name).filter(Boolean).join(', ') || '';

    // Prepare data object
    const userData = {
      first_name: profile?.first_name || '',
      last_name: profile?.last_name || '',
      email: profile?.email || '',
      phone: profile?.phone || '',
      date_of_birth: profile?.date_of_birth || '',
      gender: profile?.gender || '',
      address: profile?.address || '',
      photo_url: (profile as any)?.photo_url || '',
      employee_id: teacher.employee_id || '',
      designation: teacher.designation || '',
      department: teacher.department || '',
      subjects: subjects,
      joining_date: teacher.joining_date ? new Date(teacher.joining_date).toLocaleDateString() : '',
      qualification: teacher.qualification || '',
      specialization: teacher.specialization || '',
      experience: teacher.experience_years ? `${teacher.experience_years} years` : '',
      blood_group: teacher.blood_group || '',
      emergency_contact: teacher.emergency_contact || '',
      campus_name: campus?.name || '',
      campus_address: campus?.address || '',
      campus_phone: campus?.phone || '',
      campus_code: campus?.code || '',
      school_name: school?.name || '',
      school_address: school?.address || '',
      school_phone: school?.phone || '',
      school_logo: school?.logo_url || '',
    };

    // Get active template (teacher.school_id is their campus)
    const template = await this.getActiveTemplate(teacher.school_id, 'teacher');
    if (!template) {
      throw new Error('No active teacher ID card template found for this campus');
    }

    // Process template
    const processedTemplate = this.processTemplate(template.template_config, userData);

    return {
      ...template,
      template_config: processedTemplate,
      user_data: userData,
    };
  }

  /**
   * Generate ID card data for staff
   */
  async generateStaffIdCard(staffId: string) {
    // Fetch staff with all related data
    const { data: staff, error: staffError } = await supabase
      .from('staff')
      .select('*')
      .eq('id', staffId)
      .single();

    if (staffError) throw new Error(`Failed to fetch staff: ${staffError.message}`);

    // Fetch profile
    const { data: profile } = await supabase
      .from('profiles')
      .select(`${SAFE_PROFILE_COLUMNS}, address`)
      .eq('id', staff.profile_id)
      .single();

    // Fetch campus (campus is also a school record)
    const { data: campus } = await supabase
      .from('schools')
      .select('*')
      .eq('id', staff.school_id)
      .single();

    // Fetch parent school if this is a campus
    const { data: school } = campus?.parent_school_id ? await supabase
      .from('schools')
      .select('*')
      .eq('id', campus.parent_school_id)
      .single() : { data: campus };

    // Prepare data object
    const userData = {
      first_name: profile?.first_name || '',
      last_name: profile?.last_name || '',
      email: profile?.email || '',
      phone: profile?.phone || '',
      date_of_birth: profile?.date_of_birth || '',
      gender: profile?.gender || '',
      address: profile?.address || '',
      photo_url: (profile as any)?.photo_url || '',
      employee_id: staff.employee_id || '',
      role: staff.role || '',
      department: staff.department || '',
      joining_date: staff.joining_date ? new Date(staff.joining_date).toLocaleDateString() : '',
      qualification: staff.qualification || '',
      blood_group: staff.blood_group || '',
      emergency_contact: staff.emergency_contact || '',
      campus_name: campus?.name || '',
      campus_address: campus?.address || '',
      campus_phone: campus?.phone || '',
      campus_code: campus?.code || '',
      school_name: school?.name || '',
      school_address: school?.address || '',
      school_phone: school?.phone || '',
      school_logo: school?.logo_url || '',
    };

    // Get active template (staff.school_id is their campus)
    const template = await this.getActiveTemplate(staff.school_id, 'staff');
    if (!template) {
      throw new Error('No active staff ID card template found for this campus');
    }

    // Process template
    const processedTemplate = this.processTemplate(template.template_config, userData);

    return {
      ...template,
      template_config: processedTemplate,
      user_data: userData,
    };
  }

  /**
   * Process template by substituting all tokens
   */
  private processTemplate(templateConfig: TemplateConfig, userData: Record<string, any>): TemplateConfig {
    const processed = JSON.parse(JSON.stringify(templateConfig)); // Deep clone

    // Process fields
    processed.fields = processed.fields.map((field: any) => ({
      ...field,
      token: this.substituteTokens(field.token, userData),
    }));

    // Process QR code data
    if (processed.qrCode?.enabled && processed.qrCode.data) {
      processed.qrCode.data = this.substituteTokens(processed.qrCode.data, userData);
    }

    return processed;
  }

  /**
   * Get available tokens for a user type (static tokens)
   */
  getAvailableTokens(userType: string, locale?: string) {
    return localizeTokens(SUBSTITUTION_TOKENS[userType as keyof typeof SUBSTITUTION_TOKENS] || {}, locale);
  }

  /**
   * Get available tokens for a user type including custom fields from database
   */
  async getAvailableTokensWithCustomFields(userType: string, schoolId: string, locale?: string) {
    // Get static tokens
    const staticTokens = localizeTokens(SUBSTITUTION_TOKENS[userType as keyof typeof SUBSTITUTION_TOKENS] || {}, locale);

    // Map entity type
    const entityType = userType === 'student' ? 'student' : userType === 'teacher' ? 'teacher' : 'staff';

    // Fetch custom field definitions for this school
    const { data: customFields, error } = await supabase
      .from('custom_field_definitions')
      .select('field_name, label, label_ar, category_id, field_type')
      .eq('school_id', schoolId)
      .eq('entity_type', entityType)
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error) {
      console.error('Error fetching custom fields:', error);
      return staticTokens;
    }

    // Convert custom fields to tokens — each field already carries whatever
    // Arabic translation the school set on the Custom Fields admin page
    // (custom_field_definitions.label_ar), same source used everywhere else
    // custom field labels are localized (see signup-links.controller.ts).
    const isAr = locale === 'ar'
    const customPrefix = isAr ? 'مخصص' : 'Custom'
    const customTokens: Record<string, string> = {};
    if (customFields && customFields.length > 0) {
      customFields.forEach(field => {
        // Create a token key from field_name (e.g., "parent_occupation" -> "{{custom_parent_occupation}}")
        const tokenKey = `{{custom_${field.field_name}}}`;
        const label = isAr ? (field.label_ar || field.label) : field.label
        customTokens[tokenKey] = `${customPrefix}: ${label}`;
      });
    }

    // Merge static tokens with custom tokens
    return {
      ...staticTokens,
      // Add a separator
      '{{---}}': isAr ? '--- حقول مخصصة ---' : '--- Custom Fields ---',
      ...customTokens
    };
  }
}

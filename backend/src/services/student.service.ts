import { supabase } from '../config/supabase'
import { SAFE_PROFILE_COLUMNS } from '../utils/profile-columns'
import bcrypt from 'bcrypt'
import { Student, CreateStudentDTO, UpdateStudentDTO } from '../types'
import { generateCredentials, applyCredentialUpdate, writeProfileWithUsername } from './username.service'
import { encryptSecret } from '../utils/crypto'
import { generatePlaceholderEmail, redactPlaceholderEmail, withRedactedEmail } from '../utils/email.util'
import { getCurrentAcademicYear } from './academics.service'
import { canWriteConfidentialFamilyStatus } from '../utils/confidential-family-status'

/**
 * Redacts a placeholder email on a profile object nested under `.profile`,
 * used for records shaped like `{ ...student, profile: { ...profileFields } }`.
 */
function redactProfileEmail<T extends { profile?: { email?: string | null } | null }>(record: T): T {
  if (!record) return record
  if (record.profile) return { ...record, profile: withRedactedEmail(record.profile) }
  return record
}

/**
 * Builds a student_id -> sibling_count map for a school, where "sibling"
 * means another active student sharing at least one active guardian via
 * parent_student_links (the same relationship count_siblings() in the DB
 * uses for fee-discount logic — this mirrors it in application code so the
 * result can be batch-attached to a whole page of students in one query
 * instead of one RPC call per row).
 */
export async function getSiblingCountMap(schoolId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from('parent_student_links')
    .select('student_id, parent_id, students!inner(school_id)')
    .eq('students.school_id', schoolId)
    .eq('is_active', true)

  if (error || !data) {
    if (error) console.error('Failed to load sibling links:', error.message)
    return new Map()
  }

  const studentsByParent = new Map<string, Set<string>>()
  for (const row of data as any[]) {
    if (!row.parent_id || !row.student_id) continue
    if (!studentsByParent.has(row.parent_id)) studentsByParent.set(row.parent_id, new Set())
    studentsByParent.get(row.parent_id)!.add(row.student_id)
  }

  const siblingSetByStudent = new Map<string, Set<string>>()
  for (const siblingSet of studentsByParent.values()) {
    if (siblingSet.size < 2) continue
    for (const studentId of siblingSet) {
      if (!siblingSetByStudent.has(studentId)) siblingSetByStudent.set(studentId, new Set())
      const targetSet = siblingSetByStudent.get(studentId)!
      for (const otherId of siblingSet) {
        if (otherId !== studentId) targetSet.add(otherId)
      }
    }
  }

  const result = new Map<string, number>()
  for (const [studentId, siblings] of siblingSetByStudent) {
    result.set(studentId, siblings.size)
  }
  return result
}

const REPORT_CARD_FIELDS = ['nationality', 'mother_name', 'place_of_birth', 'registration_number', 'enrollment_status', 'registration_type'] as const
// Columns from migrations/jahbadh_wave2.sql, limited to the values its CHECK constraints allow.
const REPORT_CARD_ENUMS: Partial<Record<(typeof REPORT_CARD_FIELDS)[number], readonly string[]>> = {
  enrollment_status: ['مستجد', 'معيد'],
  registration_type: ['نظامي', 'منازل'],
}

/**
 * Report-card fields (Jahbadh grades). Only keys the caller sent are written, so saving a student
 * keeps working on a database where migrations/jahbadh_grades.sql has not been run yet.
 * On update an empty string clears the field.
 */
/**
 * The add/edit forms put the admission date in custom_fields.academic; the students column
 * (used by enrollment start dates and admission reports) stayed null. Returns the date to
 * write to the column, or undefined when the payload carries none.
 */
export function admissionDateOf(data: { admission_date?: unknown; custom_fields?: unknown }): string | null | undefined {
  const cf = data.custom_fields as { academic?: { admission_date?: unknown } } | undefined
  const raw = data.admission_date !== undefined ? data.admission_date : cf?.academic?.admission_date
  if (raw === undefined) return undefined
  if (raw === null || raw === '') return null
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : undefined
}

function reportCardFields(data: Partial<Record<(typeof REPORT_CARD_FIELDS)[number], string | null>>, update = false) {
  const out: Record<string, string | null> = {}
  for (const k of REPORT_CARD_FIELDS) {
    const v = data[k]
    if (v === undefined) continue
    let trimmed = typeof v === 'string' ? v.trim() : null
    const allowed = REPORT_CARD_ENUMS[k]
    if (trimmed && allowed && !allowed.includes(trimmed)) trimmed = null
    if (trimmed || update) out[k] = trimmed || null
  }
  return out
}

export type StudentSortKey = 'student_number' | 'name' | 'grade' | 'status' | 'contact'

const studentSortCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

/**
 * Mirrors the frontend's getStudentSortValue() in student-info/page.tsx —
 * same columns, same semantics — so "sort by grade" etc. means the same
 * thing here as it does in the UI. Sorting MUST happen here, before
 * pagination slices the result set, not client-side on an already-paginated
 * page (that only reorders whichever students happened to land on a given
 * page, which is what caused students of the same grade to be scattered
 * across non-adjacent pages instead of grouped together).
 */
function getStudentSortValue(student: any, key: StudentSortKey): string | number {
  switch (key) {
    case 'student_number': return student.student_number || ''
    case 'name': return `${student.profile?.first_name || ''} ${student.profile?.last_name || ''}`.trim()
    // Sort by the grade's own order_index (the same column every other part
    // of the app — academics dropdowns, rollover, subjects — orders grades
    // by), not by the grade name text. Text sorting put "Grade 1" ahead of
    // "Grade 7" but scattered anything whose name doesn't sort the same as
    // its pedagogical order (e.g. KG1/KG2 ahead of Grade 1..12, or a grade
    // renamed without renumbering). Students with no grade assigned sort
    // last regardless of direction.
    case 'grade': return student.grade?.order_index ?? Number.POSITIVE_INFINITY
    case 'status': return student.profile?.is_active ? 'active' : 'inactive'
    case 'contact': return student.profile?.phone || ''
    default: return ''
  }
}

function sortStudents<T>(rows: T[], sortKey: StudentSortKey, sortDir: 'asc' | 'desc'): T[] {
  const sorted = rows.slice().sort((a, b) => {
    const av = getStudentSortValue(a, sortKey)
    const bv = getStudentSortValue(b, sortKey)
    const cmp = typeof av === 'string' && typeof bv === 'string'
      ? studentSortCollator.compare(av, bv)
      : Number(av) - Number(bv)
    return sortDir === 'asc' ? cmp : -cmp
  })
  return sorted
}

export class StudentService {
  /**
   * Generate a student number that's unique within the school, retrying on
   * collision (mirrors the loop shape of generateUniqueUsername).
   */
  async generateUniqueStudentNumber(schoolId: string): Promise<string> {
    for (let i = 0; i < 20; i++) {
      const candidate = Math.floor(100000 + Math.random() * 900000).toString()
      const existing = await this.getStudentByNumber(candidate, schoolId)
      if (!existing) return candidate
    }
    throw new Error('Unable to generate unique student number after 20 attempts')
  }

  /**
   * Get all students for a specific school with pagination and search
   * Enforces tenant isolation via school_id
   */
  async getStudents(
    schoolId: string,
    page: number = 1,
    limit: number = 10,
    search?: string,
    gradeLevel?: string | string[],
    sectionIds?: string[],
    isActive?: boolean,
    sortKey: StudentSortKey = 'name',
    sortDir: 'asc' | 'desc' = 'asc',
    hasSiblings?: boolean
  ) {
    const offset = (page - 1) * limit

    // Loaded whenever a sibling filter is active, or unconditionally so the
    // "family" badge (sibling_count) can be shown in the UI even without
    // filtering by it. School rosters are small enough (see the in-memory
    // sort/paginate note below) for this extra query to be cheap.
    const siblingCountMap = await getSiblingCountMap(schoolId)

    // Resolve grade level name(s) to id(s) up front. Filtering must go through
    // grade_level_id — the legacy students.grade_level text column is written
    // once at creation and goes stale on transfer/promotion (see the same
    // note in school-dashboard.service.ts), so students can have a correct
    // grade_level_id while grade_level no longer matches the grade's live name.
    let gradeLevelIds: string[] | undefined
    if (gradeLevel) {
      const items = Array.isArray(gradeLevel) ? gradeLevel : [gradeLevel]
      const isUUID = (str: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)
      const directIds = items.filter(isUUID)
      const names = items.filter(n => !isUUID(n))

      const resolvedIds = [...directIds]
      if (names.length > 0) {
        const { data: grades, error: gradesError } = await supabase
          .from('grade_levels')
          .select('id')
          .or(`school_id.eq.${schoolId},campus_id.eq.${schoolId}`)
          .in('name', names)

        if (gradesError) {
          console.error('Failed to resolve grade level filter:', gradesError.message)
        } else if (grades) {
          resolvedIds.push(...grades.map((g: any) => g.id))
        }
      }

      gradeLevelIds = Array.from(new Set(resolvedIds))
      // No matching grade levels — short-circuit to an empty result instead
      // of falling through to an unfiltered query.
      if (gradeLevelIds.length === 0) {
        return { students: [], pagination: { total: 0, page, limit, totalPages: 0 } }
      }
    }

    // Use optimized database search function for library operations when searching.
    // Skipped entirely when a section filter is active: search_students_for_library's
    // RETURNS TABLE has no section_id column in any deployed version of this function
    // (confirmed against both the migration file and the live schema), so a section
    // filter can't be honored here — falling through to the standard query below
    // (which does support .in('section_id', ...)) is safer than silently ignoring
    // the filter or matching nothing.
    if (search && search.trim() && !sectionIds?.length) {
      try {
        const { data: searchResults, error: searchError } = await supabase.rpc(
          'search_students_for_library',
          {
            p_school_id: schoolId,
            p_search: search.trim(),
            p_limit: 100 // Fetch more for client-side grade filtering if needed
          }
        );

        if (searchError) {
          console.error('Optimized search error, falling back:', searchError);
          // Fall through to standard query
        } else {
          // Apply grade filter client-side if needed (by resolved grade_level_id,
          // not the stale grade_level text column — see note above)
          let filtered = searchResults || [];
          if (gradeLevelIds) {
            const gradeIdSet = new Set(gradeLevelIds);
            filtered = filtered.filter((s: any) => gradeIdSet.has(s.grade_level_id));
          }
          if (isActive !== undefined) {
            filtered = filtered.filter((s: any) => !!s.is_active === isActive);
          }
          if (hasSiblings !== undefined) {
            filtered = filtered.filter((s: any) =>
              hasSiblings ? siblingCountMap.has(s.student_id) : !siblingCountMap.has(s.student_id)
            );
          }

          // Sorting by grade needs order_index (the same column every other
          // grade sort/dropdown in the app uses), but this RPC only returns
          // grade_level_id, not order_index — look it up so "sort by grade"
          // means the same pedagogical order here as it does everywhere else
          // instead of falling back to alphabetical-by-name.
          let gradeOrderById: Map<string, number> | undefined
          if (sortKey === 'grade') {
            const idsToLookUp = Array.from(new Set(
              filtered.map((s: any) => s.grade_level_id).filter(Boolean)
            ))
            if (idsToLookUp.length > 0) {
              const { data: gradeRows, error: gradeOrderError } = await supabase
                .from('grade_levels')
                .select('id, order_index')
                .in('id', idsToLookUp)
              if (gradeOrderError) {
                console.error('Failed to resolve grade order for sorting:', gradeOrderError.message)
              } else {
                gradeOrderById = new Map((gradeRows || []).map((g: any) => [g.id, g.order_index]))
              }
            }
          }

          // Sort before paginating — this RPC returns flat rows (first_name/
          // grade_level directly, not nested under .profile/.grade like the
          // standard query below), so it needs its own adapter rather than
          // reusing getStudentSortValue()'s nested-shape lookups.
          const sortedFiltered = filtered.slice().sort((a: any, b: any) => {
            const valueFor = (s: any) => {
              switch (sortKey) {
                case 'student_number': return s.student_number || ''
                case 'name': return `${s.first_name || ''} ${s.last_name || ''}`.trim()
                case 'grade': return gradeOrderById?.get(s.grade_level_id) ?? Number.POSITIVE_INFINITY
                case 'status': return s.is_active ? 'active' : 'inactive'
                case 'contact': return s.phone || ''
                default: return ''
              }
            }
            const av = valueFor(a)
            const bv = valueFor(b)
            const cmp = typeof av === 'number' && typeof bv === 'number'
              ? av - bv
              : studentSortCollator.compare(String(av), String(bv))
            return sortDir === 'asc' ? cmp : -cmp
          })

          // Apply pagination
          const total = sortedFiltered.length;
          const paginatedData = sortedFiltered.slice(offset, offset + limit);

          // Get all student IDs for batch parent links query
          const studentIds = paginatedData.map((s: any) => s.student_id);

          // Fetch parent links for ALL students in ONE query (fixes N+1 problem)
          const { data: parentLinksData } = await supabase
            .from('parent_student_links')
            .select(`
              student_id,
              parent:parents(
                id,
                profile:profiles(
                  first_name,
                  last_name,
                  email,
                  phone
                )
              ),
              relationship,
              relation_type
            `)
            .in('student_id', studentIds)
            .eq('is_active', true);

          // Create a map of student_id -> parent_links for quick lookup
          const parentLinksMap = new Map<string, any[]>();
          (parentLinksData || []).forEach((link: any) => {
            if (!parentLinksMap.has(link.student_id)) {
              parentLinksMap.set(link.student_id, []);
            }
            parentLinksMap.get(link.student_id)!.push(link);
          });

          // Enrich student data with parent links
          const enrichedData = paginatedData.map((student: any) => redactProfileEmail({
            id: student.student_id,
            student_number: student.student_number,
            grade_level: student.grade_level,
            grade_level_id: student.grade_level_id,
            grade_levels: student.grade_level_id ? { name: student.grade_level } : undefined,
            profile_id: student.profile_id,
            school_id: schoolId,
            profile: {
              id: student.profile_id,
              first_name: student.first_name,
              last_name: student.last_name,
              email: student.email,
              is_active: student.is_active
            },
            parent_links: parentLinksMap.get(student.student_id) || [],
            sibling_count: siblingCountMap.get(student.student_id) || 0
          }));

          return {
            students: enrichedData,
            pagination: {
              total,
              page,
              limit,
              totalPages: Math.ceil(total / limit)
            }
          };
        }
      } catch (err) {
        console.error('Search function not available, using standard query:', err);
        // Fall through to standard query
      }
    }

    // Standard query (no search, or the search_students_for_library RPC
    // above failed/was skipped). This path previously ignored `search`
    // entirely whenever reached — since the RPC is currently broken for
    // every call (a schema-vs-function-signature mismatch, unrelated to
    // this fix), that meant the main Students list's search box silently
    // returned every student instead of filtering, whatever term was typed.
    //
    // Resolve matching student ids in two queries — one against the base
    // table's student_number, one against the joined profiles' name columns
    // — rather than one combined filter, since PostgREST can't OR a
    // base-table column together with an embedded-table column in a single
    // filter (same constraint and the same two-query fix already applied in
    // library.service.ts::searchStudents).
    let searchMatchedIds: string[] | null = null
    if (search && search.trim()) {
      const term = search.trim()
      const [byNumber, byName] = await Promise.all([
        supabase.from('students').select('id').eq('school_id', schoolId).ilike('student_number', `%${term}%`),
        supabase
          .from('students')
          .select('id, profile:profiles!inner(id)')
          .eq('school_id', schoolId)
          .or(
            `first_name.ilike.%${term}%,last_name.ilike.%${term}%,father_name.ilike.%${term}%,grandfather_name.ilike.%${term}%,email.ilike.%${term}%`,
            { foreignTable: 'profiles' }
          ),
      ])

      if (byNumber.error) throw new Error(`Failed to search students by number: ${byNumber.error.message}`)
      if (byName.error) throw new Error(`Failed to search students by name: ${byName.error.message}`)

      searchMatchedIds = Array.from(new Set([
        ...(byNumber.data || []).map((s: any) => s.id as string),
        ...(byName.data || []).map((s: any) => s.id as string),
      ]))

      // No matches at all — short-circuit instead of falling through to an
      // unfiltered query.
      if (searchMatchedIds.length === 0) {
        return { students: [], pagination: { total: 0, page, limit, totalPages: 0 } }
      }
    }

    let query = supabase
      .from('students')
      .select(`
        *,
        profile:profiles${isActive !== undefined ? '!inner' : ''}(
          id,
          first_name,
          last_name,
          father_name,
          grandfather_name,
          email,
          phone,
          gender,
          date_of_birth,
          national_id,
          avatar_url,
          profile_photo_url,
          username,
          is_active
        ),
        grade:grade_levels!grade_level_id(
          id,
          name,
          order_index
        ),
        section:sections!section_id(
          id,
          name
        ),
        parent_links:parent_student_links(
          parent:parents(
            id,
            profile:profiles(
              first_name,
              last_name,
              email,
              phone
            )
          ),
          relationship,
          relation_type
        )
      `)
      .eq('school_id', schoolId)
      // No .order() here — PostgREST on this instance silently ignores
      // ordering by a column on an embedded relation (profile.first_name),
      // regardless of !inner or referencedTable syntax (verified directly
      // against PostgREST, not just via supabase-js). Sorted in application
      // code below instead, which also sorts correctly for Arabic and mixed
      // Arabic/English rosters via Intl-aware localeCompare.

    // Apply grade filter (by resolved grade_level_id, not the stale
    // grade_level text column — see note above)
    if (gradeLevelIds) {
      query = query.in('grade_level_id', gradeLevelIds)
    }

    // Apply section filter
    if (sectionIds?.length) {
      query = query.in('section_id', sectionIds)
    }

    // The search match (searchMatchedIds) is applied in memory after the fetch: a `.in('id', ...)`
    // with hundreds of uuids makes the request URL too long ("fetch failed", HTTP 500).

    // Apply active/inactive filter (requires inner join on profile, added above)
    if (isActive !== undefined) {
      query = query.eq('profile.is_active', isActive)
    }

    // Apply the "has siblings" family filter (by id, resolved from
    // siblingCountMap above rather than a query-level filter, since the
    // relationship spans parent_student_links rather than a column on
    // students itself).
    if (hasSiblings !== undefined) {
      const siblingIds = Array.from(siblingCountMap.keys())
      if (hasSiblings) {
        if (siblingIds.length === 0) {
          return { students: [], pagination: { total: 0, page, limit, totalPages: 0 } }
        }
      }
      // Applied in memory below (same URL-length reason as the search ids).
    }

    // Fetch all matching rows (no server-side pagination/count) so sorting
    // can happen correctly in application code, then paginate in memory —
    // school rosters are small enough (dozens to low hundreds) for this to
    // be cheap, and it avoids depending on a PostgREST ordering feature that
    // doesn't work on this instance for embedded-relation columns.
    const { data, error } = await query

    if (error) {
      throw new Error(`Failed to fetch students: ${error.message}`)
    }

    let rows: any[] = data || []
    if (searchMatchedIds) {
      const matched = new Set(searchMatchedIds)
      rows = rows.filter((r) => matched.has(r.id))
    }
    if (hasSiblings !== undefined) {
      rows = rows.filter((r) => siblingCountMap.has(r.id) === hasSiblings)
    }

    const sorted = sortStudents(rows, sortKey, sortDir)

    const total = sorted.length
    const paginated = sorted.slice(offset, offset + limit)

    return {
      students: paginated.map((student: any) => redactProfileEmail({
        ...student,
        sibling_count: siblingCountMap.get(student.id) || 0
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    }
  }

  /**
   * Get a single student by ID with tenant isolation
   */
  async getStudentById(studentId: string, schoolId: string): Promise<Student | null> {
    const { data, error } = await supabase
      .from('students')
      .select(`
        *,
        profile:profiles(
          id,
          first_name,
          last_name,
          father_name,
          grandfather_name,
          email,
          phone,
          gender,
          date_of_birth,
          national_id,
          avatar_url,
          profile_photo_url,
          is_active,
          role,
          username
        ),
        parent_links:parent_student_links(
          is_active,
          relationship,
          relation_type,
          parent:parents(
            id,
            profile_id,
            profile:profiles(
              first_name,
              last_name,
              email,
              phone
            )
          )
        )
      `)
      .eq('id', studentId)
      .eq('school_id', schoolId)
      .single()

    if (error) {
      if (error.code === 'PGRST116') {
        return null
      }
      throw new Error(`Failed to fetch student: ${error.message}`)
    }

    if (data?.parent_links) {
      data.parent_links = (data.parent_links as any[]).filter(link => link.is_active !== false)
    }

    // Fetch last_sign_in_at from Supabase auth
    let last_sign_in: string | null = null
    if (data?.profile_id) {
      const { data: authUser } = await supabase.auth.admin.getUserById(data.profile_id)
      last_sign_in = authUser?.user?.last_sign_in_at ?? null
    }

    return redactProfileEmail({ ...data, last_sign_in })
  }

  /**
   * Check if a student exists and belongs to a school (for updates)
   */
  async checkStudentOwnership(studentId: string, schoolId: string): Promise<boolean> {
    const { data, error } = await supabase
      .from('students')
      .select('id')
      .eq('id', studentId)
      .eq('school_id', schoolId)
      .single()

    return !error && !!data
  }

  /**
   * Get student by student number with tenant isolation
   */
  async getStudentByNumber(studentNumber: string, schoolId: string): Promise<Student | null> {
    const { data, error } = await supabase
      .from('students')
      .select(`
        *,
        profile:profiles(${SAFE_PROFILE_COLUMNS}),
        grade:grade_levels!grade_level_id(id, name),
        section:sections!section_id(id, name)
      `)
      .eq('student_number', studentNumber)
      .eq('school_id', schoolId)
      .single()

    if (error) {
      if (error.code === 'PGRST116') {
        return null
      }
      throw new Error(`Failed to fetch student: ${error.message}`)
    }

    return redactProfileEmail(data)
  }

  /**
   * Create a new student with tenant isolation
   * If profile_id not provided, creates a new profile first
   */
  async createStudent(studentData: CreateStudentDTO): Promise<Student & { generated_username?: string; generated_password?: string }> {
    let profileId = studentData.profile_id
    let generatedUsername: string | undefined
    let generatedPassword: string | undefined

    // Create profile if not provided
    if (!profileId && studentData.first_name && studentData.last_name) {
      // Email is optional for student creation. Supabase Auth still requires
      // an email on every auth.users row (and login always resolves through
      // it), so when no real email is given we generate a synthetic
      // placeholder that is never shown to the frontend or emailed to.
      const emailForAuth = (studentData.email && studentData.email.trim()) ||
        generatePlaceholderEmail(studentData.first_name, studentData.last_name)

      let username = studentData.username
      let plainPassword = studentData.password
      if (!plainPassword) {
        const credentials = await generateCredentials()
        username = username || credentials.username
        plainPassword = credentials.plainPassword
        generatedUsername = credentials.username
        generatedPassword = credentials.plainPassword
      }

      // Create auth user first (this creates the user in auth.users)
      const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email: emailForAuth,
        password: plainPassword,
        email_confirm: true, // Auto-confirm email
        user_metadata: {
          first_name: studentData.first_name,
          last_name: studentData.last_name,
          role: 'student'
        }
      })

      if (authError || !authUser.user) {
        throw new Error(`Failed to create auth user: ${authError?.message || 'Unknown error'}`)
      }

      profileId = authUser.user.id

      const hashedPassword = generatedPassword ? await bcrypt.hash(generatedPassword, 10) : undefined

      // Now create/update the profile with the auth user's ID
      const createdProfileId = profileId
      const { data: newProfile, error: profileError } = await writeProfileWithUsername(username || studentData.student_number || null, (uname) => supabase
        .from('profiles')
        .upsert({
          id: createdProfileId,
          school_id: studentData.school_id,
          role: 'student',
          first_name: studentData.first_name,
          father_name: studentData.father_name,
          grandfather_name: studentData.grandfather_name,
          last_name: studentData.last_name,
          email: emailForAuth,
          phone: studentData.phone,
          profile_photo_url: studentData.profile_photo_url,
          username: uname,
          gender: studentData.gender,
          date_of_birth: studentData.date_of_birth,
          national_id: studentData.national_id,
          ...(hashedPassword ? {
            system_password: hashedPassword,
            login_password_enc: encryptSecret(generatedPassword!),
            force_password_change: true,
            username_generated_at: new Date().toISOString()
          } : {}),
          is_active: true
        })
        .select('id')
        .single())

      if (profileError) {
        // If profile creation fails, try to clean up the auth user
        await supabase.auth.admin.deleteUser(profileId)
        throw new Error(`Failed to create profile: ${profileError.message}`)
      }

      profileId = newProfile.id
    }

    if (!profileId) {
      throw new Error('profile_id or profile data (first_name, last_name) is required')
    }

    // Auto-generate a student number if not provided
    const studentNumber = studentData.student_number || await this.generateUniqueStudentNumber(studentData.school_id)

    // Check if student number already exists in this school
    const existing = await this.getStudentByNumber(studentNumber, studentData.school_id)
    if (existing) {
      throw new Error('Student number already exists in this school')
    }

    // Create student record
    const { data, error } = await supabase
      .from('students')
      .insert({
        profile_id: profileId,
        school_id: studentData.school_id,
        student_number: studentNumber,
        grade_level: studentData.grade_level, // Legacy field
        grade_level_id: studentData.grade_level_id, // New: UUID reference
        section_id: studentData.section_id, // New: UUID reference (triggers auto-update)
        confidential_family_status: studentData.confidential_family_status || 'NONE',
        medical_info: studentData.medical_info || {},
        custom_fields: studentData.custom_fields || {},
        ...reportCardFields(studentData),
        admission_date: admissionDateOf(studentData) ?? null,
      })
      .select(`
        *,
        profile:profiles(${SAFE_PROFILE_COLUMNS})
      `)
      .single()

    if (error) {
      throw new Error(`Failed to create student: ${error.message}`)
    }

    // Create the current-year enrollment record so this student is picked up
    // by year-scoped reporting (dashboard counts, class rosters) and by
    // year-end rollover, both of which read student_enrollment rather than
    // the legacy students.grade_level_id/section_id snapshot.
    await this.enrollInCurrentYear(data.id, studentData)

    // Link parent if provided in custom_fields
    const linkedParentId = studentData.custom_fields?.family?.linked_parent_id
    const parentRelationType = studentData.custom_fields?.family?.parent_relation_type || 'other'

    if (linkedParentId && data.id) {
      try {
        await supabase
          .from('parent_student_links')
          .insert({
            parent_id: linkedParentId,
            student_id: data.id,
            relationship: parentRelationType === 'both' ? 'Both Parents' :
              parentRelationType === 'father' ? 'Father' :
                parentRelationType === 'mother' ? 'Mother' :
                  parentRelationType === 'guardian' ? 'Guardian' : 'Parent',
            relation_type: parentRelationType,
            is_emergency_contact: true,
            is_active: true
          })
      } catch (linkError: any) {
        console.error('Failed to link parent to student:', linkError)
        // If it's a policy violation, throw it so the user knows
        if (linkError.message?.includes('Policy')) {
          throw new Error(`Failed to link parent: ${linkError.message}`)
        }
        // Don't throw error for other cases - student was created successfully
      }
    }

    const redactedData = redactProfileEmail(data)

    return generatedUsername
      ? { ...redactedData, generated_username: generatedUsername, generated_password: generatedPassword }
      : redactedData
  }

  /**
   * Create the student_enrollment row for the school's current academic year.
   * Best-effort: a school with no academic year configured yet (or between
   * year setups) should not block student creation, so failures are logged
   * and swallowed rather than thrown - same convention as parent linking
   * above. studentData.school_id is the campus id; getCurrentAcademicYear
   * resolves that up to the parent school where academic_years live.
   */
  private async enrollInCurrentYear(studentId: string, studentData: CreateStudentDTO): Promise<void> {
    try {
      const currentYear = await getCurrentAcademicYear(studentData.school_id)
      if (!currentYear.success || !currentYear.data) {
        return
      }

      const { data: admissionCode } = await supabase
        .from('enrollment_codes')
        .select('id')
        .eq('code', 'ADMISSION')
        .single()

      const { error: enrollmentError } = await supabase
        .from('student_enrollment')
        .insert({
          student_id: studentId,
          academic_year_id: currentYear.data.id,
          school_id: currentYear.data.school_id,
          campus_id: studentData.school_id,
          grade_level_id: studentData.grade_level_id || null,
          section_id: studentData.section_id || null,
          enrollment_code_id: admissionCode?.id || null,
          start_date: new Date().toISOString().split('T')[0],
          rollover_status: 'pending'
        })

      if (enrollmentError) {
        console.error('Failed to create student_enrollment record:', enrollmentError)
      }
    } catch (error) {
      console.error('Failed to create student_enrollment record:', error)
    }
  }

  /**
   * Closes ONLY the student's current-year student_enrollment row(s) on
   * deactivation (end_date = today, rollover_status = 'dropped') - scoped to
   * the school's current academic_year_id, so past years are never touched
   * (past-year rows must stay frozen history, per school-dashboard.service.ts's
   * getSchoolStats/getClassBreakdown past-year branch).
   *
   * rollover_status = 'dropped' matters beyond bookkeeping:
   * withdrawal-analytics.service.ts's fetchWithdrawals() already filters on
   * rollover_status IN ('dropped', 'transferred') - setting only end_date
   * would silently make deactivations invisible to that existing feature.
   *
   * Best-effort, same convention as enrollInCurrentYear: never throws, never
   * blocks the caller's main request on this.
   */
  private async closeCurrentYearEnrollment(studentIds: string[], campusId: string): Promise<void> {
    if (studentIds.length === 0) return
    try {
      const currentYear = await getCurrentAcademicYear(campusId)
      if (!currentYear.success || !currentYear.data) return

      const { error } = await supabase
        .from('student_enrollment')
        .update({ end_date: new Date().toISOString().split('T')[0], rollover_status: 'dropped' })
        .eq('academic_year_id', currentYear.data.id)
        .in('student_id', studentIds)
        .is('end_date', null) // only close still-open rows; don't re-touch already-closed ones

      if (error) {
        console.error('Failed to close current-year enrollment on deactivation:', error)
      }
    } catch (error) {
      console.error('Failed to close current-year enrollment on deactivation:', error)
    }
  }

  /**
   * Symmetric handling for reactivation: reopens the current-year
   * student_enrollment row if one exists (end_date -> NULL, rollover_status
   * -> 'pending'), or creates one from scratch (mirroring enrollInCurrentYear)
   * if the student has none for the current year yet. Only ever touches the
   * current year's rows.
   */
  private async reopenCurrentYearEnrollment(studentIds: string[], campusId: string): Promise<void> {
    if (studentIds.length === 0) return
    try {
      const currentYear = await getCurrentAcademicYear(campusId)
      if (!currentYear.success || !currentYear.data) return

      const { data: existingRows } = await supabase
        .from('student_enrollment')
        .select('student_id')
        .eq('academic_year_id', currentYear.data.id)
        .in('student_id', studentIds)
      const existingIds = new Set((existingRows || []).map((r: any) => r.student_id as string))

      if (existingIds.size > 0) {
        const { error: reopenError } = await supabase
          .from('student_enrollment')
          .update({ end_date: null, rollover_status: 'pending' })
          .eq('academic_year_id', currentYear.data.id)
          .in('student_id', Array.from(existingIds))
        if (reopenError) {
          console.error('Failed to reopen current-year enrollment on reactivation:', reopenError)
        }
      }

      const missingIds = studentIds.filter((id) => !existingIds.has(id))
      if (missingIds.length > 0) {
        const { data: studentRows } = await supabase
          .from('students')
          .select('id, grade_level_id, section_id, admission_date')
          .in('id', missingIds)

        const { data: admissionCode } = await supabase
          .from('enrollment_codes')
          .select('id')
          .eq('code', 'ADMISSION')
          .single()

        const inserts = (studentRows || []).map((s: any) => ({
          student_id: s.id,
          academic_year_id: currentYear.data!.id,
          school_id: currentYear.data!.school_id,
          campus_id: campusId,
          grade_level_id: s.grade_level_id,
          section_id: s.section_id,
          enrollment_code_id: admissionCode?.id || null,
          start_date: s.admission_date || new Date().toISOString().split('T')[0],
          rollover_status: 'pending'
        }))

        if (inserts.length > 0) {
          const { error: insertError } = await supabase.from('student_enrollment').insert(inserts)
          if (insertError) {
            console.error('Failed to create current-year enrollment on reactivation:', insertError)
          }
        }
      }
    } catch (error) {
      console.error('Failed to reopen current-year enrollment on reactivation:', error)
    }
  }

  /**
   * Keeps the current academic year's open student_enrollment row(s) in sync
   * whenever a student's grade_level_id/section_id changes on the students
   * table (single-student edit or group-assign). Dashboards and reports that
   * are scoped by academic year (e.g. school-dashboard's class-breakdown)
   * read grade/section off student_enrollment for the current year rather
   * than students.grade_level_id directly — see getClassBreakdown's own
   * comment — so without this, a grade/section change appeared to "not
   * save" on any such screen even though the students table itself updated
   * correctly. Only ever touches the current year's still-open (end_date
   * IS NULL) row; past years stay frozen history, matching
   * close/reopenCurrentYearEnrollment's convention. Fire-and-forget,
   * best-effort — must never fail the caller's actual student update.
   */
  private async syncCurrentYearEnrollmentGradeSection(
    studentIds: string[],
    campusId: string,
    updates: { grade_level_id?: string; section_id?: string }
  ): Promise<void> {
    if (studentIds.length === 0) return
    if (updates.grade_level_id === undefined && updates.section_id === undefined) return
    try {
      const currentYear = await getCurrentAcademicYear(campusId)
      if (!currentYear.success || !currentYear.data) return

      const enrollmentUpdates: Record<string, any> = {}
      if (updates.grade_level_id !== undefined) enrollmentUpdates.grade_level_id = updates.grade_level_id
      if (updates.section_id !== undefined) enrollmentUpdates.section_id = updates.section_id

      // Students with no still-open current-year row (never enrolled this year, or their
      // row was previously closed) wouldn't be touched by the UPDATE below at all, so their
      // stale/missing enrollment record would keep showing the old grade/section on any
      // enrollment-scoped screen forever — mirrors reopenCurrentYearEnrollment's
      // create-if-missing fallback rather than assuming every student already has an open row.
      const { data: existingRows } = await supabase
        .from('student_enrollment')
        .select('student_id')
        .eq('academic_year_id', currentYear.data.id)
        .in('student_id', studentIds)
        .is('end_date', null)
      const existingIds = new Set((existingRows || []).map((r: any) => r.student_id as string))

      if (existingIds.size > 0) {
        const { error } = await supabase
          .from('student_enrollment')
          .update(enrollmentUpdates)
          .eq('academic_year_id', currentYear.data.id)
          .in('student_id', Array.from(existingIds))
          .is('end_date', null)

        if (error) {
          console.error('Failed to sync current-year enrollment grade/section:', error)
        }
      }

      const missingIds = studentIds.filter((id) => !existingIds.has(id))
      if (missingIds.length > 0) {
        const { data: studentRows } = await supabase
          .from('students')
          .select('id, grade_level_id, section_id, admission_date')
          .in('id', missingIds)

        const { data: admissionCode } = await supabase
          .from('enrollment_codes')
          .select('id')
          .eq('code', 'ADMISSION')
          .single()

        const inserts = (studentRows || []).map((s: any) => ({
          student_id: s.id,
          academic_year_id: currentYear.data!.id,
          school_id: currentYear.data!.school_id,
          campus_id: campusId,
          grade_level_id: updates.grade_level_id !== undefined ? updates.grade_level_id : s.grade_level_id,
          section_id: updates.section_id !== undefined ? updates.section_id : s.section_id,
          enrollment_code_id: admissionCode?.id || null,
          start_date: s.admission_date || new Date().toISOString().split('T')[0],
          rollover_status: 'pending',
        }))

        if (inserts.length > 0) {
          const { error: insertError } = await supabase.from('student_enrollment').insert(inserts)
          if (insertError) {
            console.error('Failed to create current-year enrollment on grade/section sync:', insertError)
          }
        }
      }
    } catch (error) {
      console.error('Failed to sync current-year enrollment grade/section:', error)
    }
  }

  /**
   * Update a student with tenant isolation
   */
  async updateStudent(
    studentId: string,
    schoolId: string,
    updateData: UpdateStudentDTO,
    callerRole?: string
  ): Promise<Student> {
    // First verify the student belongs to this school
    const studentExists = await this.checkStudentOwnership(studentId, schoolId)
    if (!studentExists) {
      throw new Error('Student not found or does not belong to this school')
    }

    // Get the existing student data for the update
    let existing = await this.getStudentById(studentId, schoolId)
    if (!existing) {
      // If getStudentById fails (e.g., no parent links), get basic student data
      const { data, error } = await supabase
        .from('students')
        .select(`
          *,
          profile:profiles(
            id,
            first_name,
            last_name,
            email,
            phone,
            avatar_url,            profile_photo_url,            is_active,
            role,
            username
          )
        `)
        .eq('id', studentId)
        .eq('school_id', schoolId)
        .single()

      if (error || !data) {
        throw new Error('Student not found or does not belong to this school')
      }
      existing = data
    }

    // Email is optional for students, but Supabase Auth (and login, including
    // username login which resolves through signInWithPassword({ email, ... }))
    // still requires SOME email on the row. If the caller explicitly clears
    // email (empty string), swap in a fresh synthetic placeholder instead of
    // rejecting the update.
    let emailForUpdate: string | undefined = updateData.email
    if (updateData.email !== undefined && !updateData.email.trim()) {
      emailForUpdate = generatePlaceholderEmail(existing.profile?.first_name, existing.profile?.last_name)
    }

    // Update profile if profile data is provided
    if (updateData.first_name || updateData.father_name || updateData.grandfather_name ||
        updateData.last_name || updateData.email || updateData.phone || updateData.profile_photo_url ||
        updateData.is_active !== undefined || updateData.gender !== undefined ||
        updateData.date_of_birth !== undefined || updateData.national_id !== undefined) {
      const profileUpdates: any = {}
      if (updateData.first_name !== undefined) profileUpdates.first_name = updateData.first_name
      if (updateData.father_name !== undefined) profileUpdates.father_name = updateData.father_name
      if (updateData.grandfather_name !== undefined) profileUpdates.grandfather_name = updateData.grandfather_name
      if (updateData.last_name !== undefined) profileUpdates.last_name = updateData.last_name
      if (updateData.email !== undefined) profileUpdates.email = emailForUpdate
      if (updateData.phone !== undefined) profileUpdates.phone = updateData.phone
      if (updateData.profile_photo_url !== undefined) profileUpdates.profile_photo_url = updateData.profile_photo_url
      if (updateData.is_active !== undefined) profileUpdates.is_active = updateData.is_active
      // gender/date_of_birth/national_id are real profiles columns (set on
      // create — see createStudent above) that this update path never wrote
      // before, silently discarding any edit even though the DTO declared
      // them; the frontend had been working around this by duplicating the
      // values into custom_fields.personal instead of the real columns.
      if (updateData.gender !== undefined) profileUpdates.gender = updateData.gender
      if (updateData.date_of_birth !== undefined) profileUpdates.date_of_birth = updateData.date_of_birth
      if (updateData.national_id !== undefined) profileUpdates.national_id = updateData.national_id

      if (Object.keys(profileUpdates).length > 0 && existing.profile_id) {
        const { error: profileError } = await supabase
          .from('profiles')
          .update(profileUpdates)
          .eq('id', existing.profile_id)

        if (profileError) {
          throw new Error(`Failed to update profile: ${profileError.message}`)
        }

        // Keep the current-year student_enrollment row in sync with is_active
        // so past years stay frozen history (see closeCurrentYearEnrollment /
        // reopenCurrentYearEnrollment). Fire-and-forget, best-effort.
        if (updateData.is_active === false) {
          this.closeCurrentYearEnrollment([studentId], schoolId)
        } else if (updateData.is_active === true) {
          this.reopenCurrentYearEnrollment([studentId], schoolId)
        }
      }
    }

    // Update login credentials (username and/or password) if provided — routed
    // through the shared helper so Supabase Auth, the display-cache columns,
    // and username-conflict errors all stay consistent with the other
    // "Edit Credentials" flows (parent/teacher/staff).
    if ((updateData.username !== undefined || updateData.password !== undefined) && existing.profile_id) {
      await applyCredentialUpdate(existing.profile_id, {
        username: updateData.username,
        password: updateData.password,
      })
    }

    // Update student record
    const studentUpdates: any = {}
    if (updateData.student_number) studentUpdates.student_number = updateData.student_number
    if (updateData.grade_level !== undefined) studentUpdates.grade_level = updateData.grade_level
    if (updateData.grade_level_id !== undefined) studentUpdates.grade_level_id = updateData.grade_level_id
    if (updateData.section_id !== undefined) studentUpdates.section_id = updateData.section_id
    if (updateData.medical_info !== undefined) studentUpdates.medical_info = updateData.medical_info
    if (updateData.custom_fields !== undefined) studentUpdates.custom_fields = updateData.custom_fields
    Object.assign(studentUpdates, reportCardFields(updateData, true))
    const admissionDate = admissionDateOf(updateData)
    if (admissionDate !== undefined) studentUpdates.admission_date = admissionDate
    if (updateData.confidential_family_status !== undefined && canWriteConfidentialFamilyStatus(callerRole)) {
      studentUpdates.confidential_family_status = updateData.confidential_family_status
    }

    const selectQuery = `*, profile:profiles(${SAFE_PROFILE_COLUMNS})`
    let data: any
    let queryError: any

    if (Object.keys(studentUpdates).length > 0) {
      const result = await supabase
        .from('students')
        .update(studentUpdates)
        .eq('id', studentId)
        .eq('school_id', schoolId)
        .select(selectQuery)
        .single()
      data = result.data
      queryError = result.error
    } else {
      const result = await supabase
        .from('students')
        .select(selectQuery)
        .eq('id', studentId)
        .eq('school_id', schoolId)
        .single()
      data = result.data
      queryError = result.error
    }

    if (queryError) {
      throw new Error(`Failed to update student: ${queryError.message}`)
    }

    if (updateData.grade_level_id !== undefined || updateData.section_id !== undefined) {
      this.syncCurrentYearEnrollmentGradeSection([studentId], schoolId, {
        grade_level_id: updateData.grade_level_id,
        section_id: updateData.section_id,
      })
    }

    return redactProfileEmail(data)
  }

  /**
   * Delete a student with tenant isolation
   */
  async deleteStudent(studentId: string, schoolId: string): Promise<void> {
    // First verify the student belongs to this school
    const existing = await this.getStudentById(studentId, schoolId)
    if (!existing) {
      throw new Error('Student not found or does not belong to this school')
    }

    // Al-Fina' module: fina_face_tags.student_id is ON DELETE SET NULL, so
    // any face tag naming this student is about to become unidentified —
    // capture which media that affects BEFORE the delete fires, since the
    // by-studentId lookup the reprocessing job would otherwise use finds
    // nothing once this row (and therefore the tag's student_id) is gone.
    const finaMediaIds = await this.collectFinaTaggedMediaIds(studentId)

    const { error } = await supabase
      .from('students')
      .delete()
      .eq('id', studentId)
      .eq('school_id', schoolId)

    if (error) {
      throw new Error(`Failed to delete student: ${error.message}`)
    }

    if (finaMediaIds.length > 0) {
      try {
        const { enqueueFinaJob } = await import('../utils/fina-jobs')
        await enqueueFinaJob('reprocess_student_archive', { studentId, mediaIds: finaMediaIds }, 1)
      } catch (finaError) {
        // Never let an Al-Fina' bookkeeping failure block student deletion —
        // the tag is already unidentified via the FK regardless, so the
        // student-facing safety guarantee (blur/deny) holds either way.
        console.error('Failed to enqueue fina reprocess_student_archive after student deletion:', finaError)
      }
    }
  }

  /** Best-effort, schema-tolerant: returns [] (never throws) on any school
   * that doesn't have the Al-Fina' tables, so this stays safe to call
   * unconditionally from deleteStudent() regardless of module enablement. */
  private async collectFinaTaggedMediaIds(studentId: string): Promise<string[]> {
    try {
      const { data, error } = await supabase.from('fina_face_tags').select('media_id').eq('student_id', studentId)
      if (error) return []
      return [...new Set((data || []).map((row: any) => row.media_id as string))]
    } catch {
      return []
    }
  }

  /**
   * Get students by grade level with tenant isolation
   */
  async getStudentsByGrade(schoolId: string, gradeLevel: string) {
    const { data, error } = await supabase
      .from('students')
      .select(`
        *,
        profile:profiles!inner(
          first_name,
          last_name,
          email
        )
      `)
      .eq('school_id', schoolId)
      .eq('grade_level', gradeLevel)
      // No .order() — PostgREST on this instance silently ignores ordering
      // by a column on an embedded relation regardless of !inner or
      // referencedTable syntax (verified directly against PostgREST).
      // Sorted in application code below instead.

    if (error) {
      throw new Error(`Failed to fetch students by grade: ${error.message}`)
    }

    const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
    const sorted = (data || []).slice().sort((a: any, b: any) => {
      const nameA = `${a.profile?.first_name || ''} ${a.profile?.last_name || ''}`.trim()
      const nameB = `${b.profile?.first_name || ''} ${b.profile?.last_name || ''}`.trim()
      return collator.compare(nameA, nameB)
    })

    return sorted.map((student: any) => redactProfileEmail(student))
  }

  /**
   * Get student statistics for a school
   */
  async getStudentStats(schoolId: string) {
    const { data, error } = await supabase
      .from('students')
      .select('grade_level, profile:profiles(is_active)')
      .eq('school_id', schoolId)

    if (error) {
      throw new Error(`Failed to fetch student stats: ${error.message}`)
    }

    const stats = {
      total: data?.length || 0,
      active: data?.filter((s: any) => s.profile?.is_active).length || 0,
      inactive: data?.filter((s: any) => !s.profile?.is_active).length || 0,
      byGrade: {} as Record<string, number>
    }

    // Count by grade
    data?.forEach(student => {
      if (student.grade_level) {
        stats.byGrade[student.grade_level] = (stats.byGrade[student.grade_level] || 0) + 1
      }
    })

    return stats
  }

  /**
   * Get students for advanced report with proper joins
   */
  async getStudentsReport(
    schoolId: string,
    page: number = 1,
    limit: number = 1000
  ) {
    const offset = (page - 1) * limit

    const { data, error, count } = await supabase
      .from('students')
      .select(`
        id,
        student_number,
        grade_level_id,
        section_id,
        custom_fields,
        created_at,
        profile:profiles(
          id,
          first_name,
          last_name,
          father_name,
          grandfather_name,
          email,
          phone,
          is_active
        ),
        grade:grade_levels!grade_level_id(
          id,
          name
        ),
        section:sections!section_id(
          id,
          name
        )
      `, { count: 'exact' })
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1)

    if (error) {
      throw new Error(`Failed to fetch students report: ${error.message}`)
    }

    // Flatten the data structure for easier frontend consumption
    const students = (data || []).map(student => {
      const profile = Array.isArray(student.profile) ? student.profile[0] : student.profile;
      return {
        id: student.id,
        student_number: student.student_number,
        first_name: profile?.first_name || '',
        last_name: profile?.last_name || '',
        father_name: profile?.father_name || '',
        grandfather_name: profile?.grandfather_name || '',
        email: redactPlaceholderEmail(profile?.email) || '',
        phone: profile?.phone || '',
        is_active: profile?.is_active || false,
        grade_level_id: student.grade_level_id,
        grade_level_name: (student as any).grade?.name || '',
        section_id: student.section_id,
        section_name: (student as any).section?.name || '',
        custom_fields: student.custom_fields || {},
        created_at: student.created_at
      }
    })

    return {
      students,
      pagination: {
        total: count || 0,
        page,
        limit,
        totalPages: Math.ceil((count || 0) / limit)
      }
    }
  }

  /**
   * Get students info for printing with selected categories
   * Returns students with their full profile, grade/section info, campus info, and custom fields
   */
  async getStudentsPrintInfo(
    schoolId: string,
    studentIds: string[],
    categoryIds: string[]
  ): Promise<{
    students: any[],
    categories: { id: string, name: string }[],
    campus: { id: string, name: string } | null
  }> {
    // Get campus/school info
    const { data: schoolData, error: schoolError } = await supabase
      .from('schools')
      .select('id, name, logo_url')
      .eq('id', schoolId)
      .single()

    if (schoolError) {
      console.error('Failed to fetch school info:', schoolError)
    }

    // Get custom field definitions for requested categories
    const { data: fieldDefinitions, error: fieldDefError } = await supabase
      .from('custom_field_definitions')
      .select('*')
      .eq('school_id', schoolId)
      .eq('entity_type', 'student')
      .in('category_id', categoryIds)
      .eq('is_active', true)
      .order('category_order', { ascending: true })
      .order('sort_order', { ascending: true })

    if (fieldDefError) {
      console.error('Failed to fetch custom field definitions:', fieldDefError)
    }

    // Get unique categories with their names
    const categoryMap = new Map<string, string>()
    
    // Add standard categories
    const standardCategories: Record<string, string> = {
      'personal': 'Personal Information',
      'academic': 'Academic Information', 
      'medical': 'Medical Information',
      'family': 'Family & Emergency',
      'services': 'Services',
      'system': 'System Information'
    }

    categoryIds.forEach(catId => {
      if (standardCategories[catId]) {
        categoryMap.set(catId, standardCategories[catId])
      }
    })

    // Add custom categories from field definitions
    if (fieldDefinitions) {
      fieldDefinitions.forEach((field: any) => {
        if (field.category_name && !categoryMap.has(field.category_id)) {
          categoryMap.set(field.category_id, field.category_name)
        }
      })
    }

    // Get students with all required data
    const { data: students, error: studentsError } = await supabase
      .from('students')
      .select(`
        id,
        student_number,
        grade_level,
        grade_level_id,
        section_id,
        custom_fields,
        medical_info,
        created_at,
        profile:profiles(
          id,
          first_name,
          father_name,
          grandfather_name,
          last_name,
          email,
          phone,
          profile_photo_url,
          is_active
        ),
        grade:grade_levels(
          id,
          name
        ),
        section:sections(
          id,
          name
        ),
        parent_links:parent_student_links(
          parent:parents(
            id,
            profile:profiles(
              first_name,
              last_name,
              email,
              phone
            )
          ),
          relationship,
          relation_type
        )
      `)
      .eq('school_id', schoolId)
      .in('id', studentIds)

    if (studentsError) {
      throw new Error(`Failed to fetch students: ${studentsError.message}`)
    }

    // Process students data
    const processedStudents = (students || []).map(student => {
      const profile = Array.isArray(student.profile) ? student.profile[0] : student.profile
      const grade = Array.isArray(student.grade) ? student.grade[0] : student.grade
      const section = Array.isArray(student.section) ? student.section[0] : student.section

      return {
        id: student.id,
        student_number: student.student_number,
        profile: {
          first_name: profile?.first_name || '',
          father_name: profile?.father_name || '',
          grandfather_name: profile?.grandfather_name || '',
          last_name: profile?.last_name || '',
          email: redactPlaceholderEmail(profile?.email) || '',
          phone: profile?.phone || '',
          profile_photo_url: profile?.profile_photo_url || null,
          is_active: profile?.is_active || false
        },
        academic: {
          grade_level: grade?.name || student.grade_level || '',
          section: section?.name || '',
          admission_date: student.custom_fields?.academic?.admissionDate || student.created_at
        },
        medical_info: student.medical_info || {},
        custom_fields: student.custom_fields || {},
        parent_links: student.parent_links || [],
        created_at: student.created_at
      }
    })

    return {
      students: processedStudents,
      categories: Array.from(categoryMap.entries()).map(([id, name]) => ({ id, name })),
      campus: schoolData ? { id: schoolData.id, name: schoolData.name } : null
    }
  }

  /**
   * Look for a student already in this school with the same name (and DOB,
   * when given). Bulk import has no idempotency key, and a client that
   * retries after a timeout/network error can resubmit the same rows, so
   * this is the only thing standing between a retry and duplicate students.
   */
  private async findDuplicateStudent(
    student: any,
    schoolId: string
  ): Promise<boolean> {
    if (!student.first_name || !student.last_name) return false

    let query = supabase
      .from('students')
      .select('id, profile:profiles!inner(first_name, last_name, father_name, date_of_birth)', { count: 'exact', head: false })
      .eq('school_id', schoolId)
      .ilike('profile.first_name', student.first_name.trim())
      .ilike('profile.last_name', student.last_name.trim())

    if (student.father_name) {
      query = query.ilike('profile.father_name', student.father_name.trim())
    }
    if (student.date_of_birth) {
      query = query.eq('profile.date_of_birth', student.date_of_birth)
    }

    const { data, error } = await query.limit(1)
    return !error && !!data && data.length > 0
  }

  async bulkImportStudents(
    students: any[],
    schoolId: string,
    target?: { grade_level_id?: string; section_id?: string }
  ): Promise<{ success_count: number; error_count: number; errors: any[]; created: any[] }> {
    let success_count = 0
    let error_count = 0
    const errors: any[] = []
    const created: any[] = []

    const BATCH_SIZE = 10
    for (let i = 0; i < students.length; i += BATCH_SIZE) {
      const batch = students.slice(i, i + BATCH_SIZE)
      await Promise.all(
        batch.map(async (student) => {
          try {
            if (await this.findDuplicateStudent(student, schoolId)) {
              error_count++
              errors.push({ row: student._row, error: 'Skipped: a student with this name already exists in this school (likely a repeat import)' })
              return
            }

            const result = await this.createStudent({
              ...student,
              school_id: schoolId,
              // Per-row grade/section (Whole School import mode, resolved client-side
              // from the file's own Grade/Section columns) wins if present; otherwise
              // fall back to the single uniform target (Single Class import mode).
              grade_level_id: student.grade_level_id || target?.grade_level_id,
              section_id: student.section_id || target?.section_id
            })
            success_count++
            created.push({
              student_number: result.student_number,
              first_name: result.profile?.first_name,
              last_name: result.profile?.last_name,
              username: (result as any).generated_username,
              password: (result as any).generated_password
            })
          } catch (err: any) {
            error_count++
            errors.push({ row: student._row, error: err.message || String(err) })
          }
        })
      )
    }

    return { success_count, error_count, errors, created }
  }

  /**
   * Delete multiple students at once (super_admin only, enforced at route level).
   * Accepts explicit IDs and/or a grade/section filter — useful for cleaning up
   * a bulk import that landed in the wrong class.
   */
  async bulkDeleteStudents(
    schoolId: string,
    filter: { student_ids?: string[]; grade_level_id?: string; section_id?: string }
  ): Promise<{ deleted: number; errors: any[] }> {
    let ids = filter.student_ids || []

    if (filter.grade_level_id) {
      let query = supabase
        .from('students')
        .select('id')
        .eq('school_id', schoolId)
        .eq('grade_level_id', filter.grade_level_id)

      if (filter.section_id) {
        query = query.eq('section_id', filter.section_id)
      }

      const { data, error } = await query
      if (error) throw new Error(`Failed to resolve students for deletion: ${error.message}`)
      ids = [...new Set([...ids, ...(data || []).map((s: any) => s.id)])]
    }

    let deleted = 0
    const errors: any[] = []

    for (const id of ids) {
      try {
        await this.deleteStudent(id, schoolId)
        deleted++
      } catch (err: any) {
        errors.push({ student_id: id, error: err.message || String(err) })
      }
    }

    return { deleted, errors }
  }

  /**
   * Bulk activate or deactivate students across selected IDs, grade level, or whole school.
   */
  async bulkUpdateStudentStatus(
    schoolId: string,
    params: {
      mode: 'selected' | 'grade' | 'school'
      is_active: boolean
      student_ids?: string[]
      grade_level_id?: string
      section_id?: string
    }
  ): Promise<{ updated: number }> {
    let studentQuery = supabase
      .from('students')
      .select('id, profile_id')
      .eq('school_id', schoolId)

    if (params.mode === 'selected' && params.student_ids && params.student_ids.length > 0) {
      studentQuery = studentQuery.in('id', params.student_ids)
    } else if (params.mode === 'grade' && params.grade_level_id) {
      studentQuery = studentQuery.eq('grade_level_id', params.grade_level_id)
      if (params.section_id) {
        studentQuery = studentQuery.eq('section_id', params.section_id)
      }
    } else if (params.mode === 'school') {
      // Whole school
    } else {
      throw new Error('Invalid bulk status mode or parameters')
    }

    const { data: studentRows, error: fetchErr } = await studentQuery
    if (fetchErr) throw new Error(`Failed to resolve students for status update: ${fetchErr.message}`)

    const profileIds = (studentRows || []).map((s: any) => s.profile_id).filter(Boolean)
    if (profileIds.length === 0) return { updated: 0 }

    // Batch update profiles.is_active
    const { error: updateErr } = await supabase
      .from('profiles')
      .update({ is_active: params.is_active })
      .in('id', profileIds)

    if (updateErr) throw new Error(`Failed to update student active status: ${updateErr.message}`)

    // Keep the current-year student_enrollment rows in sync so past years
    // stay frozen history. Fire-and-forget, best-effort.
    const studentIds = (studentRows || []).map((s: any) => s.id).filter(Boolean)
    if (params.is_active === false) {
      this.closeCurrentYearEnrollment(studentIds, schoolId)
    } else {
      this.reopenCurrentYearEnrollment(studentIds, schoolId)
    }

    return { updated: profileIds.length }
  }

  /**
   * Group Assign: apply grade level / section / active status / custom fields
   * to a set of students in one action. Any field left undefined/empty is left
   * untouched on every selected student (PowerSchool-style "Group Assign").
   *
   * custom_fields is stored nested as { [category_id]: { [field_key]: value } }
   * and updateStudent() wholesale-replaces it rather than merging — so whenever
   * custom_field_updates is non-empty we must read-merge-write per student
   * instead of using the fast batched-update path.
   */
  async groupAssignStudents(
    schoolId: string,
    params: {
      student_ids: string[]
      grade_level_id?: string
      section_id?: string
      is_active?: boolean
      confidential_family_status?: string
      custom_field_updates?: { category_id: string; field_key: string; value: any }[]
    }
  ): Promise<{ updated: number; errors: { student_id: string; error: string }[] }> {
    const errors: { student_id: string; error: string }[] = []
    const customFieldUpdates = params.custom_field_updates || []

    // 1. Resolve which requested ids actually belong to this school.
    const { data: rows, error: fetchErr } = await supabase
      .from('students')
      .select('id, profile_id, custom_fields')
      .eq('school_id', schoolId)
      .in('id', params.student_ids)

    if (fetchErr) throw new Error(`Failed to resolve students for group assign: ${fetchErr.message}`)

    const validRows = rows || []
    const validIds = new Set(validRows.map((r: any) => r.id))
    for (const id of params.student_ids) {
      if (!validIds.has(id)) {
        errors.push({ student_id: id, error: 'Student not found or does not belong to this school' })
      }
    }

    if (validRows.length === 0) {
      return { updated: 0, errors }
    }

    // 2. is_active lives on profiles, not students — always its own independent batch.
    if (params.is_active !== undefined) {
      const profileIds = validRows.map((r: any) => r.profile_id).filter(Boolean)
      if (profileIds.length > 0) {
        const { error: statusErr } = await supabase
          .from('profiles')
          .update({ is_active: params.is_active })
          .in('id', profileIds)
        if (statusErr) throw new Error(`Failed to update active status: ${statusErr.message}`)

        // Keep the current-year student_enrollment rows in sync so past
        // years stay frozen history. Fire-and-forget, best-effort.
        const validStudentIds = validRows.map((r: any) => r.id)
        if (params.is_active === false) {
          this.closeCurrentYearEnrollment(validStudentIds, schoolId)
        } else {
          this.reopenCurrentYearEnrollment(validStudentIds, schoolId)
        }
      }
    }

    const flatUpdates: Record<string, any> = {}
    if (params.grade_level_id !== undefined) flatUpdates.grade_level_id = params.grade_level_id
    if (params.section_id !== undefined) flatUpdates.section_id = params.section_id
    if (params.confidential_family_status !== undefined) flatUpdates.confidential_family_status = params.confidential_family_status

    let updated = 0

    if (customFieldUpdates.length === 0) {
      // 3. Fast path: no custom fields touched, plain batched update.
      if (Object.keys(flatUpdates).length > 0) {
        const ids = validRows.map((r: any) => r.id)
        const { error: updateErr } = await supabase
          .from('students')
          .update(flatUpdates)
          .eq('school_id', schoolId)
          .in('id', ids)
        if (updateErr) throw new Error(`Failed to update students: ${updateErr.message}`)
      }
      updated = validRows.length
    } else {
      // 4. Merge path: read-merge-write custom_fields per student.
      for (const row of validRows) {
        try {
          const merged: Record<string, any> = { ...(row.custom_fields || {}) }
          for (const cfu of customFieldUpdates) {
            merged[cfu.category_id] = { ...(merged[cfu.category_id] || {}), [cfu.field_key]: cfu.value }
          }
          const { error: rowErr } = await supabase
            .from('students')
            .update({ ...flatUpdates, custom_fields: merged })
            .eq('id', row.id)
            .eq('school_id', schoolId)
          if (rowErr) throw new Error(rowErr.message)
          updated++
        } catch (err: any) {
          errors.push({ student_id: row.id, error: err.message || String(err) })
        }
      }
    }

    if (params.grade_level_id !== undefined || params.section_id !== undefined) {
      const updatedIds = validRows.filter((r: any) => !errors.some((e) => e.student_id === r.id)).map((r: any) => r.id)
      this.syncCurrentYearEnrollmentGradeSection(updatedIds, schoolId, {
        grade_level_id: params.grade_level_id,
        section_id: params.section_id,
      })
    }

    return { updated, errors }
  }
}
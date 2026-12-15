// Exam-control papers (test report Dec 2026, issues 27/37/39): one paper per subject from the stage's
// exam component (period exams have is_exam = false), sub-item exams entered per part at the
// sub-items' marks, and bulk numbering in a handful of requests.
type Row = Record<string, any>
const db: Record<string, Row[]> = {}
let calls = 0

function query(table: string) {
  calls++
  const filters: ((r: Row) => boolean)[] = []
  let op: 'select' | 'update' | 'delete' | 'upsert' | 'insert' = 'select'
  let patch: Row = {}
  let payload: Row[] = []
  let head = false
  let single = false
  const rows = () => (db[table] ??= [])
  const q: any = {
    select: (_c?: string, o?: { head?: boolean }) => ((head = !!o?.head), q),
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
    in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), q),
    order: () => q,
    limit: () => q,
    not: () => q,
    is: () => q,
    range: () => q,
    single: () => ((single = true), q),
    maybeSingle: () => ((single = true), q),
    update: (p: Row) => ((op = 'update'), (patch = p), q),
    delete: () => ((op = 'delete'), q),
    insert: (p: Row | Row[]) => ((op = 'insert'), (payload = Array.isArray(p) ? p : [p]), q),
    upsert: (p: Row | Row[]) => ((op = 'upsert'), (payload = Array.isArray(p) ? p : [p]), q),
    then: (resolve: (v: unknown) => void) => {
      const match = (r: Row) => filters.every((f) => f(r))
      if (op === 'update') rows().filter(match).forEach((r) => Object.assign(r, patch))
      else if (op === 'delete') db[table] = rows().filter((r) => !match(r))
      else if (op === 'insert') rows().push(...payload)
      else if (op === 'upsert') for (const p of payload) {
        const found = rows().find((r) => r.id === p.id)
        if (found) Object.assign(found, p)
        else rows().push(p)
      }
      const data = rows().filter(match)
      return resolve({ data: op !== 'select' ? null : single ? data[0] ?? null : data, error: null, count: head ? data.length : null })
    },
  }
  return q
}

jest.mock('../../../config/supabase', () => ({ supabase: { from: (t: string) => query(t) } }))
jest.mock('../../../utils/campus-validation', () => ({ schoolRootId: async (id: string) => id }))

const comp = (id: string, stage: number, name: string, max: number, extra: Row = {}) => ({ id, stage, name, max_score: max, is_exam: false, monthly_kind: null, divisor: 1, subitems: [], ...extra })
const item = (id: string, name: string, max: number) => ({ id, name, max_score: max })

// Grade 9, 2026-2027 memo shape (seed jahbadh_grades_seed_2026_2027.sql).
const GRADE9 = {
  rule: { no_fail: false },
  subjects: [
    {
      key: 'computer', short_name: 'الحاسوب',
      components: [
        comp('cmp11', 1, 'الأنشطة اليومية', 3, { monthly_kind: 'activity' }),
        comp('cmp12', 1, 'متوسط التطبيقات', 3, { monthly_kind: 'applications' }),
        comp('cmp13', 1, 'امتحان الفترة', 6),
        comp('cmp31', 3, 'امتحان نهاية العام', 56, { is_exam: true }),
      ],
    },
    {
      key: 'quran', short_name: 'القرآن',
      components: [
        comp('q11', 1, 'الأنشطة اليومية', 3, { monthly_kind: 'activity', divisor: 8 }),
        comp('q13', 1, 'امتحان الفترة', 6, { divisor: 4, subitems: [item('qs1', 'الحفظ والإتقان', 10), item('qs2', 'التلاوة والأداء', 4), item('qs3', 'التجويد', 4), item('qs4', 'المعنى الإجمالي', 6)] }),
        comp('q31', 3, 'امتحان نهاية العام', 56, { is_exam: true }),
      ],
    },
    {
      key: 'physics', short_name: 'الفيزياء',
      components: [
        comp('ph11', 1, 'التجارب العملية', 4),
        comp('ph12', 1, 'امتحان الفترة', 8),
        comp('ph31', 3, 'امتحان ج1', 30, { is_exam: true }),
        comp('ph32', 3, 'امتحان ج2', 30, { is_exam: true }),
      ],
    },
  ],
}

jest.mock('../grades.service', () => {
  const actual = jest.requireActual('../grades.service')
  return { ...actual, getGrade: jest.fn(async () => GRADE9), getSettings: jest.fn(async () => ({ version_label: '2026-2027' })) }
})

import * as core from './core'

describe('exam papers from the memo', () => {
  it('grade 9 stage 1: one paper per subject (period exam), never activities or practical work', async () => {
    const papers = await core.defaultSubjects('s1', '2026-2027', 9, 1)
    expect(papers.map((p) => [p.key, p.max, p.component_id])).toEqual([
      ['computer', 6, 'cmp13'],
      ['quran', 24, 'q13'],
      ['physics', 8, 'ph12'],
    ])
  })

  it('a sub-item exam is entered per part at the sub-items own marks (divisor 4), linked for export', async () => {
    const quran = (await core.defaultSubjects('s1', '2026-2027', 9, 1)).find((p) => p.key === 'quran')!
    expect(quran.parts).toEqual([
      { index: 1, name: 'الحفظ والإتقان', max: 10, subitem_id: 'qs1' },
      { index: 2, name: 'التلاوة والأداء', max: 4, subitem_id: 'qs2' },
      { index: 3, name: 'التجويد', max: 4, subitem_id: 'qs3' },
      { index: 4, name: 'المعنى الإجمالي', max: 6, subitem_id: 'qs4' },
    ])
  })

  it('year end keeps one paper per flagged exam (physics ج1 and ج2)', async () => {
    const papers = await core.defaultSubjects('s1', '2026-2027', 9, 3)
    expect(papers.map((p) => p.key)).toEqual(['computer', 'quran', 'physics#1', 'physics#2'])
  })

  it('stageExamComponents prefers is_exam, then the exam name', () => {
    expect(core.stageExamComponents(GRADE9.subjects[2].components, 1).map((c) => c.id)).toEqual(['ph12'])
    expect(core.stageExamComponents(GRADE9.subjects[2].components, 3).map((c) => c.id)).toEqual(['ph31', 'ph32'])
  })
})

const chief: core.JcActor = { profileId: 'p-chief', role: 'admin', schoolId: 's1' }

function seed() {
  for (const k of Object.keys(db)) delete db[k]
  db.jc_sessions = [{
    id: 'S', school_id: 's1', campus_id: null, academic_year_id: 'y1', name: 'الفترة الأولى', round: 'first', parent_session_id: null, stage: 1,
    status: 'draft', issue_date: '2026-12-01', session_code: '0261', settings: { secret_mode: 'random' }, committees_locked_at: null, numbers_generated_at: null, created_at: '',
  }]
  db.jc_members = []
  db.jc_session_grades = [{ session_id: 'S', grade_level_id: 'g9', grade_code: 9, number_code: 9, subjects: [{ key: 'old', name: 'قديم', max: 3, component_id: 'cmp11' }], grade_level: { name: 'التاسع', order_index: 9 } }]
  db.jc_exam_parts = []
  db.jc_scores = []
  db.jc_students = Array.from({ length: 80 }, (_, i) => ({
    id: `ss${i}`, session_id: 'S', student_id: `st${i}`, grade_level_id: 'g9', section_id: 'sec', status: 'participating',
    student: { student_number: String(1000 + i), profile: { first_name: `طالب${i}`, last_name: 'التجربة' } }, section: { name: 'أ' },
  }))
  db.jc_unmask_events = []
}

describe('refresh papers and bulk numbering', () => {
  beforeEach(seed)

  it('refresh rebuilds stale papers and their parts; refused once scores exist', async () => {
    const ctx = await core.sessionContext('S', chief)
    const grades = await core.refreshPapers(ctx)
    expect(grades[0].subjects.map((s) => s.key)).toEqual(['computer', 'quran', 'physics'])
    expect(grades[0].subjects.find((s) => s.key === 'quran')!.parts).toHaveLength(4)
    db.jc_scores.push({ session_id: 'S', session_student_id: 'ss0', subject_key: 'computer', entry: 1, score: 5 })
    await expect(core.refreshPapers(ctx)).rejects.toMatchObject({ code: 'has_scores' })
    await expect(core.updateSession(ctx, { stage: 2 })).rejects.toMatchObject({ code: 'has_scores' })
  })

  it('numbers 80 students in a few requests, not one per student', async () => {
    const ctx = await core.sessionContext('S', chief)
    calls = 0
    expect(await core.generateNumbers(ctx)).toEqual({ generated: 80 })
    expect(calls).toBeLessThan(20)
    expect(new Set(db.jc_students.map((s) => s.seat_number)).size).toBe(80)
    expect(db.jc_students.every((s) => s.session_id === 'S' && s.student_id && s.grade_level_id)).toBe(true)
  })
})

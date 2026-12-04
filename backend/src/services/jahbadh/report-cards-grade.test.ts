// Report cards of a whole grade level: only that grade's sections the caller may open, in list order.
jest.mock('../../config/supabase', () => require('./jg-test-db').supabaseMock)
jest.mock('../../utils/campus-validation', () => ({ schoolRootId: async (id: string) => id }))
jest.mock('../../utils/html-pdf.util', () => ({ escapeHtml: (x: string) => String(x), renderHtmlToPdf: async () => Buffer.from('') }))
jest.mock('../push-notifications.service', () => ({ pushNotificationsService: { sendToProfiles: jest.fn() } }))

const listSections = jest.fn()
const sectionContext = jest.fn()
jest.mock('./grades.service', () => ({
  ...jest.requireActual('./grades.service'),
  listSections: (...a: unknown[]) => listSections(...a),
  sectionContext: (...a: unknown[]) => sectionContext(...a),
}))

import { gradeSectionContexts } from './report-cards.service'

const actor = { profileId: 'p1', role: 'admin' }

beforeEach(() => {
  listSections.mockReset()
  sectionContext.mockReset()
  sectionContext.mockImplementation(async (id: string) => ({ section: { id } }))
})

describe('gradeSectionContexts', () => {
  it('opens every section of the grade, and only that grade', async () => {
    listSections.mockResolvedValue([
      { id: 'a', grade_level_id: 'g1' }, { id: 'b', grade_level_id: 'g1' }, { id: 'c', grade_level_id: 'g2' },
    ])
    const ctxs = await gradeSectionContexts('g1', 'campus', 'school', actor, null)
    expect(ctxs.map((c: any) => c.section.id)).toEqual(['a', 'b'])
    expect(listSections).toHaveBeenCalledWith('campus', actor)
  })

  it('404s when the caller has no section in that grade (a teacher of another grade)', async () => {
    listSections.mockResolvedValue([{ id: 'c', grade_level_id: 'g2' }])
    await expect(gradeSectionContexts('g1', 'campus', 'school', { profileId: 't', role: 'teacher', staffId: 's' }, null)).rejects.toMatchObject({ status: 404 })
    expect(sectionContext).not.toHaveBeenCalled()
  })
})

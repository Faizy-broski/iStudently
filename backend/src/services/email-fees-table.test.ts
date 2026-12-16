import { buildFeesListHtml } from './email.service'

// Finance test report: the {{fees_list}} table of balance emails follows the school language and
// the currency's decimals (3 for LYD).
describe('buildFeesListHtml', () => {
  const fees = [{ final_amount: '100.555', amount_paid: '0', balance: '100.555', due_date: '2026-12-10', fee_structures: { fee_categories: { name: 'رسوم دراسية' } } }]

  it('Arabic headers, 3 decimals and dd/mm/yyyy for an LYD school', () => {
    const html = buildFeesListHtml(fees, { lang: 'ar', decimals: 3 })
    expect(html).toContain('dir="rtl"')
    expect(html).toContain('<th>الرصيد</th>')
    expect(html).toContain('<td>100.555</td>')
    expect(html).toContain('<td>10/12/2026</td>')
  })

  it('English headers and 2 decimals otherwise', () => {
    const html = buildFeesListHtml(fees, { lang: 'en', decimals: 2 })
    expect(html).toContain('<th>Balance</th>')
    expect(html).toContain('<td>100.56</td>')
  })

  it('says there are no fees in the school language', () => {
    expect(buildFeesListHtml([], { lang: 'ar', decimals: 3 })).toContain('لا توجد رسوم.')
  })
})

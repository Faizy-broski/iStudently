import { noteSupabaseWrite, onRpcCall, onTableWrite, writeTarget } from './write-invalidation'

describe('write invalidation', () => {
  it('reads the written table, RPC or Auth admin call from a Supabase URL', () => {
    expect(writeTarget('https://p.supabase.co/rest/v1/profiles?id=eq.1')).toEqual({ table: 'profiles' })
    expect(writeTarget('https://p.supabase.co/rest/v1/rpc/semester_rollover')).toEqual({ rpc: 'semester_rollover' })
    expect(writeTarget('https://p.supabase.co/auth/v1/admin/users/abc')).toEqual({ authAdmin: true })
    expect(writeTarget('https://p.supabase.co/auth/v1/logout?scope=global')).toEqual({ authAdmin: true })
    expect(writeTarget('not a url')).toBeNull()
  })

  it('runs the listeners of the written table only', () => {
    const a = jest.fn()
    const b = jest.fn()
    const r = jest.fn()
    onTableWrite(['wi_test_a'], a)
    onTableWrite(['wi_test_b'], b)
    onRpcCall(/^wi_test_roll/, r)
    noteSupabaseWrite('https://p.supabase.co/rest/v1/wi_test_a')
    noteSupabaseWrite('https://p.supabase.co/rest/v1/rpc/wi_test_rollover')
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).not.toHaveBeenCalled()
    expect(r).toHaveBeenCalledTimes(1)
  })

  it('a failing listener never breaks the write', () => {
    onTableWrite(['wi_test_c'], () => {
      throw new Error('x')
    })
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => noteSupabaseWrite('https://p.supabase.co/rest/v1/wi_test_c')).not.toThrow()
  })
})

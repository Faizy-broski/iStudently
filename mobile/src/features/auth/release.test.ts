import { MOBILE_GROUP_BY_ROLE, type UserRole } from '@studently/shared-types'
import { describe, expect, it } from 'vitest'

import { resolveDestination } from './destination'
import { isRoleReleased, otherRolesOpen } from './release'
import type { Me } from '@studently/api-client'

const ALL_ROLES = Object.keys(MOBILE_GROUP_BY_ROLE) as UserRole[]

const me = (role: string): Me =>
  ({ profile: { id: 'p', role }, gates: { force_password_change: false, two_fa: { state: 'ok' }, agreement: null } }) as unknown as Me

describe('role release', () => {
  it('knows all 12 roles', () => {
    expect(ALL_ROLES).toHaveLength(12)
  })
  it.each(ALL_ROLES)('releases %s so it never lands on "Coming soon"', (role) => {
    expect(isRoleReleased(role)).toBe(true)
    expect(resolveDestination(me(role)).kind).not.toBe('coming_soon')
  })
  it('does not release unknown roles, null or undefined', () => {
    expect(isRoleReleased('scanner' as UserRole)).toBe(false)
    expect(isRoleReleased(null)).toBe(false)
    expect(isRoleReleased(undefined)).toBe(false)
  })
  it('opens the other role groups', () => {
    expect(otherRolesOpen).toBe(true)
  })
})

describe('resolveDestination for every role', () => {
  it.each(ALL_ROLES)('%s goes to its group home or web-only', (role) => {
    const group = MOBILE_GROUP_BY_ROLE[role]
    expect(resolveDestination(me(role))).toEqual(group ? { kind: 'home', href: `/${group}` } : { kind: 'web_only' })
  })
  it('staff share the admin shell', () => {
    expect(resolveDestination(me('staff'))).toEqual({ kind: 'home', href: '/admin' })
  })
  it('agreement_blocked wins over must_accept', () => {
    const m = me('student')
    ;(m.gates as any).agreement = { blocked: true, must_accept: true }
    expect(resolveDestination(m)).toEqual({ kind: 'gate', gate: 'agreement_blocked' })
  })
  it('2FA setup comes before verify and agreement', () => {
    const m = me('teacher')
    ;(m.gates as any).two_fa = { state: 'verify_required' }
    ;(m.gates as any).agreement = { must_accept: true }
    expect(resolveDestination(m)).toEqual({ kind: 'gate', gate: 'two_fa_verify' })
  })
})

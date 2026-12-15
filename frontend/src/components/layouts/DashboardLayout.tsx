'use client'

import * as React from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { AppSidebar, SidebarProvider } from '@/components/layouts/AppSidebar'
import { Topbar } from '@/components/layouts/Topbar'
import { getSidebarConfig } from '@/config/sidebar'
import type { SidebarMenuItem as SidebarMenuItemType } from '@/config/sidebar'
import { cn } from '@/lib/utils'
import { UserRole } from '@/types'
import { Toaster } from '@/components/ui/sonner'
import { getSetupStatus } from '@/lib/api/setup-status'
import { getDashboards } from '@/lib/api/dashboards'
import { getEmbeddedResourcesForUser, getEmbeddedResources } from '@/lib/api/embedded-resources'
import { useSchoolSettings } from '@/context/SchoolSettingsContext'
import { applyPluginInjections } from '@/config/pluginInjection'
import { LayoutDashboard, Globe, Star } from 'lucide-react'
import { UnsavedChangesProvider } from '@/components/unsaved-changes/UnsavedChangesProvider'
import { useCampus } from '@/context/CampusContext'
import { TourAssistantPanel } from '@/components/setup-assistant/TourAssistantPanel'
import { FeedbackWidget } from '@/components/feedback/FeedbackWidget'
import { SidebarThemeProvider } from '@/context/SidebarThemeContext'
import { AgreementGate } from '@/components/agreement/AgreementGate'
import { PermissionsProvider, usePermissions } from '@/context/PermissionsContext'
import { isPathHidden } from '@/config/moduleCatalog'
import { ViewOnlyGate } from '@/components/layouts/ViewOnlyGate'
import { MessagingNotificationProvider } from '@/context/MessagingNotificationContext'
import { GrievanceNotificationProvider } from '@/context/GrievanceNotificationContext'
import { PushNotificationPrompt } from '@/components/notifications/PushNotificationPrompt'
import { PaymentReminderToast } from '@/components/notifications/PaymentReminderToast'
import { CustomPagePopup } from '@/components/notifications/CustomPagePopup'
import { JcDialogHost } from '@/components/jahbadh/dialogs'

interface DashboardLayoutProps {
  children: React.ReactNode
  className?: string
  /** Override the role to use for menu items (useful when profile is loading) */
  role?: UserRole
}

function DashboardContent({ children, className, role: overrideRole }: DashboardLayoutProps) {
  const router = useRouter()
  const pathname = usePathname()
  const { profile, loading, mustChangePassword } = useAuth()
  const setupCheckedRef = React.useRef(false)
  const checkingSetupRef = React.useRef(false)

  // Every page opens at the top. The window is the scroll container here and pages load their
  // content after navigating, so the previous page's scroll position used to carry over (e.g. the
  // marking sheet opened halfway down). Only the path counts: changing ?section= etc. doesn't jump.
  React.useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  const [dynamicDashboards, setDynamicDashboards] = React.useState<SidebarMenuItemType[]>([])
  const [dynamicEmbeddedItems, setDynamicEmbeddedItems] = React.useState<SidebarMenuItemType[]>([])
  const [dynamicAdminEmbeddedItems, setDynamicAdminEmbeddedItems] = React.useState<SidebarMenuItemType[]>([])

  // Use override role if provided, otherwise use profile role
  const effectiveRole = overrideRole || profile?.role

  // Campus context — used to scope admin resource fetches to the selected campus
  const campusCtx = useCampus()
  const selectedCampusId = campusCtx?.selectedCampus?.id ?? null

  // Redirect to change-password page if admin has set force_password_change flag
  React.useEffect(() => {
    if (loading || !profile) return
    if (pathname?.startsWith('/auth/change-password')) return
    if (mustChangePassword) {
      router.replace('/auth/change-password')
    }
  }, [loading, profile, mustChangePassword, pathname, router])

  // Fetch user-created dashboards for the Resources sidebar section
  React.useEffect(() => {
    if (!profile?.id || effectiveRole !== 'admin') return
    let cancelled = false
    getDashboards().then((dashboards) => {
      if (cancelled) return
      const items: SidebarMenuItemType[] = dashboards.map((d) => ({
        title: d.title,
        href: `/admin/resources/dashboards/${d.id}`,
        icon: LayoutDashboard,
      }))
      setDynamicDashboards(items)
    }).catch(() => {})
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, effectiveRole])

  // Fetch all embedded resources for admin to inject into sidebar (once the campus is known: it
  // used to load without a campus and again with it).
  const campusLoading = !!campusCtx?.loading && !selectedCampusId
  const profileId = profile?.id ?? null
  React.useEffect(() => {
    if (!profileId || effectiveRole !== 'admin' || campusLoading) return
    let cancelled = false
    getEmbeddedResources(selectedCampusId ?? undefined).then((res) => {
      if (cancelled || !res.success || !res.data) return
      const items: SidebarMenuItemType[] = res.data.map((r) => ({
        title: r.title,
        href: `/admin/resources/embedded/${r.id}`,
        icon: Globe,
      }))
      setDynamicAdminEmbeddedItems(items)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [profileId, effectiveRole, selectedCampusId, campusLoading])

  // Fetch embedded resources for non-admin users to inject into sidebar
  React.useEffect(() => {
    if (!profile?.id || !effectiveRole) return
    if (!['student', 'teacher', 'parent'].includes(effectiveRole)) return
    let cancelled = false
    getEmbeddedResourcesForUser().then((res) => {
      if (cancelled || !res.success || !res.data) return
      const rolePrefix = `/${effectiveRole}/resources/embedded`
      const items: SidebarMenuItemType[] = res.data.map((r) => ({
        title: r.title,
        href: `${rolePrefix}/${r.id}`,
        icon: Globe,
      }))
      setDynamicEmbeddedItems(items)
    }).catch(() => {})
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, effectiveRole])

  // Check setup status for admin users
  React.useEffect(() => {
    if (loading || !profile) return
    if (effectiveRole !== 'admin') return
    if (pathname?.startsWith('/admin/setup')) return
    if (setupCheckedRef.current || checkingSetupRef.current) return
    // Never redirect super_admin to setup — they are impersonating and should have full access
    if (profile.role === 'super_admin') return

    const checkSetup = async () => {
      checkingSetupRef.current = true
      try {
        const status = await getSetupStatus()
        if (!status.isComplete) {
          router.replace('/admin/setup')
        }
      } catch {
        // Silently ignore — don't block the user on network errors
      } finally {
        checkingSetupRef.current = false
        setupCheckedRef.current = true
      }
    }

    checkSetup()
  }, [loading, profile, effectiveRole, pathname, router])

  const baseMenuItems = effectiveRole ? getSidebarConfig(effectiveRole) : []

  // Plugin injection: only for admin role, uses SchoolSettingsContext
  const { isPluginActive, settings } = useSchoolSettings()

  // Permissions — null means no profile assigned (full access)
  const { permissions, canUse, loading: permissionsLoading } = usePermissions()

  // Route guard: block direct URL navigation to restricted pages
  React.useEffect(() => {
    if (permissionsLoading) return
    if (!pathname) return
    // Dashboard root and user-profile management are always accessible
    const alwaysAllowed = [
      '/admin/dashboard',
      '/admin/settings/user-profiles',
      '/admin/profile',
      '/teacher/dashboard',
      '/student/dashboard',
      '/parent/dashboard',
    ]
    if (alwaysAllowed.some((p) => pathname.startsWith(p))) return

    // School module deny-list guard (super admin sets it via Module Access):
    const schoolDenied = settings?.denied_modules
    if (profile?.role !== 'super_admin' && schoolDenied && schoolDenied.length > 0 &&
        isPathHidden(pathname, new Set(schoolDenied))) {
      const home = profile?.role === 'student' || profile?.role === 'teacher' || profile?.role === 'parent' ? `/${profile.role}/dashboard` : '/admin/dashboard'
      router.replace(`${home}?access=denied`)
      return
    }

    if (permissions === null) return
    // Allow if any module key exactly matches or is a prefix of the current path
    const hasAccess = permissions.some(
      (p) => p.can_use && (pathname === p.module_key || pathname.startsWith(p.module_key + '/'))
    )
    if (!hasAccess) {
      router.replace('/admin/dashboard?access=denied')
    }
  }, [pathname, permissions, permissionsLoading, router, settings?.denied_modules, profile?.role])

  const menuItems = React.useMemo(() => {
    let items = baseMenuItems

    // 0. Hide any top-level item whose `pluginRequired` plugin isn't active for this school.
    items = items.filter((item) => !item.pluginRequired || isPluginActive(item.pluginRequired))

    // 1. Inject user-created dashboards into Resources section (existing logic)
    if (dynamicDashboards.length > 0) {
      items = items.map((item) => {
        if (item.title === 'Resources' && item.subItems) {
          return {
            ...item,
            subItems: [
              ...item.subItems,
              ...dynamicDashboards.filter(
                (d) => !item.subItems!.some((s) => s.href === d.href)
              ),
            ],
          }
        }
        return item
      })
    }

    // 2. Inject sidebar items for each active plugin (shared with the User Profiles picker
    // and the super-admin module catalog — see config/pluginInjection.ts).
    // NOTE: plugin injection runs before dynamic embedded items so the plain
    // "Embedded Resources" management link lands above the Premium Resources label.
    if (effectiveRole) {
      items = applyPluginInjections(items, effectiveRole as string, isPluginActive)
    }

    // 3. Inject dynamic embedded resources under Premium Resources (after plugins so the
    //    plain "Embedded Resources" management link is already in position above the label)
    const injectEmbedItems = (embed: SidebarMenuItemType[]) => {
      items = items.map((item) => {
        if (item.title === 'resources' && item.subItems) {
          const existingHrefs = new Set(item.subItems.map(s => s.href))
          const newItems = embed.filter(d => !existingHrefs.has(d.href))
          if (newItems.length === 0) return item
          const alreadyHasPremiumLabel = item.subItems.some(s => s.title === 'premium_resources' && s.isLabel)
          const toAppend: SidebarMenuItemType[] = []
          if (!alreadyHasPremiumLabel) {
            toAppend.push({ title: 'premium_resources', href: '#', icon: Star, isLabel: true })
          }
          toAppend.push(...newItems)
          return { ...item, subItems: [...item.subItems, ...toAppend] }
        }
        return item
      })
    }
    if (dynamicAdminEmbeddedItems.length > 0 && effectiveRole === 'admin') {
      injectEmbedItems(dynamicAdminEmbeddedItems)
    }
    if (dynamicEmbeddedItems.length > 0 && effectiveRole && ['student', 'teacher', 'parent'].includes(effectiveRole)) {
      injectEmbedItems(dynamicEmbeddedItems)
    }

    // 4. Apply custom menu order (if plugin active & order saved for this role)
    if (effectiveRole && isPluginActive('custom_menu')) {
      const roleOrder = settings?.custom_menu_order?.[effectiveRole]
      if (roleOrder && roleOrder.length > 0) {
        const itemMap = new Map(items.map((i) => [i.title, i]))
        const ordered: SidebarMenuItemType[] = []
        for (const title of roleOrder) {
          const item = itemMap.get(title)
          if (item) {
            ordered.push(item)
            itemMap.delete(title)
          }
        }
        // Append any sections not in the saved order (new sections, plugin injections)
        for (const item of itemMap.values()) {
          ordered.push(item)
        }
        items = ordered
      }
    }

    // 4.5. Filter out modules the super admin has denied for this school
    // (deny-list of module_keys/hrefs; null/unset = unrestricted, visible by default)
    const deniedModules = settings?.denied_modules
    if (deniedModules && deniedModules.length > 0) {
      const deniedSet = new Set(deniedModules)
      items = items
        .map((item) => {
          if (!item.subItems || item.subItems.length === 0) return item
          const filteredSubs = item.subItems.filter(
            (sub) => sub.isLabel || sub.href === '#' || !deniedSet.has(sub.href)
          )
          return { ...item, subItems: filteredSubs }
        })
        .filter((item) => {
          if (item.subItems) {
            const nonLabels = item.subItems.filter((s) => !s.isLabel && s.href !== '#')
            return nonLabels.length > 0
          }
          return !deniedSet.has(item.href)
        })
    }

    // 5. Filter items by user profile permissions (only when a profile is assigned)
    if (permissions !== null) {
      items = items
        .map((item) => {
          if (!item.subItems || item.subItems.length === 0) return item
          const filteredSubs = item.subItems.filter(
            (sub) => sub.isLabel || sub.href === '#' || canUse(sub.href)
          )
          return { ...item, subItems: filteredSubs }
        })
        .filter((item) => {
          if (item.subItems) {
            const nonLabels = item.subItems.filter((s) => !s.isLabel && s.href !== '#')
            return nonLabels.length > 0
          }
          return canUse(item.href)
        })
    }

    return items
  }, [baseMenuItems, dynamicDashboards, dynamicAdminEmbeddedItems, dynamicEmbeddedItems, effectiveRole, isPluginActive, settings, permissions, canUse])

  // Render dashboard immediately - no loading screens after auth
  // Setup check happens in background and redirects if needed

  return (
    <div className="flex min-h-screen bg-gray-50 dark:bg-gray-900">
      <AppSidebar menuItems={menuItems} />

      <div className={cn(
        'flex-1 flex flex-col transition-all duration-300 min-w-0',
        'lg:ml-0'
      )}>
        <Topbar />

        <main className={cn(
          'flex-1 p-4 md:p-6 lg:p-8',
          className
        )}>
          <ViewOnlyGate />
          {children}
        </main>
      </div>

      {/* Tour Assistant — fixed overlay, persists across all pages */}
      <TourAssistantPanel />

      {/* Feedback / Bug Report — fixed overlay, persists across all pages (hidden for super admin) */}
      {effectiveRole !== 'super_admin' && <FeedbackWidget />}

      {/* Web push permission prompt — fixed overlay, persists across all pages (hidden for super admin) */}
      {effectiveRole !== 'super_admin' && <PushNotificationPrompt />}

      {/* Conditional Overdue Payment Reminder Toast — auto-dismissing non-modal toast */}
      <PaymentReminderToast />

      {/* Role-targeted custom page/poster popup (Admin Settings → Public Pages) — hidden for super admin, who manages these rather than consumes them */}
      {effectiveRole !== 'super_admin' && <CustomPagePopup />}
    </div>
  )
}

export function DashboardLayout({ children, className, role }: DashboardLayoutProps) {
  return (
    <SidebarThemeProvider>
      <SidebarProvider>
        <AgreementGate>
          <UnsavedChangesGuard>
            <PermissionsProvider>
              <MessagingNotificationProvider>
                <GrievanceNotificationProvider>
                  <DashboardContent className={className} role={role}>
                    {children}
                  </DashboardContent>
                </GrievanceNotificationProvider>
              </MessagingNotificationProvider>
            </PermissionsProvider>
          </UnsavedChangesGuard>
        </AgreementGate>
        <Toaster />
        <JcDialogHost />
      </SidebarProvider>
    </SidebarThemeProvider>
  )
}

/** Conditionally wraps children with UnsavedChangesProvider when the plugin is active. */
function UnsavedChangesGuard({ children }: { children: React.ReactNode }) {
  const { isPluginActive } = useSchoolSettings()

  // Always the same element type: only the flag changes when settings load (no remount).
  return <UnsavedChangesProvider enabled={isPluginActive('unsaved_changes_warning')}>{children}</UnsavedChangesProvider>
}

import type { Server } from 'http'
import cron from 'node-cron'
import { stopFinaJobsRunner } from './services/fina/jobs-runner.service'
import { stopBulkSendJobsRunner } from './services/bulk-send-jobs-runner.service'
import { stopHifziJobsRunner } from './services/hifzi/jobs'
import { stopHifziAbsenceAlertCron } from './services/hifzi/attendance-alert.service'
import { stopHifziNightlyAssignmentCron } from './services/hifzi/plans.service'

/** Stops every interval runner and every node-cron task (cron, miqat, weather, fina, hifzi). */
export function stopBackgroundJobs(): void {
  const stops = [
    stopFinaJobsRunner,
    stopBulkSendJobsRunner,
    stopHifziJobsRunner,
    stopHifziAbsenceAlertCron,
    stopHifziNightlyAssignmentCron,
  ]
  for (const stop of stops) {
    try { stop() } catch (err) { console.error('stop job failed:', err) }
  }
  try {
    for (const task of cron.getTasks().values()) task.stop()
  } catch (err) {
    console.error('stop cron tasks failed:', err)
  }
}

export interface LifecycleDeps {
  exit: (code: number) => void
  stopJobs: () => void
  drainTimeoutMs: number
  flushMs: number
}

/**
 * SIGTERM/SIGINT: stop accepting, stop jobs, drain, exit 0 (hard timeout).
 * uncaughtException: log, exit 1 after a short flush. unhandledRejection: log only.
 * Returns the handlers for tests; `install` registers them on `process`.
 */
export function createLifecycle(server: Server, deps: LifecycleDeps) {
  let shuttingDown = false

  const shutdown = (signal: string): void => {
    if (shuttingDown) return
    shuttingDown = true
    console.log(`${signal} received: shutting down`)
    const hard = setTimeout(() => {
      console.error('Drain timeout, forcing exit')
      deps.exit(0)
    }, deps.drainTimeoutMs)
    hard.unref?.()
    deps.stopJobs()
    server.close(() => {
      clearTimeout(hard)
      deps.exit(0)
    })
    // Idle keep-alive sockets would otherwise hold close() open.
    ;(server as Server & { closeIdleConnections?: () => void }).closeIdleConnections?.()
  }

  const onUncaughtException = (error: Error): void => {
    console.error('❌ Uncaught Exception:', error)
    setTimeout(() => deps.exit(1), deps.flushMs).unref?.()
  }

  const onUnhandledRejection = (reason: unknown): void => {
    console.error('❌ Unhandled Rejection, reason:', reason)
  }

  const install = (): void => {
    process.on('SIGTERM', () => shutdown('SIGTERM'))
    process.on('SIGINT', () => shutdown('SIGINT'))
    process.on('uncaughtException', onUncaughtException)
    process.on('unhandledRejection', onUnhandledRejection)
  }

  return { shutdown, onUncaughtException, onUnhandledRejection, install }
}

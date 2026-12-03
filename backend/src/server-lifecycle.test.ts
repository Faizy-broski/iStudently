import { EventEmitter } from 'events'
import type { Server } from 'http'
import { createLifecycle } from './server-lifecycle'

jest.mock('./services/fina/jobs-runner.service', () => ({ stopFinaJobsRunner: jest.fn() }))
jest.mock('./services/bulk-send-jobs-runner.service', () => ({ stopBulkSendJobsRunner: jest.fn() }))
jest.mock('./services/hifzi/jobs', () => ({ stopHifziJobsRunner: jest.fn() }))
jest.mock('./services/hifzi/attendance-alert.service', () => ({ stopHifziAbsenceAlertCron: jest.fn() }))
jest.mock('./services/hifzi/plans.service', () => ({ stopHifziNightlyAssignmentCron: jest.fn() }))

const fakeServer = () => {
  const s = new EventEmitter() as unknown as Server
  ;(s as any).close = jest.fn((cb?: () => void) => cb?.())
  return s
}

describe('lifecycle', () => {
  beforeEach(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); jest.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => jest.restoreAllMocks())

  it('shutdown stops jobs, closes server, exits 0 once', () => {
    const exit = jest.fn(), stopJobs = jest.fn()
    const server = fakeServer()
    const lc = createLifecycle(server, { exit, stopJobs, drainTimeoutMs: 1000, flushMs: 1 })
    lc.shutdown('SIGTERM'); lc.shutdown('SIGINT')
    expect(stopJobs).toHaveBeenCalledTimes(1)
    expect((server as any).close).toHaveBeenCalledTimes(1)
    expect(exit).toHaveBeenCalledWith(0)
  })

  it('hard timeout exits 0 when close never completes', () => {
    jest.useFakeTimers()
    const exit = jest.fn()
    const server = fakeServer()
    ;(server as any).close = jest.fn()
    createLifecycle(server, { exit, stopJobs: jest.fn(), drainTimeoutMs: 10000, flushMs: 1 }).shutdown('SIGTERM')
    jest.advanceTimersByTime(10000)
    expect(exit).toHaveBeenCalledWith(0)
    jest.useRealTimers()
  })

  it('uncaughtException exits 1 after flush; unhandledRejection does not exit', () => {
    jest.useFakeTimers()
    const exit = jest.fn()
    const lc = createLifecycle(fakeServer(), { exit, stopJobs: jest.fn(), drainTimeoutMs: 1000, flushMs: 200 })
    lc.onUnhandledRejection(new Error('x'))
    expect(exit).not.toHaveBeenCalled()
    lc.onUncaughtException(new Error('y'))
    jest.advanceTimersByTime(200)
    expect(exit).toHaveBeenCalledWith(1)
    jest.useRealTimers()
  })
})

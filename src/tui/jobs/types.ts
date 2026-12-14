/**
 * Plain, Cordis-agnostic display row for one background job from
 * `ctx.jobs.list(sessionId)` in the `/jobs` overlay.
 * @module @tomowang/dsh-tui/tui/jobs/types
 */

export type JobRowStatus = 'running' | 'stopping' | 'completed' | 'killed' | 'failed'

export interface JobRow {
  readonly id: string
  readonly kind: string
  readonly label: string
  readonly status: JobRowStatus
  readonly progress: string | undefined
  readonly detail: string | undefined
  readonly startedAt: number
  readonly finishedAt: number | undefined
}

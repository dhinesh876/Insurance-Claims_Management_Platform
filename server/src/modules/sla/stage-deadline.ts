import type { Stage } from '../../engines'

/** Calculate the first time a workflow stage can be escalated. */
export function stageDeadline(stage: Stage, now: Date) {
  return stage.escalationHours ? new Date(now.getTime() + stage.escalationHours * 3_600_000) : undefined
}

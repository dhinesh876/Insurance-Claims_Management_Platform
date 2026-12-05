import type { Answers, Stage, Workflow } from '../../../../shared/types/schema'
import { matches } from '../../../../shared/validation/evaluate'

/** Follow the first matching route, then the stage default. */
export function nextStage(workflow: Workflow, stage: Stage, context: Answers) {
  const id = stage.routes.find(route => matches(route.when, context))?.next ?? stage.next
  return workflow.stages.find(candidate => candidate.id === id)
}

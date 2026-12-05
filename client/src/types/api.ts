import type { Answers, Configuration, Role, Status } from '../../../shared'

/** Public request/response shapes consumed by feature pages. */
export interface Viewer { id: string; orgId?: string; name: string; email: string; role: Role; mustChangePassword: boolean }
export interface Product { _id: string; name: string; type: string; description: string; draft?: Configuration; current?: string; sequence: number }
export interface Release { _id: string; number: number; config: Configuration; insuranceType: string }
export interface Evidence { _id: string; label: string; filename: string; state: 'Pending' | 'Verified' | 'Rejected'; comment?: string }
export interface Event { _id: string; actor: string; at: string; kind: string; detail: string }
export interface Claim {
  _id: string; productId: string; releaseId: string; number: string; productName: string; insuranceType: string;
  amount: number; approvedAmount?: number; status: Status; revision: number; answers: Answers;
  updatedAt: string; dueAt?: string; stageDueAt?: string; stageId?: string; stageLabel?: string; assignedRole?: Role;
  documents: Evidence[]; audit: Event[];
}

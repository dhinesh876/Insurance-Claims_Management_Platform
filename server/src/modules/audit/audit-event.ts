import { Types } from 'mongoose'
import { type Account, type Audit } from '../../common/database/models'

/** Build an audit entry to persist atomically with the associated claim change. */
export function audit(user: Account, kind: string, detail: string, extra: Partial<Audit> = {}): Audit {
  return { _id: new Types.ObjectId(), at: new Date(), actor: user.name, kind, detail, ...extra }
}

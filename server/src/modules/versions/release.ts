import { formFromSchema } from '../../engines'
import { Product, Published, type Account, type ClaimRecord } from '../../common/database/models'
import { HttpError } from '../../common/errors/http-error'
import { objectId } from '../../common/database/object-id'
import { organization } from '../../middleware/authorization'

/** Resolve a release using the acting user’s tenant and rebuild its form definition. */
export async function getRelease(user: Account, id: unknown) {
  const release = await Published.findOne({ _id: objectId.parse(id), orgId: organization(user) }).lean()
  if (!release) throw new HttpError(404, 'Published configuration not found.')
  return { ...release, config: { ...release.config, form: formFromSchema(release.jsonSchema) } }
}

/** Drafts may use the current product release. Submitted claims stay pinned. */
export async function formRelease(user: Account, claim: ClaimRecord) {
  if (claim.status !== 'Draft') return getRelease(user, String(claim.releaseId))
  const product = await Product.findOne({ _id: claim.productId, orgId: claim.orgId }).lean()
  return getRelease(user, String(product?.current ?? claim.releaseId))
}

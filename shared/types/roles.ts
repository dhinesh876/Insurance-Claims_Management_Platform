/** Canonical roles and statuses used by both application workspaces. */
export const roles = ['Super Admin', 'Organization Admin', 'Claims Officer', 'Reviewer', 'Customer'] as const
export const organizationAccountRoles = ['Customer', 'Claims Officer', 'Reviewer'] as const
export type Role = typeof roles[number]
export const reviewRoles = ['Claims Officer', 'Reviewer', 'Organization Admin'] as const
export const statuses = ['Draft', 'Pending', 'Needs information', 'Approved', 'Rejected'] as const
export type Status = typeof statuses[number]

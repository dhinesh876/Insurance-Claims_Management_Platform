import { Navigate, Route, Routes } from 'react-router-dom'
import type { Viewer } from '../types/api'
import { OrganizationsPage } from '../features/organizations/OrganizationsPage'
import { UsersPage } from '../features/users/UsersPage'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { ClaimsPage } from '../features/claims/ClaimsPage'
import { ClaimPage } from '../features/claims/ClaimPage'
import { NewClaimPage } from '../features/claims/NewClaimPage'
import { NotificationsPage } from '../features/notifications/NotificationsPage'
import { ProductPage, ProductsPage } from '../features/products/ProductPages'

/** Expose routes for the current UI role. API authorization remains authoritative. */
export function WorkspaceRoutes({ viewer }: { viewer: Viewer }) {
  const global=viewer.role==='Super Admin'
  const admin=viewer.role==='Organization Admin'
  const customer=viewer.role==='Customer'
  return <Routes>
      {global ? <><Route path="/organizations" element={<OrganizationsPage/>}/><Route path="*" element={<Navigate to="/organizations" replace/>}/></> : <>
        <Route index element={<DashboardPage viewer={viewer}/>}/>
        <Route path="/claims" element={<ClaimsPage viewer={viewer}/>}/>
        <Route path="/claims/:id" element={<ClaimPage viewer={viewer}/>}/>
        <Route path="/notifications" element={<NotificationsPage/>}/>
        {customer && <Route path="/new" element={<NewClaimPage/>}/>}
        {admin && <><Route path="/team" element={<UsersPage/>}/><Route path="/products" element={<ProductsPage/>}/><Route path="/products/:id" element={<ProductPage/>}/></>}
        <Route path="*" element={<Navigate to="/" replace/>}/>
      </>}
    </Routes>
}

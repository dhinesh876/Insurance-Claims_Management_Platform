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
import { PasswordPage } from '../features/auth/PasswordPage'

/** Expose routes for the current UI role. API authorization remains authoritative. */
export function WorkspaceRoutes({ viewer, updateViewer }: { viewer: Viewer; updateViewer: (viewer: Viewer) => void }) {
  const global=viewer.role==='Super Admin'
  const admin=viewer.role==='Organization Admin'
  const customer=viewer.role==='Customer'
  return <Routes>
      <Route path="/account/password" element={<PasswordPage changed={updateViewer}/>}/>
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

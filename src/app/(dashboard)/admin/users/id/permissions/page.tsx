// src/app/(dashboard)/admin/users/[id]/permissions/page.tsx
// Task 3 Part 3 (spec §17/§24) — Manage Permissions for an existing
// Receptionist: Staff Management → Receptionist → Edit → Manage Permissions.
// ADMIN/SUPER_ADMIN only, tenant-isolated, RECEPTIONIST-only targets.

import { prisma } from "@/lib/db"
import { requireUserManagement, AuthenticationError, AuthorizationError } from "@/lib/permissions"
import { redirect } from "next/navigation"
import Link from "next/link"
import { getFeatureAccess } from "@/lib/services/feature-gate"
import { getReceptionistPermissionConfig } from "@/lib/actions/user-permissions"
import { ReceptionistPermissionsEditor } from "@/components/admin/receptionist-permissions-editor"

interface PermissionsPageProps {
  params: Promise<{ id: string }>
}

export default async function ReceptionistPermissionsPage({ params }: PermissionsPageProps) {
  let session
  try {
    session = await requireUserManagement()
  } catch (error) {
    if (error instanceof AuthenticationError) redirect("/login")
    if (error instanceof AuthorizationError) redirect("/admin/users")
    throw error
  }

  const { id } = await params

  const target = await prisma.user.findFirst({
    where: { id, clinicId: session.clinicId, role: "RECEPTIONIST" },
    select: { id: true, name: true, email: true },
  })
  if (!target) redirect("/admin/users")

  // Clinic feature entitlements bound what can be granted (spec §12/§23) —
  // a module whose feature the Super Admin disabled is never shown here.
  const clinicFeatures = session.clinicId
    ? ((await getFeatureAccess(session.clinicId)) as Record<string, boolean>)
    : {}

  const config = await getReceptionistPermissionConfig(id)
  if (!config.success || !config.data) redirect(`/admin/users/edit/${id}`)

  return (
    <div className="space-y-6 animate-fade">
      <div>
        <Link href={`/admin/users/edit/${id}`} className="text-sm text-gray-500 hover:text-gray-700">
          ← Back to user
        </Link>
        <h1 className="text-page-title text-foreground mt-2">Manage Permissions</h1>
        <p className="text-body text-muted-foreground mt-1">
          Configure what <span className="font-medium">{config.data.userName}</span> ({config.data.email})
          can access and perform. Changes apply immediately after saving.
        </p>
      </div>

      <div className="premium-card p-6 md:p-8">
        <ReceptionistPermissionsEditor
          mode="edit"
          targetUser={{ id: config.data.userId, name: config.data.userName, email: config.data.email }}
          initialMode={config.data.mode}
          initialGrantedKeys={config.data.grantedKeys}
          clinicFeatures={clinicFeatures}
        />
      </div>
    </div>
  )
}
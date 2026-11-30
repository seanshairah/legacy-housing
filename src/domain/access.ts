import { securitySignal } from "../lib/security-monitor";
import { db, type Tx } from "../lib/db";
import { organisationForProperty } from "./organisations";
export type Actor = {
  id: string;
  apiPropertyId?: string;
  apiScopes?: string[];
};
export const rolePermissions: Record<string, readonly string[]> = {
  ADMIN: [
    "inventory",
    "admissions",
    "kyc",
    "medical",
    "finance",
    "finance.read",
    "leases",
    "operations",
    "reports",
    "settings",
    "audit",
  ],
  // Accommodation Administration approves applications, allocations, leases
  // and standard KYC documents. Medical declarations stay with MEDICAL_REVIEWER.
  ADMISSIONS: ["admissions", "kyc", "leases", "operations"],
  FINANCE: ["finance", "finance.read"],
  PROPERTY_MANAGER: ["inventory", "operations", "reports", "leases"],
  CARETAKER: ["operations"],
  MAINTENANCE_OFFICER: ["operations"],
  LEASING_OFFICER: ["leases"],
  FINANCE_APPROVER: ["finance", "finance.read"],
  PLATFORM_OPERATOR: [],
  KYC: ["kyc"],
  MEDICAL_REVIEWER: ["medical"],
  AUDITOR: ["finance.read", "reports", "audit"],
};
export { ROLE_LABELS, roleLabel } from "./roles";
export async function permit(
  actor: Actor,
  propertyId: string,
  capability: string,
  client: Tx | typeof db = db,
) {
  await organisationForProperty(propertyId, client);
  if (
    actor.apiPropertyId &&
    (actor.apiPropertyId !== propertyId ||
      !actor.apiScopes?.includes(capability))
  ) {
    await securitySignal({
      kind: "ACCESS_DENIED",
      subject: `${actor.id}:${capability}`,
      propertyId,
      actorId: actor.id,
    });
    throw new Error("FORBIDDEN");
  }
  const user = await client.user.findUnique({
    where: { id: actor.id },
    select: { active: true },
  });
  if (!user?.active) throw new Error("UNAUTHENTICATED");
  const grants = await client.membership.findMany({
    where: { userId: actor.id, propertyId },
  });
  if (!grants.some((g) => rolePermissions[g.role]?.includes(capability))) {
    await securitySignal({
      kind: "ACCESS_DENIED",
      subject: `${actor.id}:${capability}`,
      propertyId,
      actorId: actor.id,
    });
    throw new Error("FORBIDDEN");
  }
}
export async function ownerOrPermit(
  actor: Actor,
  userId: string,
  propertyId: string,
  capability: string,
  client: Tx | typeof db = db,
) {
  await organisationForProperty(propertyId, client);
  const user = await client.user.findUnique({
    where: { id: actor.id },
    select: { active: true },
  });
  if (!user?.active) throw new Error("UNAUTHENTICATED");
  if (actor.apiPropertyId || actor.id !== userId)
    await permit(actor, propertyId, capability, client);
}
export async function permitClientAdmin(
  actor: Actor,
  client: Tx | typeof db = db,
) {
  const user = await client.user.findUnique({
    where: { id: actor.id },
    select: { active: true },
  });
  if (!user?.active) throw new Error("UNAUTHENTICATED");
  const properties = await client.property.findMany({ select: { id: true } }),
    grants = await client.membership.findMany({
      where: { userId: actor.id, role: "ADMIN" },
      select: { propertyId: true },
    });
  if (
    actor.apiPropertyId ||
    !properties.length ||
    properties.some((p) => !grants.some((g) => g.propertyId === p.id))
  )
    throw new Error("CLIENT_ADMIN_REQUIRED");
}

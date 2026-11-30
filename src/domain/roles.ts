// The five roles named in the Scope of Works, plus the narrower roles that
// split their duties where the Fund wants separation.
export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "System Administrator",
  ADMISSIONS: "Accommodation Administration",
  FINANCE: "Finance",
  PROPERTY_MANAGER: "Property Management",
  CARETAKER: "Caretaker",
  MAINTENANCE_OFFICER: "Maintenance officer",
  LEASING_OFFICER: "Leasing officer",
  FINANCE_APPROVER: "Finance approver",
  PLATFORM_OPERATOR: "Platform operator",
  KYC: "Document reviewer",
  MEDICAL_REVIEWER: "Medical reviewer",
  AUDITOR: "Auditor (read only)",
};
export const roleLabel = (role: string) =>
  ROLE_LABELS[role] || role.replaceAll("_", " ").toLowerCase();

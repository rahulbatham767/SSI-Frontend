// The registrations endpoint includes accounts still completing identity checks.
// Only requests that reached administrative review belong in this list.
export function reviewStatus(item) {
  const status = String(item.registrationStatus || item.registration_status || item.status || "").toUpperCase();
  if (String(item.role).toLowerCase() === "admin") return null;
  switch (status) {
    case "PENDING_ADMIN_APPROVAL": return { state: "pending", provisioning_status: "pending" };
    case "REJECTED": return { state: "denied", provisioning_status: "disabled" };
    case "REGISTERED": return { state: "approved", provisioning_status: "completed" };
    case "APPROVED":
    case "PROVISIONING": return { state: "approved", provisioning_status: "in_progress" };
    case "FAILED": return { state: "approved", provisioning_status: "failed" };
    default: return null;
  }
}

export function auditTarget(log) {
  const details = log.details || {};
  return (
    details.deleted_username ||
    details.deletedUsername ||
    details.target_username ||
    details.targetUsername ||
    details.username ||
    details.organization_name ||
    details.organizationName ||
    details.deleted_user_email ||
    details.deletedUserEmail ||
    details.email ||
    details.targetUserId ||
    details.target_user_id ||
    details.deletedUserId ||
    details.deleted_user_id ||
    log.target ||
    "—"
  );
}

// "done" ends an exchange. Only the verifier's explicit verdict establishes a pass.
export function verificationState(record = {}) {
  const state = String(record.state || "").toLowerCase().replace(/-/g, "_");
  if (["abandoned", "declined", "rejected", "cancelled", "canceled", "expired", "deleted"].includes(state)) return "rejected";
  if (["failed", "not_verified"].includes(state)) return "not_verified";
  if (record.verified === true || record.verified === "true") return "verified";
  if (state === "done" || state === "verified") return "not_verified";
  if (state === "presentation_sent" && record.role === "verifier") return "presentation_received";
  return state || "request_sent";
}

export function cancellationMessage(data) {
  return data?.holder_notified === true || data?.holderNotified === true
    ? "Rejected. The person has been told."
    : "Rejected. Notification to the person was not confirmed.";
}

// Request restrictions and matching catalog entries describe what was asked for.
// Only display identifiers supplied with the record or the actual presentation.
export function extractLedgerIdentifiers(record) {
  const proof = record?.presentation || record?.by_format?.pres?.indy || record?.by_format?.pres?.anoncreds;
  const ids = proof?.identifiers || record?.identifiers || record?.issuance_sources || record?.issuanceSources;
  const source = Array.isArray(ids) && ids.length === 1 ? ids[0] : null;
  const read = (...keys) => {
    for (const item of [source, record]) {
      for (const key of keys) {
        const value = item?.[key];
        if (typeof value === "string" && value.trim()) return value.trim();
      }
    }
    return null;
  };
  return {
    schemaId: read("schema_id", "schemaId"),
    credDefId: read("cred_def_id", "credDefId", "credential_definition_id"),
    revRegId: read("rev_reg_id", "revRegId", "revocation_registry_id"),
    issuerDid: read("issuer_did", "issuerDid", "issuer_id"),
    timestamp: source?.timestamp ?? record?.timestamp ?? null,
  };
}

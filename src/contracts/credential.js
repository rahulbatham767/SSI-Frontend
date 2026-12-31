/**
 * Canonical snake_case credential contracts and ACA-Py / backend normalizers.
 *
 * Every stored credential and credential offer inside the frontend uses one
 * canonical snake_case representation with no camelCase compatibility aliases
 * or duplicate attribute/identifier keys.
 */

/**
 * @typedef {'active' | 'revoked' | 'unchecked' | 'not-revocable'} RevocationStatus
 */

/**
 * @typedef {Object} CanonicalCredential
 * @property {string} referent
 * @property {string} cred_def_id
 * @property {string} schema_id
 * @property {string} [rev_reg_id]
 * @property {string} [cred_rev_id]
 * @property {string} schema_name
 * @property {string} schema_version
 * @property {string} cred_def_tag
 * @property {string} issuer_did
 * @property {string} issuer_alias
 * @property {string} issuance_date
 * @property {boolean} revocable
 * @property {RevocationStatus} revocation_status
 * @property {'active' | 'revoked'} status
 * @property {Record<string, string>} attrs
 * @property {'stored'} lifecycle
 */

/**
 * @typedef {Object} CanonicalCredentialOffer
 * @property {string} cred_ex_id
 * @property {string} [connection_id]
 * @property {string} cred_def_id
 * @property {string} schema_id
 * @property {string} schema_name
 * @property {string} schema_version
 * @property {string} cred_def_tag
 * @property {string} issuer_did
 * @property {string} issuer_alias
 * @property {string} comment
 * @property {string} status
 * @property {string} display_status
 * @property {string | null} status_reason
 * @property {string} state
 * @property {Record<string, string>} attrs
 * @property {string} created_at
 */

export const normalizeAttrsMap = (rawAttrs) => {
  const attrs = {};
  if (Array.isArray(rawAttrs)) {
    rawAttrs.forEach((item) => {
      if (item && typeof item === "object") {
        const key = item.name || item.name_tag || item.key;
        if (key) attrs[key] = item.value !== undefined ? String(item.value) : "";
      }
    });
    return attrs;
  }
  if (rawAttrs && typeof rawAttrs === "object") {
    Object.entries(rawAttrs).forEach(([key, val]) => {
      attrs[key] = typeof val === "object" && val?.value !== undefined ? String(val.value) : String(val ?? "");
    });
  }
  return attrs;
};

export const formatCredentialTitle = (cred) => {
  const name = cred?.schema_name || "Verifiable Credential";
  const tag = cred?.cred_def_tag;
  return tag && tag !== "default" ? `${name} (${tag})` : name;
};

/**
 * @param {Record<string, any>} item
 * @param {number} [idx=0]
 * @returns {CanonicalCredential}
 */
export const normalizeStoredCredential = (item, idx = 0) => {
  const c = item?.raw || item?.credential || item || {};
  const referent = c.referent || c.credential_id || c.id || c.cred_ex_id || `cred-${idx + 1}`;
  const schemaId = c.schema_id || "";
  const credDefId = c.cred_def_id || c.credential_definition_id || "";
  const schemaParts = String(schemaId).split(":");
  const defParts = String(credDefId).split(":");
  const schemaName =
    c.schema_name ||
    (schemaParts.length >= 3 ? schemaParts[2] : null) ||
    (defParts.length >= 5 && defParts[4] !== "default" ? defParts[4] : null) ||
    "Verifiable Credential";
  const schemaVersion = c.schema_version || (schemaParts.length >= 4 ? schemaParts[3] : "1.0");
  const credDefTag = c.cred_def_tag || (defParts.length >= 5 ? defParts[4] : "default");
  const revRegId = c.rev_reg_id || c.revoc_reg_id || undefined;
  const credRevId = c.cred_rev_id !== undefined && c.cred_rev_id !== null ? String(c.cred_rev_id) : undefined;
  const issuerDid = c.issuer_did || schemaParts[0] || defParts[0] || "";
  const issuerAlias = c.issuer_alias || c.contact_label || "";
  const issuanceDate = c.issuance_date || c.created_at || c.issue_date || new Date().toISOString();
  const revocable = Boolean(revRegId);
  const revocationStatus =
    (c.revoked === true || (c.revoked == null && c.revocation_status === "revoked"))
      ? "revoked"
      : c.revoked === false
        ? "active"
        : revRegId
          ? "unchecked"
          : "not-revocable";

  return {
    referent,
    cred_def_id: credDefId,
    schema_id: schemaId,
    ...(revRegId ? { rev_reg_id: revRegId } : {}),
    ...(credRevId ? { cred_rev_id: credRevId } : {}),
    schema_name: schemaName,
    schema_version: schemaVersion,
    cred_def_tag: credDefTag,
    issuer_did: issuerDid,
    issuer_alias: issuerAlias,
    issuance_date: issuanceDate,
    revocable,
    revocation_status: revocationStatus,
    status: revocationStatus === "revoked" ? "revoked" : "active",
    attrs: normalizeAttrsMap(c.attrs || c.attributes || c.claims || {}),
    lifecycle: "stored",
  };
};

/**
 * @param {Record<string, any>} item
 * @param {number} [idx=0]
 * @param {string} [offerStatus='pending_acceptance']
 * @param {string} [displayStatus='Pending Acceptance']
 * @returns {CanonicalCredentialOffer}
 */
export const normalizeCredentialOffer = (
  item,
  idx = 0,
  offerStatus = "pending_acceptance",
  displayStatus = "Pending Acceptance"
) => {
  const o = item?.cred_ex_record || item || {};
  const credExId = o.cred_ex_id || o.credential_exchange_id || o.id || `offer-${idx + 1}`;
  const offerFmt = o.by_format?.cred_offer?.anoncreds || o.by_format?.cred_offer?.indy || {};
  const issueFmt = o.by_format?.cred_issue?.anoncreds || o.by_format?.cred_issue?.indy || {};
  const propFmt = o.by_format?.cred_proposal?.anoncreds || o.by_format?.cred_proposal?.indy || {};

  const credDefId = o.cred_def_id || o.credential_definition_id || offerFmt.cred_def_id || issueFmt.cred_def_id || propFmt.cred_def_id || "";
  const schemaId = o.schema_id || offerFmt.schema_id || issueFmt.schema_id || propFmt.schema_id || "";
  const schemaParts = String(schemaId).split(":");
  const defParts = String(credDefId).split(":");

  let schemaName = o.schema_name || offerFmt.schema_name || issueFmt.schema_name || "";
  if (!schemaName && schemaParts.length >= 3) schemaName = schemaParts[2];
  if (!schemaName && defParts.length >= 5 && defParts[4] !== "default") schemaName = defParts[4];
  if (!schemaName && o.comment && !String(o.comment).toLowerCase().includes("direct")) schemaName = o.comment;
  if (!schemaName) schemaName = "Verifiable Credential";

  const schemaVersion = o.schema_version || (schemaParts.length >= 4 ? schemaParts[3] : "1.0");
  const credDefTag = o.cred_def_tag || (defParts.length >= 5 ? defParts[4] : "default");
  const rawDid = o.issuer_did || o.sender_did || o.their_did || schemaParts[0] || defParts[0] || "";
  const issuerDid = rawDid && !String(rawDid).startsWith("did:") ? `did:sov:${rawDid}` : rawDid;
  const issuerAlias = o.issuer_alias || o.contact_label || o.their_label || "";

  const rawAttrs =
    o.cred_preview?.attributes ||
    o.cred_offer?.credential_preview?.attributes ||
    o.cred_proposal?.credential_preview?.attributes ||
    o.credential_proposal_dict?.credential_proposal?.attributes ||
    o.credential_offer_dict?.credential_preview?.attributes ||
    offerFmt.attributes ||
    issueFmt.attributes ||
    o.attrs ||
    o.attributes ||
    {};

  return {
    cred_ex_id: credExId,
    ...(o.connection_id ? { connection_id: o.connection_id } : {}),
    cred_def_id: credDefId,
    schema_id: schemaId,
    schema_name: schemaName,
    schema_version: schemaVersion,
    cred_def_tag: credDefTag,
    issuer_did: issuerDid,
    issuer_alias: issuerAlias,
    comment: o.comment || o.cred_offer?.comment || o.cred_proposal?.comment || "Official Credential Offer",
    status: offerStatus,
    display_status: displayStatus,
    status_reason: o.error_msg || null,
    state: String(o.state || "").toLowerCase().replace(/_/g, "-"),
    attrs: normalizeAttrsMap(rawAttrs),
    created_at: o.created_at || new Date().toISOString(),
  };
};

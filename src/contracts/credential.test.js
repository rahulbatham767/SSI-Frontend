import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeStoredCredential, normalizeCredentialOffer } from "./credential.js";

const FORBIDDEN_CREDENTIAL_ALIASES = [
  "id",
  "credential_id",
  "credentialDefinition",
  "credentialDefinitionId",
  "credDefId",
  "schemaId",
  "schema",
  "schemaName",
  "schemaVersion",
  "type",
  "issuer",
  "issuerName",
  "issuerDid",
  "issuanceDate",
  "issuedAt",
  "issueDate",
  "created_at",
  "revocationStatus",
  "attributes",
  "claims",
  "raw",
];

describe("Canonical snake_case credential contract", () => {
  it("normalizes stored wallet credentials to strictly canonical snake_case without duplicate aliases", () => {
    const upstream = {
      referent: "8373caa5-4f90-41bf-8a13-c1a1d7bf4c3a",
      schema_id: "9A6Rs14sDCKjxDPJ2YnS8R:2:document:1.0",
      cred_def_id: "9A6Rs14sDCKjxDPJ2YnS8R:3:CL:915:document",
      rev_reg_id: "9A6Rs14sDCKjxDPJ2YnS8R:4:9A6Rs14sDCKjxDPJ2YnS8R:3:CL:915:document:CL_ACCUM:0",
      cred_rev_id: "1",
      attrs: { number: "1234567890", name: "Rahul Batham" },
      schema_name: "document",
      schema_version: "1.0",
      cred_def_tag: "document",
      issuer_did: "9A6Rs14sDCKjxDPJ2YnS8R",
      issuer_alias: "Demo University 4601",
      created_at: "2026-12-29T10:34:49.937Z",
    };

    const normalized = normalizeStoredCredential(upstream, 0);

    assert.equal(normalized.referent, "8373caa5-4f90-41bf-8a13-c1a1d7bf4c3a");
    assert.equal(normalized.cred_def_id, "9A6Rs14sDCKjxDPJ2YnS8R:3:CL:915:document");
    assert.equal(normalized.schema_id, "9A6Rs14sDCKjxDPJ2YnS8R:2:document:1.0");
    assert.equal(normalized.rev_reg_id, upstream.rev_reg_id);
    assert.equal(normalized.cred_rev_id, "1");
    assert.equal(normalized.schema_name, "document");
    assert.equal(normalized.schema_version, "1.0");
    assert.equal(normalized.cred_def_tag, "document");
    assert.equal(normalized.issuer_did, "9A6Rs14sDCKjxDPJ2YnS8R");
    assert.equal(normalized.issuer_alias, "Demo University 4601");
    assert.equal(normalized.issuance_date, "2026-12-29T10:34:49.937Z");
    assert.equal(normalized.revocable, true);
    assert.equal(normalized.revocation_status, "unchecked");
    assert.equal(normalized.status, "active");
    assert.deepEqual(normalized.attrs, { number: "1234567890", name: "Rahul Batham" });
    assert.equal(normalized.lifecycle, "stored");

    for (const forbidden of FORBIDDEN_CREDENTIAL_ALIASES) {
      assert.equal(Object.prototype.hasOwnProperty.call(normalized, forbidden), false, `Forbidden duplicate key: ${forbidden}`);
    }
  });

  it("normalizes credential offers to strictly canonical snake_case without duplicate aliases", () => {
    const offer = {
      cred_ex_id: "f13cba55-944c-4171-90c6-d4ab2d76d7a9",
      connection_id: "08a7e201-af97-4362-a060-68be5cd10992",
      state: "offer-received",
      issuer_alias: "Demo University 4601",
      by_format: {
        cred_offer: {
          anoncreds: {
            schema_id: "9A6Rs14sDCKjxDPJ2YnS8R:2:document:1.0",
            cred_def_id: "9A6Rs14sDCKjxDPJ2YnS8R:3:CL:915:document",
          },
        },
      },
      cred_offer: {
        comment: "Direct student identity credential issuance",
        credential_preview: {
          attributes: [
            { name: "number", value: "1234567890" },
            { name: "name", value: "Rahul Batham" },
          ],
        },
      },
      created_at: "2026-12-29T10:33:00.000Z",
    };

    const normalized = normalizeCredentialOffer(offer, 0);

    assert.equal(normalized.cred_ex_id, "f13cba55-944c-4171-90c6-d4ab2d76d7a9");
    assert.equal(normalized.cred_def_id, "9A6Rs14sDCKjxDPJ2YnS8R:3:CL:915:document");
    assert.equal(normalized.schema_id, "9A6Rs14sDCKjxDPJ2YnS8R:2:document:1.0");
    assert.equal(normalized.issuer_alias, "Demo University 4601");
    assert.deepEqual(normalized.attrs, { number: "1234567890", name: "Rahul Batham" });
    assert.equal(Object.prototype.hasOwnProperty.call(normalized, "attributes"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(normalized, "claims"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(normalized, "credDefId"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(normalized, "credentialDefinitionId"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(normalized, "raw"), false);
  });
});

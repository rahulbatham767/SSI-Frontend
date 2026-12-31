import { test } from "node:test";
import assert from "node:assert/strict";
import { proofRestrictions } from "./proof.js";
import { normalizeStoredCredential } from "./credential.js";

test("every issuer alternative also requires the selected document", () => {
  const rules = [{ issuer_id: "a" }, { issuer_id: "b" }];
  assert.deepEqual(proofRestrictions("s", "d", rules), rules.map(rule => ({ ...rule, schema_id: "s", cred_def_id: "d" })));
  assert.throws(() => proofRestrictions("s", "d", [{ schema_id: "another" }]));
  assert.deepEqual(proofRestrictions(), []);
});

test("canonical revocation status survives wallet normalization", () => {
  assert.equal(normalizeStoredCredential({ revocation_status: "revoked" }).status, "revoked");
});

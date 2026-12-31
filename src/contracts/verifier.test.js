import test from "node:test";
import assert from "node:assert/strict";
import { cancellationMessage, extractLedgerIdentifiers, verificationState } from "./verifier.js";

test("only explicit proof verdicts allow a pass", () => {
  for (const state of ["done", "verified"]) {
    for (const verified of [false, "false", undefined, null]) {
      assert.equal(verificationState({ state, verified }), "not_verified");
    }
    for (const verified of [true, "true"]) {
      assert.equal(verificationState({ state, verified }), "verified");
    }
  }
  assert.notEqual(verificationState({ success: true }), "verified");
  assert.equal(verificationState({ state: "failed", verified: true }), "not_verified");
  assert.equal(verificationState({ state: "cancelled", verified: true }), "rejected");
});

test("receiving a presentation is separate from a failed verdict", () => {
  assert.equal(verificationState({ state: "presentation-received", verified: false }), "presentation_received");
  assert.equal(verificationState({ state: "presentation_sent", role: "verifier" }), "presentation_received");
});

test("a cancellation does not imply delivery", () => {
  assert.match(cancellationMessage({ holder_notified: true }), /has been told/);
  for (const holder_notified of [undefined, false, "false"]) {
    assert.match(cancellationMessage({ holder_notified }), /not confirmed/);
  }
});

test("catalog entries, requests and disclosed answers cannot supply ledger evidence", () => {
  const record = {
    presentation_request: { requested_attributes: { name: { restrictions: [{ schema_id: "requested" }] } } },
    revealed_attributes: { issuer_did: "untrusted", rev_reg_id: "untrusted" },
  };
  const empty = { schemaId: null, credDefId: null, revRegId: null, issuerDid: null, timestamp: null };
  assert.deepEqual(extractLedgerIdentifiers(null), empty);
  assert.deepEqual(extractLedgerIdentifiers(record, [{ schemaId: "other" }]), empty);
  assert.deepEqual(extractLedgerIdentifiers({ presentation: { identifiers: [{ schema_id: "one" }, { cred_def_id: "two" }] } }), empty);
  assert.deepEqual(extractLedgerIdentifiers({ presentation: { identifiers: [{ schema_id: "one", cred_def_id: "two" }] } }),
    { ...empty, schemaId: "one", credDefId: "two" });
});

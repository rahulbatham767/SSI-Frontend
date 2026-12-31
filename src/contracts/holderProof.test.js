import { it } from "node:test";
import assert from "node:assert/strict";
import { canUseCredential, holderProofSelection, holderProofTerms } from "./holderProof.js";

const document = { referent: "doc-1", revocable: true, attrs: { name: "Example", age: "25" } };
const active = { state: "active" };

it("keeps a grouped disclosure decision together and submits only verifier referents", () => {
  const request = holderProofTerms({ group: { names: ["name", "age"] } });
  assert.deepEqual(request.attributeGroups, [{ referent: "group", names: ["name", "age"] }]);
  assert.deepEqual(holderProofSelection(request, document, active, { group: false, age: true }), {
    credential_selection: { group: "doc-1" },
    revealed_attributes: { group: false },
  });
  assert.throws(() => holderProofSelection(request, document, active, { age: true }));
});

it("preserves repeated names and both bounds without adding attributes to predicate-only checks", () => {
  const request = holderProofTerms({}, {
    lower: { name: "age", p_type: ">=", p_value: 18 },
    upper: { name: "age", p_type: "<", p_value: 65 },
  });
  assert.deepEqual(request.requestedAttributes, []);
  assert.deepEqual(holderProofSelection(request, document, active, {}), {
    credential_selection: { lower: "doc-1", upper: "doc-1" },
    revealed_attributes: {},
  });
});

it("does not fabricate referents or submit empty, ambiguous or incomplete requests", () => {
  for (const request of [
    holderProofTerms({}, {}),
    holderProofTerms(["name"]),
    holderProofTerms({ a: { names: [] } }),
    holderProofTerms({ a: { name: "name" } }, { a: { name: "age", p_type: ">=", p_value: 18 } }),
  ]) {
    assert.equal(request.valid, false);
    assert.throws(() => holderProofSelection(request, document, active, {}));
  }
});

it("blocks cancelled, unchecked and unavailable documents for presentation", () => {
  assert.equal(canUseCredential(document, active), true);
  assert.equal(canUseCredential({ ...document, revocable: false }), true);
  assert.equal(canUseCredential({ ...document, revocation_status: "revoked" }, active), false);
  assert.equal(canUseCredential(undefined, active), false);
  for (const state of [undefined, "checking", "error", "revoked"]) {
    assert.equal(canUseCredential(document, { state }), false);
  }
});

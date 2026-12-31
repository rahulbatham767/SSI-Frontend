import test from "node:test";
import assert from "node:assert/strict";
import { reviewStatus, auditTarget } from "./admin.js";

test("review history separates decisions, incomplete setup and pre-review accounts", () => {
  const status = registration_status => reviewStatus({ registration_status });
  assert.equal(status("PENDING_VERIFICATION"), null);
  assert.equal(status("PENDING_ADMIN_APPROVAL").state, "pending");
  assert.equal(reviewStatus({ registrationStatus: "REJECTED", approvedAt: "earlier" }).state, "denied");
  assert.equal(status("PROVISIONING").provisioning_status, "in_progress");
  assert.equal(status("FAILED").provisioning_status, "failed");
  assert.equal(status("REGISTERED").provisioning_status, "completed");
  assert.equal(reviewStatus({ role: "admin", registrationStatus: "REGISTERED" }), null);
});

test("audit targets identify the affected user independently of the actor", () => {
  const entry = details => auditTarget({ userId: "actor", details });
  assert.equal(entry({ deleted_user_id: "deleted" }), "deleted");
  assert.equal(entry({ targetUserId: "suspended" }), "suspended");
  assert.equal(entry({}), "—");
});

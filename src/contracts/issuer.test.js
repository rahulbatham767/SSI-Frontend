import test from "node:test";
import assert from "node:assert/strict";
import { linkDefinitions, matchesSchema } from "./issuer.js";

const library = { id: "issuer:2:LibraryPass:1.0", name: "LibraryPass", seqNo: 47, attributes: ["student_id", "department"] };
const campus = { ...library, id: "issuer:2:CampusCard:1.0", name: "CampusCard", seqNo: 43 };
const definition = { id: "issuer:3:CL:43:campus", schemaId: campus.id, tag: "campus", attributes: ["student_id"] };

test("a shared set of attributes cannot relabel an offer or link a second template", () => {
  const [linked] = linkDefinitions([library, campus], [definition]);
  assert.equal(linked.schemaId, campus.id);
  assert.equal(linked.schemaName, campus.name);
  assert.deepEqual(linked.attributes, campus.attributes);
  assert.equal(matchesSchema(library, linked), false);
  assert.equal(matchesSchema(campus, linked), true);
});

test("a full schema ID takes precedence over tag, name, version and sequence hints", () => {
  assert.equal(matchesSchema({ ...campus, id: "issuer:2:CampusCard:2.0" }, { ...definition, seqNo: 43 }), false);
  assert.equal(matchesSchema(campus, { tag: campus.name, schemaName: campus.name }), false);
  assert.equal(matchesSchema(campus, { schemaId: "43" }), true);
  assert.equal(matchesSchema(campus, { seqNo: 43 }), true);
  assert.deepEqual(linkDefinitions([campus], [{ ...definition, id: "" }]), []);
});

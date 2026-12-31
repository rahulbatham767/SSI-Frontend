// AnonCreds ORs array entries. Each alternative must satisfy the selected document constraints.
export function proofRestrictions(schemaId, credDefId, alternatives = []) {
  const anchor = {
    ...(schemaId ? { schema_id: schemaId } : {}),
    ...(credDefId ? { cred_def_id: credDefId } : {}),
  };
  if (!alternatives?.length) return Object.keys(anchor).length ? [anchor] : [];
  return alternatives.map((rule) => {
    if (!rule || typeof rule !== "object" || Array.isArray(rule) || !Object.keys(rule).length ||
        Object.keys(anchor).some((key) => key in rule && rule[key] !== anchor[key])) {
      throw new Error("Invalid or conflicting proof restrictions");
    }
    return { ...rule, ...anchor };
  });
}

// A tag, display name or list of fields is never an identity for a ledger schema.
export function matchesSchema(schema, definition) {
  if (!schema || !definition) return false;
  const reference = String(definition.schemaId || definition.schema_id || "");
  const sequence = String(definition.seqNo || reference);
  if (reference && !/^\d+$/.test(reference)) {
    return reference === (schema.id || schema.schema_id || schema.schemaId);
  }
  return /^\d+$/.test(sequence) && sequence === String(schema.seqNo);
}

export function linkDefinitions(schemas, definitions) {
  return definitions.filter((d) => d.id?.includes(":3:CL:")).map((definition) => {
    const schema = schemas.find((s) => matchesSchema(s, definition));
    return {
      ...definition,
      schemaId: schema?.id || definition.schemaId,
      schemaName: schema?.name || definition.schemaName || definition.id,
      attributes: schema?.attributes?.length ? schema.attributes : definition.attributes || [],
    };
  });
}

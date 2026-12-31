// A group has one consent decision in AnonCreds, even when it contains several names.
// An array without explicit referents is display data, not an actionable proof request.
function entries(specs) {
  if (Array.isArray(specs)) return specs.map((spec) => [spec?.referent, spec]);
  return Object.entries(specs || {});
}

export function holderProofTerms(attributes, predicates) {
  const groups = entries(attributes).map(([referent, spec]) => {
    const names = spec?.names ?? [typeof spec === "string" ? spec : spec?.name ?? spec?.attribute];
    return { referent, names: Array.isArray(names) ? names : [] };
  });
  const checks = entries(predicates).map(([referent, spec]) => ({
    referent,
    name: spec?.name ?? spec?.attribute,
    p_type: spec?.p_type ?? spec?.operator,
    p_value: spec?.p_value ?? spec?.value,
  }));
  const refs = [...groups, ...checks].map((term) => term.referent);
  const nonempty = (value) => typeof value === "string" && value.trim().length > 0;
  const valid = refs.length > 0 && refs.every(nonempty) && new Set(refs).size === refs.length &&
    groups.every(({ names }) => names.length > 0 && names.every(nonempty)) &&
    checks.every((p) => nonempty(p.name) && [">=", ">", "<=", "<"].includes(p.p_type) &&
      p.p_value != null && Number.isFinite(Number(p.p_value)));
  if (!valid) return { attributeGroups: [], requestedAttributes: [], requestedPredicates: [], valid: false };
  return {
    attributeGroups: groups,
    requestedAttributes: [...new Set(groups.flatMap((group) => group.names))],
    requestedPredicates: checks,
    valid: true,
  };
}

export function canUseCredential(credential, check) {
  return Boolean(credential?.referent && credential.revocation_status !== "revoked" &&
    (!credential.revocable || check?.state === "active"));
}

// Send decisions only. The backend binds the selected document to the real request,
// checking restrictions and revocation before it constructs the presentation.
export function holderProofSelection(request, credential, check, choices) {
  if (!request?.valid || !canUseCredential(credential, check)) {
    throw new Error("Choose an eligible document for this request.");
  }
  const refs = [...request.attributeGroups, ...request.requestedPredicates];
  return {
    credential_selection: Object.fromEntries(refs.map(({ referent }) => [referent, credential.referent])),
    revealed_attributes: Object.fromEntries(request.attributeGroups.map(({ referent }) => {
      if (typeof choices[referent] !== "boolean") throw new Error("Review every requested detail.");
      return [referent, choices[referent]];
    })),
  };
}

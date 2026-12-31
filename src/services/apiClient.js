import { extractLedgerIdentifiers, verificationState } from "../contracts/verifier.js";
import { holderProofTerms } from "../contracts/holderProof.js";
import { proofRestrictions } from "../contracts/proof.js";
import { auditTarget, reviewStatus } from "../contracts/admin.js";
/**
 * API Client for SSI Application (React JavaScript).
 * 
 * Bridges frontend components with either Mock services (for offline demo)
 * or real backend API routes mounted on SSI Backend (/api/v1).
 * 
 * Configured via .env:
 * VITE_USE_MOCK=false
 * VITE_API_BASE_URL=/api/v1
 */
import {
  apiClient,
  ENDPOINTS,
  authApi,
  adminApi,
  issuerApi,
  holderApi,
  verifierApi,
  connectionsApi,
} from "./api/index.js";
import {
  normalizeStoredCredential,
  normalizeCredentialOffer,
} from "../contracts/credential.js";

// Permanently disabled mock mode - always false
export const getIsMockMode = () => false;
export const MOCK_MODE = false;

const extractList = (payload) => {
  const candidates = [
    payload?.data?.results,
    payload?.data?.connections,
    payload?.data,
    payload?.results,
    payload?.connections,
    payload,
  ];
  return candidates.find(Array.isArray) || [];
};

/**
 * Authentication Service
 */
export const authService = {
  login: async ({ username, email, password }) => {
    const res = await authApi.login({
      email: email || username,
      username: username || email,
      password,
    });
    return res;
  },

  register: async (registerData) => {
    const res = await authApi.register(registerData);
    return res;
  },

  checkUsername: async (username) => {
    return await authApi.checkUsername(username);
  },

  resendOtp: async (params) => {
    const payload = typeof params === "string" ? { email: params } : params;
    return await authApi.resendOtp(payload);
  },

  verifyEmail: async (payload) => {
    return await authApi.verifyEmail(payload);
  },

  forgotPassword: async (payload) => {
    return await authApi.forgotPassword(payload);
  },

  resetPassword: async (payload) => {
    return await authApi.resetPassword(payload);
  },

  changePassword: async (payload) => {
    return await authApi.changePassword(payload);
  },

  verifyEkyc: async (payload) => {
    return await authApi.verifyOfflineEkyc(payload);
  },

  submitApproval: async (payload) => {
    return await authApi.submitForApproval(payload);
  },

  getRegistrationStatus: async (userId) => {
    return await authApi.getRegistrationStatus(userId);
  },

  logout: async () => {
    try {
      const res = await authApi.logout();
      return res;
    } catch {
      return { success: true };
    }
  },

  getSession: () => {
    const storedUser = localStorage.getItem("user");
    return {
      isAuthenticated: !!storedUser,
      user: storedUser ? JSON.parse(storedUser) : null,
    };
  },
};

/**
 * Issuer Service
 */
/**
 * Helper to build requiredHolderAttributes schema descriptors matching backend Swagger spec
 */
export const buildRequiredHolderAttributes = (attributes) => {
  if (!Array.isArray(attributes) || attributes.length === 0) return [];

  return attributes.map((attr) => {
    let name;
    let label = "";
    let type = "string";
    let required = true;
    let description = "";

    if (typeof attr === "object" && attr !== null) {
      name = attr.name || attr.key || "";
      label = attr.label || "";
      type = attr.type || "string";
      required = attr.required !== false;
      description = attr.description || "";
    } else {
      name = String(attr || "").trim();
    }

    if (!label) {
      label = name
        .replace(/_/g, " ")
        .replace(/([A-Z])/g, " $1")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\b\w/g, (c) => c.toUpperCase());
    }

    if (!type || type === "string") {
      if (/year|age|amount|salary|roll|gpa|cgpa|tier|rank|code/i.test(name)) {
        type = "number";
      } else {
        type = "string";
      }
    }

    if (!description) {
      description = `Enter your ${label.toLowerCase()}`;
    }

    return {
      name,
      label,
      type,
      required,
      description,
    };
  });
};

export const issuerService = {
  getDID: async () => {

    try {
      // 1. Fetch live public DID from subwallet
      const res = await apiClient.get(ENDPOINTS.WALLET.PUBLIC_DID);
      const resData = res.data?.data?.result || res.data?.result || res.data?.data || res.data;
      const rawDid = resData?.did || resData?.publicDid;
      if (rawDid) {
        const formattedDid = rawDid.startsWith("did:") ? rawDid : `did:sov:${rawDid}`;
        const didPayload = {
          did: formattedDid,
          rawDid,
          verkey: resData?.verkey || null,
          method: resData?.method || "sov",
          role: resData?.role || "issuer",
          posture: resData?.posture || "posted",
        };
        try {
          const stored = localStorage.getItem("user");
          if (stored) {
            const u = JSON.parse(stored);
            if (!u.did || u.did !== formattedDid) {
              u.did = formattedDid;
              u.rawDid = rawDid;
              if (resData?.verkey) u.verkey = resData.verkey;
              localStorage.setItem("user", JSON.stringify(u));
            }
          }
        } catch {
          // ignore storage error
        }
        return {
          success: true,
          data: didPayload,
          did: formattedDid,
        };
      }
    } catch (err) {
      console.warn("Could not fetch public DID from /wallet/did/public:", err?.message || err);
    }

    try {
      // 2. Fallback to /auth/me user profile
      const meRes = await authApi.getMe();
      const meData = meRes?.data || meRes?.user || meRes;
      const rawDid = meData?.did || meData?.publicDid;
      if (rawDid) {
        const formattedDid = rawDid.startsWith("did:") ? rawDid : `did:sov:${rawDid}`;
        const didPayload = {
          did: formattedDid,
          rawDid,
          verkey: meData?.verkey || null,
          method: "sov",
          role: meData?.role || "issuer",
        };
        try {
          const stored = localStorage.getItem("user");
          if (stored) {
            const u = JSON.parse(stored);
            u.did = formattedDid;
            u.rawDid = rawDid;
            if (meData?.verkey) u.verkey = meData.verkey;
            localStorage.setItem("user", JSON.stringify(u));
          }
        } catch {
          // ignore storage error
        }
        return {
          success: true,
          data: didPayload,
          did: formattedDid,
        };
      }
    } catch (err) {
      console.warn("Could not fetch DID from /auth/me:", err?.message || err);
    }

    try {
      // 3. Fallback to /wallet/dids list
      const didsRes = await apiClient.get(ENDPOINTS.WALLET.DIDS);
      const didList = didsRes.data?.data?.results || didsRes.data?.results || didsRes.data || [];
      if (Array.isArray(didList) && didList.length > 0) {
        const posted = didList.find((d) => d.posture === "posted" || d.metadata?.posted) || didList[0];
        const rawDid = posted.did;
        if (rawDid) {
          const formattedDid = rawDid.startsWith("did:") ? rawDid : `did:sov:${rawDid}`;
          return {
            success: true,
            data: {
              did: formattedDid,
              rawDid,
              verkey: posted.verkey || null,
              method: posted.method || "sov",
              posture: posted.posture || "posted",
            },
            did: formattedDid,
          };
        }
      }
    } catch (err) {
      console.warn("Could not fetch DIDs from /wallet/dids:", err?.message || err);
    }

    // 4. Fallback to session user in localStorage
    try {
      const stored = localStorage.getItem("user");
      if (stored) {
        const u = JSON.parse(stored);
        const rawDid = u?.did || u?.rawDid;
        if (rawDid) {
          const formattedDid = rawDid.startsWith("did:") ? rawDid : `did:sov:${rawDid}`;
          return {
            success: true,
            data: {
              did: formattedDid,
              rawDid,
              verkey: u.verkey || null,
              method: "sov",
            },
            did: formattedDid,
          };
        }
      }
    } catch {
      // ignore
    }

    // 5. If unprovisioned on ACA-Py ledger, return null DID (do NOT fake another user's DID)
    return {
      success: true,
      data: {
        did: null,
        rawDid: null,
        verkey: null,
        method: "sov",
        status: "NOT_PROVISIONED",
      },
      did: null,
    };
  },

  getDashboardStats: async () => {
    try {
      const res = await issuerApi.getDashboardStats();
      return res;
    } catch (err) {
      return { success: false, error: err };
    }
  },

  getSchemas: async () => {
    try {
      // Real-time backend endpoint: GET /api/v1/issuer/schemas
      const res = await issuerApi.getCreatedSchemas();
      const rawData = res?.data?.schemas || res?.data?.results || res?.data || res?.schemas || res || [];
      if (!Array.isArray(rawData) && !Array.isArray(rawData?.schema_ids)) throw new Error("Invalid schema list");
      const rawList = Array.isArray(rawData)
        ? rawData
        : Array.isArray(rawData?.schema_ids)
          ? rawData.schema_ids
          : [];

      const storedUser = localStorage.getItem("user");
      let currentIssuerDid = null;
      if (storedUser) {
        try {
          const u = JSON.parse(storedUser);
          currentIssuerDid = (u.rawDid || u.did || "").replace(/^did:sov:/, "").trim();
        } catch {
          // ignore
        }
      }
      let authoredCache = [];
      if (currentIssuerDid) {
        try {
          authoredCache = JSON.parse(localStorage.getItem(`ssi_authored_schemas_${currentIssuerDid}`) || "[]");
        } catch {
          authoredCache = [];
        }
      }

      // Fetch schema details for full attribute list and seqNo
      const normalized = await Promise.all(
        rawList.map(async (s, idx) => {
          const schemaId = typeof s === "string" ? s : s.schema_id || s.schemaId || s.id || `schema-${idx + 1}`;
          const parts = schemaId.includes(":") ? schemaId.split(":") : [];
          const parsedIssuerDid = parts.length >= 4 ? parts[0] : null;
          const authorDid = (s?.issuerDid || s?.issuer_did || s?.author_did || parsedIssuerDid || "").replace(/^did:sov:/, "").trim();
          const isAuthoredByMe = Boolean(
            currentIssuerDid && (
              authorDid === currentIssuerDid ||
              (schemaId && schemaId.startsWith(`${currentIssuerDid}:`)) ||
              authoredCache.includes(schemaId)
            )
          );
          let name = (typeof s === "object" ? (s.schemaName || s.schema_name || s.name) : null) || (parts[2] || schemaId);
          let version = (typeof s === "object" ? (s.schemaVersion || s.schema_version || s.version) : null) || (parts[3] || "1.0");
          let attributes = Array.isArray(s?.attributes) && s.attributes.length > 0
            ? s.attributes
            : Array.isArray(s?.attrNames) && s.attrNames.length > 0
              ? s.attrNames
              : Array.isArray(s?.attr_names) && s.attr_names.length > 0
                ? s.attr_names
                : [];
          let seqNo = s?.seqNo || s?.schema_metadata?.seqNo || null;

          // If seqNo or attributes are missing, query schema details from the ledger
          if ((!seqNo || attributes.length === 0) && schemaId && schemaId.includes(":")) {
            try {
              const detailRes = await issuerApi.getSchema(schemaId);
              const schemaData = detailRes?.data?.schema || detailRes?.data || detailRes?.schema || {};
              const fetchedAttrs = schemaData.attrNames || schemaData.attributes || schemaData.attr_names || [];
              if (Array.isArray(fetchedAttrs) && fetchedAttrs.length > 0) {
                attributes = fetchedAttrs;
              }
              if (schemaData.name) name = schemaData.name;
              if (schemaData.version) version = schemaData.version;
              seqNo = detailRes?.data?.schema_metadata?.seqNo || schemaData.seqNo || seqNo;
            } catch {
              // fallback gracefully
            }
          }

          return {
            id: schemaId,
            schema_id: schemaId,
            schemaId,
            seqNo,
            issuerDid: authorDid || parsedIssuerDid,
            authorDid: authorDid || parsedIssuerDid,
            isAuthoredByMe,
            name,
            version,
            attributes,
            attrNames: attributes,
            required_holder_attributes: Array.isArray(s?.required_holder_attributes)
              ? s.required_holder_attributes
              : Array.isArray(s?.requiredHolderAttributes)
                ? s.requiredHolderAttributes
                : [],
            status: s?.status || "active",
            raw: s,
          };
        })
      );

      return { success: true, data: normalized };
    } catch (err) {
      return { success: false, error: err };
    }
  },

  createSchema: async (schemaData) => {
    const name = schemaData.name || schemaData.schemaName || schemaData.schema_name;
    const version = schemaData.version || schemaData.schemaVersion || schemaData.schema_version || "1.0";
    const tag = schemaData.tag || "default";
    const attrs = Array.isArray(schemaData.attributes) ? schemaData.attributes : [];
    const supportRev = Boolean(schemaData.supportRevocation || schemaData.support_revocation || false);

    // Combined Schema & Credential Definition creation: POST /api/v1/issuer/credential-definitions
    const payload = {
      schemaName: name,
      schemaVersion: version,
      attributes: attrs,
      requiredHolderAttributes: Array.isArray(schemaData.requiredHolderAttributes)
        ? schemaData.requiredHolderAttributes
        : buildRequiredHolderAttributes(attrs),
      issuanceMode: schemaData.issuanceMode || "MANUAL_APPROVAL",
      tag: tag || "default",
      support_revocation: supportRev,
    };

    const res = await apiClient.post(ENDPOINTS.ISSUER.CREDENTIAL_DEFINITIONS, payload, { timeout: 150000 });
    let result = res.data;
    const credDefId =
      result?.credential_definition_id ||
      result?.data?.credential_definition_id ||
      result?.cred_def_id ||
      result?.data?.cred_def_id ||
      result?.credentialDefinitionId ||
      result?.data?.credentialDefinitionId;
    const schemaId =
      result?.schema_id ||
      result?.data?.schema_id ||
      result?.id ||
      result?.data?.id;

    if (!credDefId && schemaId) {
      try {
        const cdRes = await issuerApi.createCredDef({
          schema_id: schemaId,
          schemaId: schemaId,
          schemaName: name,
          schemaVersion: version,
          attributes: attrs,
          requiredHolderAttributes: payload.requiredHolderAttributes,
          issuanceMode: "MANUAL_APPROVAL",
          tag: tag || "default",
          support_revocation: false,
          supportRevocation: false,
          revocation_registry_size: 1000,
          revocationRegistrySize: 1000,
        });
        if (cdRes?.data || cdRes?.credential_definition_id || cdRes?.id) {
          result = { ...result, ...(cdRes.data || cdRes) };
        }
      } catch (err) {
        console.warn("Auto-publish cred def fallback in createSchema:", err?.message || err);
      }
    }

    const finalSchemaId = result?.schema_id || result?.data?.schema_id || result?.id || result?.data?.id || schemaId;
    const finalCredDefId =
      result?.credential_definition_id ||
      result?.data?.credential_definition_id ||
      result?.cred_def_id ||
      result?.data?.cred_def_id ||
      result?.credentialDefinitionId ||
      result?.data?.credentialDefinitionId ||
      credDefId;

    // Persist authored schema and cred def to local cache for current issuer DID
    try {
      const storedUser = localStorage.getItem("user");
      let activeDid = "";
      if (storedUser) {
        const u = JSON.parse(storedUser);
        activeDid = (u.rawDid || u.did || "").replace(/^did:sov:/, "").trim();
      }
      if (activeDid && finalSchemaId) {
        const key = `ssi_authored_schemas_${activeDid}`;
        const existing = JSON.parse(localStorage.getItem(key) || "[]");
        if (!existing.includes(finalSchemaId)) {
          existing.push(finalSchemaId);
          localStorage.setItem(key, JSON.stringify(existing));
        }
      }
      if (activeDid && finalCredDefId) {
        const key = `ssi_authored_cred_defs_${activeDid}`;
        const existing = JSON.parse(localStorage.getItem(key) || "[]");
        if (!existing.includes(finalCredDefId)) {
          existing.push(finalCredDefId);
          localStorage.setItem(key, JSON.stringify(existing));
        }
      }
      // Persistent 1:1 Schema <-> Cred Def mapping
      if (finalSchemaId && finalCredDefId) {
        const mapKey = "ssi_schema_to_cred_def_map";
        const map = JSON.parse(localStorage.getItem(mapKey) || "{}");
        map[finalSchemaId] = finalCredDefId;
        map[finalCredDefId] = finalSchemaId;
        if (name) map[`name_${name.toLowerCase()}`] = finalCredDefId;
        localStorage.setItem(mapKey, JSON.stringify(map));
      }
    } catch {
      // ignore caching errors
    }

    return {
      success: true,
      ...result,
      credential_definition_id: finalCredDefId,
      credentialDefinitionId: finalCredDefId,
      cred_def_id: finalCredDefId,
      schema_id: finalSchemaId,
      schemaId: finalSchemaId,
      data: {
        ...(result?.data || {}),
        credential_definition_id: finalCredDefId,
        credentialDefinitionId: finalCredDefId,
        cred_def_id: finalCredDefId,
        schema_id: finalSchemaId,
        schemaId: finalSchemaId,
      },
    };
  },

  getCredentialDefinitions: async () => {
    try {
      let rawList;
      const res = await issuerApi.getCreatedCredDefs();
      const candidate =
        res?.data?.credential_definition_ids ||
        res?.data?.credential_definitions ||
        res?.data?.results ||
        res?.data?.data?.credential_definition_ids ||
        res?.data?.data?.credential_definitions ||
        res?.data?.data ||
        res?.data ||
        res?.credential_definition_ids ||
        res?.credential_definitions ||
        res;

      if (Array.isArray(candidate)) {
        rawList = candidate;
      } else if (Array.isArray(candidate?.credential_definition_ids)) {
        rawList = candidate.credential_definition_ids;
      } else if (Array.isArray(candidate?.credential_definitions)) {
        rawList = candidate.credential_definitions;
      } else if (Array.isArray(candidate?.results)) {
        rawList = candidate.results;
      } else {
        throw new Error("Invalid credential definition list");
      }

      // The id list is bare strings; the backend's records for the same ids carry the
      // schema id, which the attribute names below depend on. Use the record when present.
      const records = res?.data?.results || res?.data?.data?.results || res?.results;
      if (Array.isArray(records) && records.length > 0) {
        const byId = new Map(
          records
            .filter((r) => r && typeof r === "object")
            .map((r) => [r.cred_def_id || r.credential_definition_id || r.id, r])
        );
        rawList = rawList.map((d) => (typeof d === "string" && byId.has(d) ? byId.get(d) : d));
      }

      const storedUser = localStorage.getItem("user");
      let storedIssuerDid = "";
      if (storedUser) {
        try {
          const u = JSON.parse(storedUser);
          if (u.rawDid || u.did) {
            storedIssuerDid = String(u.rawDid || u.did).replace(/^did:sov:/, "").trim();
          }
        } catch {
          // ignore
        }
      }
      let authoredCredDefCache = [];
      if (storedIssuerDid) {
        try {
          authoredCredDefCache = JSON.parse(localStorage.getItem(`ssi_authored_cred_defs_${storedIssuerDid}`) || "[]");
        } catch {
          authoredCredDefCache = [];
        }
      }

      // A credential definition's own key list (value.primary.r) holds the attribute names
      // in canonical form: lower case, spaces removed. An offer must use the schema's exact
      // names (e.g. "fullName"), so names come from the schema, fetched once per schema id.
      const schemaAttrCache = new Map();
      const schemaAttributeNames = (sid) => {
        if (!sid || !String(sid).includes(":2:")) return Promise.resolve([]);
        if (!schemaAttrCache.has(sid)) {
          schemaAttrCache.set(
            sid,
            issuerApi
              .getSchema(sid)
              .then((sRes) => {
                const sData = sRes?.data?.schema || sRes?.schema || sRes?.data || {};
                const names = sData?.attrNames || sData?.attr_names || sData?.attributes || [];
                return Array.isArray(names) ? names.map(String).filter(Boolean) : [];
              })
              .catch(() => [])
          );
        }
        return schemaAttrCache.get(sid);
      };

      const normalized = await Promise.all(
        rawList.map(async (d, idx) => {
          const credDefId =
            typeof d === "string"
              ? d
              : d.cred_def_id ||
              d.credential_definition_id ||
              d.credentialDefinitionId ||
              d.id;

          const parts = String(credDefId || "").split(":");
          const authorDid = parts.length >= 4 ? parts[0] : (d?.issuerDid || d?.author_did || "");
          const isAuthoredByMe = Boolean(
            storedIssuerDid && (
              authorDid === storedIssuerDid ||
              (credDefId && credDefId.startsWith(`${storedIssuerDid}:`)) ||
              authoredCredDefCache.includes(credDefId)
            )
          );

          const seqNo =
            typeof d === "object" && d.seqNo
              ? d.seqNo
              : parts.length >= 4 && !isNaN(Number(parts[3]))
                ? parts[3]
                : null;
          const tag =
            (typeof d === "object" ? d.tag : null) ||
            (parts.length >= 5 ? parts[4] : "default");
          let schemaId =
            (typeof d === "object"
              ? d.schema_id || d.schemaId || d.schema
              : null) || (seqNo ? String(seqNo) : "");
          const supportRevocation = Boolean(
            d?.support_revocation ?? d?.supportRevocation ?? false
          );

          let schemaName =
            typeof d === "object"
              ? d.schemaName || d.schema_name || d.name || null
              : null;

          let attrs = [];
          if (typeof d === "object" && d !== null) {
            if (Array.isArray(d.attributes) && d.attributes.length > 0) {
              attrs = d.attributes.map((a) => (typeof a === "object" && a !== null ? a.name || a.label || a.key : String(a))).filter(Boolean);
            } else if (Array.isArray(d.attrNames) && d.attrNames.length > 0) {
              attrs = d.attrNames;
            } else if (Array.isArray(d.attr_names) && d.attr_names.length > 0) {
              attrs = d.attr_names;
            } else if (Array.isArray(d.requiredHolderAttributes) && d.requiredHolderAttributes.length > 0) {
              attrs = d.requiredHolderAttributes.map((a) => (typeof a === "object" && a !== null ? a.name || a.label || a.key : String(a))).filter(Boolean);
            }
          }

          // Attributes missing: take them from the schema (exact names). The cred def's own
          // key list is only a last resort, because its names are lower-cased.
          if (attrs.length === 0) {
            attrs = await schemaAttributeNames(schemaId);
          }
          if (attrs.length === 0 && credDefId && credDefId.includes(":3:CL:")) {
            try {
              const cdRes = await issuerApi.getCredDef(credDefId).catch(() => null);
              const cdData = cdRes?.data?.credential_definition || cdRes?.credential_definition || cdRes?.data || cdRes;
              if (cdData?.schemaId && (!schemaId || !String(schemaId).includes(":2:"))) {
                schemaId = String(cdData.schemaId);
              }
              attrs = await schemaAttributeNames(schemaId);
              if (attrs.length === 0 && cdData?.value?.primary?.r) {
                attrs = Object.keys(cdData.value.primary.r).filter((k) => k !== "master_secret");
              }
            } catch {
              // fallback gracefully
            }
          }

          return {
            id: credDefId,
            cred_def_id: credDefId,
            credentialDefinitionId: credDefId,
            authorDid,
            issuerDid: authorDid,
            isAuthoredByMe,
            schemaId,
            seqNo,
            tag,
            schemaName,
            attributes: attrs,
            attrNames: attrs,
            supportRevocation,
            raw: d,
          };
        })
      );

      return { success: true, data: normalized };
    } catch (err) {
      return { success: false, error: err };
    }
  },

  getCredentials: async () => {
    try {
      const res = await issuerApi.getRecordedCredentials();
      const rawRecords = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.results)
          ? res.results
          : Array.isArray(res?.data?.results)
            ? res.data.results
            : Array.isArray(res)
              ? res
              : [];
      return { success: true, data: rawRecords };
    } catch (err) {
      console.warn("Failed to fetch live credentials:", err);
      return { success: true, data: [] };
    }
  },

  getIssuanceActivity: async () => {
    try {
      let rawRecords = [];
      let partial = false;

      // 1. Try Aries Issue-Credential 2.0 exchange records first (holds real-time state e.g. "abandoned")
      try {
        const resRecords = await issuerApi.getCredentialRecords();
        const dataRecords = resRecords?.data?.results || resRecords?.data?.data || resRecords?.data || resRecords?.results || [];
        if (Array.isArray(dataRecords) && dataRecords.length > 0) {
          rawRecords = dataRecords;
        }
      } catch (e) {
        partial = true;
        console.warn("Failed to fetch /issuer/credentials/records:", e?.message);
      }

      // 2. Also fetch /issuer/credentials and merge any unlisted records
      try {
        const resCreds = await issuerApi.getRecordedCredentials();
        const dataCreds = resCreds?.data?.results || resCreds?.data?.data || resCreds?.data || resCreds?.results || [];
        if (Array.isArray(dataCreds) && dataCreds.length > 0) {
          const existingIds = new Set(rawRecords.map((r) => r?.cred_ex_id || r?.credential_exchange_id || r?.id));
          dataCreds.forEach((item) => {
            const id = item?.cred_ex_id || item?.credential_exchange_id || item?.id;
            if (!id || !existingIds.has(id)) {
              rawRecords.push(item);
            }
          });
        }
      } catch (e) {
        partial = true;
        console.warn("Failed to fetch /issuer/credentials:", e?.message);
      }

      const mapped = rawRecords.map((item, idx) => {
        const r = item?.cred_ex_record || item?.record || item;
        const id = r.cred_ex_id || item?.cred_ex_id || r.credential_exchange_id || item?.credential_exchange_id || r.id || item?.id || `act-${idx + 1}`;

        // 1. Resolve true Credential Definition ID from 2.0 exchange records or top-level
        const credDefId =
          item?.by_format?.cred_offer?.anoncreds?.cred_def_id ||
          r.by_format?.cred_offer?.anoncreds?.cred_def_id ||
          item?.by_format?.cred_offer?.indy?.cred_def_id ||
          r.by_format?.cred_offer?.indy?.cred_def_id ||
          item?.by_format?.cred_issue?.anoncreds?.cred_def_id ||
          r.by_format?.cred_issue?.anoncreds?.cred_def_id ||
          item?.by_format?.cred_issue?.indy?.cred_def_id ||
          r.by_format?.cred_issue?.indy?.cred_def_id ||
          item?.by_format?.cred_proposal?.anoncreds?.cred_def_id ||
          r.by_format?.cred_proposal?.anoncreds?.cred_def_id ||
          item?.by_format?.cred_proposal?.indy?.cred_def_id ||
          r.by_format?.cred_proposal?.indy?.cred_def_id ||
          item?.cred_def_id ||
          r.cred_def_id ||
          item?.credential_definition_id ||
          r.credential_definition_id ||
          item?.credentialDefinitionId ||
          r.credentialDefinitionId ||
          "";

        // 2. Resolve Schema ID & Schema Name
        const schemaId =
          item?.by_format?.cred_offer?.anoncreds?.schema_id ||
          r.by_format?.cred_offer?.anoncreds?.schema_id ||
          item?.by_format?.cred_offer?.indy?.schema_id ||
          r.by_format?.cred_offer?.indy?.schema_id ||
          item?.by_format?.cred_issue?.anoncreds?.schema_id ||
          r.by_format?.cred_issue?.anoncreds?.schema_id ||
          item?.by_format?.cred_issue?.indy?.schema_id ||
          r.by_format?.cred_issue?.indy?.schema_id ||
          item?.schema_id ||
          r.schema_id ||
          item?.schemaId ||
          r.schemaId ||
          "";

        let schemaName =
          item?.schema_name ||
          r.schema_name ||
          item?.schemaName ||
          r.schemaName ||
          item?.by_format?.cred_offer?.anoncreds?.schema_name ||
          r.by_format?.cred_offer?.anoncreds?.schema_name ||
          item?.by_format?.cred_offer?.indy?.schema_name ||
          r.by_format?.cred_offer?.indy?.schema_name ||
          item?.by_format?.cred_issue?.anoncreds?.schema_name ||
          r.by_format?.cred_issue?.anoncreds?.schema_name ||
          item?.by_format?.cred_issue?.indy?.schema_name ||
          r.by_format?.cred_issue?.indy?.schema_name;

        if (!schemaName && schemaId && schemaId.includes(":")) {
          const sParts = schemaId.split(":");
          if (sParts.length >= 3) schemaName = sParts[2];
        }
        if (!schemaName && credDefId && credDefId.includes(":")) {
          const defParts = credDefId.split(":");
          if (defParts.length >= 5 && defParts[4] !== "default") {
            schemaName = defParts[4];
          }
        }
        if (!schemaName && r.comment && !r.comment.toLowerCase().includes("offer")) {
          schemaName = r.comment;
        }
        if (!schemaName) schemaName = "Verifiable Credential";

        // 3. Extract and normalize claims/attributes into a clean dictionary
        const rawAttrs =
          r.cred_preview?.attributes ||
          item?.cred_preview?.attributes ||
          r.cred_offer?.credential_preview?.attributes ||
          item?.cred_offer?.credential_preview?.attributes ||
          r.cred_proposal?.credential_preview?.attributes ||
          item?.cred_proposal?.credential_preview?.attributes ||
          r.credential_preview?.attributes ||
          item?.credential_preview?.attributes ||
          r.by_format?.cred_offer?.anoncreds?.attributes ||
          item?.by_format?.cred_offer?.anoncreds?.attributes ||
          r.by_format?.cred_issue?.anoncreds?.attributes ||
          item?.by_format?.cred_issue?.anoncreds?.attributes ||
          r.attributes ||
          item?.attributes ||
          r.claims ||
          item?.claims ||
          {};

        const attrsObj = {};
        if (Array.isArray(rawAttrs)) {
          rawAttrs.forEach((attr) => {
            if (typeof attr === "object" && attr !== null) {
              const k = attr.name || attr.name_tag || attr.key;
              if (k) attrsObj[k] = attr.value !== undefined ? String(attr.value) : "";
            }
          });
        } else if (rawAttrs && typeof rawAttrs === "object") {
          Object.entries(rawAttrs).forEach(([k, v]) => {
            attrsObj[k] = typeof v === "object" && v?.value !== undefined ? String(v.value) : String(v ?? "");
          });
        }

        // 4. Normalize ACA-Py issue credential states (hyphenated & underscored)
        const cleanState = String(
          r.state ||
          item?.state ||
          r.status ||
          item?.status ||
          r.display_status ||
          item?.display_status ||
          ""
        ).toLowerCase().replace(/_/g, "-");

        const errorMsg =
          r.error_msg ||
          item?.error_msg ||
          r.error ||
          item?.error ||
          r.problem_report ||
          "";

        const isRevoked =
          cleanState === "deleted" ||
          // The backend reports "credential-revoked" and sets revoked_at
          cleanState.endsWith("revoked") ||
          Boolean(r.revoked_at || item?.revoked_at) ||
          r.revoked === true ||
          item?.revoked === true ||
          r.revocationStatus === "revoked" ||
          item?.revocationStatus === "revoked";

        const isRejected =
          cleanState === "abandoned" ||
          cleanState === "rejected" ||
          cleanState === "declined" ||
          cleanState === "cancelled" ||
          cleanState === "canceled" ||
          cleanState === "failed" ||
          cleanState === "error" ||
          cleanState.includes("abandon") ||
          cleanState.includes("reject") ||
          Boolean(errorMsg);

        const isAccepted = [
          "credential-acked",
          "credential-issued",
          "credential-received",
          "done",
          "issued",
          "stored",
          "accepted",
        ].includes(cleanState);

        const status = isRevoked
          ? "revoked"
          : isRejected
            ? "rejected"
            : isAccepted
              ? "accepted"
              : "pending";

        const issueDate = r.created_at || item?.created_at || r.updated_at || item?.updated_at || r.issuedAt || item?.issuedAt || new Date().toISOString();

        return {
          id,
          credentialDefinitionId: credDefId || "N/A",
          cred_def_id: credDefId,
          credDefId,
          schemaId,
          schema_id: schemaId,
          schemaName,
          schema_name: schemaName,
          credentialDefinition: schemaName,
          holderDid: r.holder_did || item?.holder_did || r.their_did || item?.their_did || r.connection_id || item?.connection_id || r.holderDid || "Edge Holder",
          holderName: item?.contact_label || item?.display_name || r.holder_name || item?.holder_name || r.their_label || r.display_label || r.holderName || "Connected Holder",
          attributes: attrsObj,
          attrs: attrsObj,
          claims: attrsObj,
          raw_attributes: attrsObj,
          status,
          state: r.state || item?.state || cleanState,
          displayStatus: isRevoked ? "Revoked" : isRejected ? "Rejected" : isAccepted ? "Accepted" : "Pending",
          errorMsg,
          error_msg: errorMsg,
          revoked: isRevoked,
          revocationStatus: isRevoked ? "revoked" : isRejected ? "rejected" : isAccepted ? "active" : "pending",
          issuedAt: issueDate,
          created_at: issueDate,
          issuanceDate: issueDate,
          raw: item,
        };
      });

      return { success: true, data: mapped, partial };
    } catch (err) {
      return { success: false, error: err };
    }
  },

  getCredentialRecord: async (credExId) => {
    try {
      const res = await issuerApi.getCredentialRecord(credExId);
      return res;
    } catch (err) {
      console.warn(`Failed to fetch credential record ${credExId}:`, err);
      return null;
    }
  },

  createCredentialDefinition: async (credDefData) => {
    const sId = credDefData.schemaId || credDefData.schema_id;
    const sName = credDefData.schemaName || credDefData.schema_name;
    const sVer = credDefData.schemaVersion || credDefData.schema_version || "1.0";
    const tag = credDefData.tag || "default";
    const supportRev = Boolean(credDefData.supportRevocation ?? credDefData.support_revocation ?? false);
    const revSize = credDefData.revocationRegistrySize ?? credDefData.revocation_registry_size ?? 1000;
    const attrs = Array.isArray(credDefData.attributes) ? credDefData.attributes : [];

    const payload = {
      schema_id: sId,
      schemaId: sId,
      schema_name: sName,
      schemaName: sName,
      schema_version: sVer,
      schemaVersion: sVer,
      attributes: attrs,
      requiredHolderAttributes: Array.isArray(credDefData.requiredHolderAttributes)
        ? credDefData.requiredHolderAttributes
        : buildRequiredHolderAttributes(attrs),
      issuanceMode: credDefData.issuanceMode || "MANUAL_APPROVAL",
      tag,
      support_revocation: supportRev,
      supportRevocation: supportRev,
      revocation_registry_size: revSize,
      revocationRegistrySize: revSize,
    };
    const res = await issuerApi.createCredDef(payload);
    try {
      const storedUser = localStorage.getItem("user");
      let activeDid = "";
      if (storedUser) {
        const u = JSON.parse(storedUser);
        activeDid = (u.rawDid || u.did || "").replace(/^did:sov:/, "").trim();
      }
      const cId = res?.credential_definition_id || res?.data?.credential_definition_id || res?.cred_def_id || res?.data?.cred_def_id || res?.id || res?.data?.id;
      if (activeDid && cId) {
        const key = `ssi_authored_cred_defs_${activeDid}`;
        const existing = JSON.parse(localStorage.getItem(key) || "[]");
        if (!existing.includes(cId)) {
          existing.push(cId);
          localStorage.setItem(key, JSON.stringify(existing));
        }
      }
      if (sId && cId) {
        const mapKey = "ssi_schema_to_cred_def_map";
        const map = JSON.parse(localStorage.getItem(mapKey) || "{}");
        map[sId] = cId;
        map[cId] = sId;
        if (sName) map[`name_${sName.toLowerCase()}`] = cId;
        localStorage.setItem(mapKey, JSON.stringify(map));
      }
    } catch {}
    return res;
  },

  /**
   * Create a schema and a credential definition in one step.
   * Hits POST /api/v1/issuer/credential-definitions
   */
  createSchemaAndCredDef: async (payload) => {
    const name = payload.schemaName || payload.schema_name || payload.name;
    const version = payload.schemaVersion || payload.schema_version || payload.version || "1.0";
    const tag = payload.tag || "default";
    const attrs = Array.isArray(payload.attributes) ? payload.attributes : [];
    const supportRev = Boolean(payload.support_revocation ?? payload.supportRevocation ?? false);

    const fullPayload = {
      schemaName: name,
      schemaVersion: version,
      attributes: attrs,
      requiredHolderAttributes: Array.isArray(payload.requiredHolderAttributes)
        ? payload.requiredHolderAttributes
        : buildRequiredHolderAttributes(attrs),
      issuanceMode: payload.issuanceMode || "MANUAL_APPROVAL",
      tag: tag || "default",
      support_revocation: supportRev,
    };
    const res = await apiClient.post(ENDPOINTS.ISSUER.CREDENTIAL_DEFINITIONS, fullPayload, { timeout: 150000 });
    let result = res.data;
    const credDefId =
      result?.credential_definition_id ||
      result?.data?.credential_definition_id ||
      result?.cred_def_id ||
      result?.data?.cred_def_id ||
      result?.credentialDefinitionId ||
      result?.data?.credentialDefinitionId;
    const schemaId =
      result?.schema_id ||
      result?.data?.schema_id ||
      result?.id ||
      result?.data?.id;

    if (!credDefId && schemaId) {
      try {
        const cdRes = await issuerApi.createCredDef({
          schema_id: schemaId,
          schemaId: schemaId,
          schemaName: name,
          schemaVersion: version,
          attributes: attrs,
          requiredHolderAttributes: fullPayload.requiredHolderAttributes,
          issuanceMode: "MANUAL_APPROVAL",
          tag: tag || "default",
          support_revocation: false,
          supportRevocation: false,
          revocation_registry_size: 1000,
          revocationRegistrySize: 1000,
        });
        if (cdRes?.data || cdRes?.credential_definition_id || cdRes?.id) {
          result = { ...result, ...(cdRes.data || cdRes) };
        }
      } catch (err) {
        console.warn("Auto-publish cred def fallback in createSchemaAndCredDef:", err?.message || err);
      }
    }

    const finalSchemaId = result?.schema_id || result?.data?.schema_id || result?.id || result?.data?.id || schemaId;
    const finalCredDefId =
      result?.credential_definition_id ||
      result?.data?.credential_definition_id ||
      result?.cred_def_id ||
      result?.data?.cred_def_id ||
      result?.credentialDefinitionId ||
      result?.data?.credentialDefinitionId ||
      credDefId;

    try {
      const storedUser = localStorage.getItem("user");
      let activeDid = "";
      if (storedUser) {
        const u = JSON.parse(storedUser);
        activeDid = (u.rawDid || u.did || "").replace(/^did:sov:/, "").trim();
      }
      if (activeDid && finalSchemaId) {
        const key = `ssi_authored_schemas_${activeDid}`;
        const existing = JSON.parse(localStorage.getItem(key) || "[]");
        if (!existing.includes(finalSchemaId)) {
          existing.push(finalSchemaId);
          localStorage.setItem(key, JSON.stringify(existing));
        }
      }
      if (activeDid && finalCredDefId) {
        const key = `ssi_authored_cred_defs_${activeDid}`;
        const existing = JSON.parse(localStorage.getItem(key) || "[]");
        if (!existing.includes(finalCredDefId)) {
          existing.push(finalCredDefId);
          localStorage.setItem(key, JSON.stringify(existing));
        }
      }
      // Persistent 1:1 Schema <-> Cred Def mapping
      if (finalSchemaId && finalCredDefId) {
        const mapKey = "ssi_schema_to_cred_def_map";
        const map = JSON.parse(localStorage.getItem(mapKey) || "{}");
        map[finalSchemaId] = finalCredDefId;
        map[finalCredDefId] = finalSchemaId;
        if (name) map[`name_${name.toLowerCase()}`] = finalCredDefId;
        localStorage.setItem(mapKey, JSON.stringify(map));
      }
    } catch {}

    return {
      success: true,
      ...result,
      credential_definition_id: finalCredDefId,
      credentialDefinitionId: finalCredDefId,
      cred_def_id: finalCredDefId,
      schema_id: finalSchemaId,
      schemaId: finalSchemaId,
      data: {
        ...(result?.data || {}),
        credential_definition_id: finalCredDefId,
        credentialDefinitionId: finalCredDefId,
        cred_def_id: finalCredDefId,
        schema_id: finalSchemaId,
        schemaId: finalSchemaId,
      },
    };
  },

  issueCredential: async (credentialDefId, holderDidOrConnId, attributes, schemaDetails = {}) => {
    // 1. Build flat key-value attributes object strictly matching Swagger POST /api/v1/issuer/issue-credential
    // ex: { "student_name": "rahul Batham" }
    const attributesObject = {};
    if (Array.isArray(attributes)) {
      attributes.forEach((attr) => {
        if (typeof attr === "object" && attr !== null) {
          const name = attr.name || attr.name_tag || attr.key || "";
          if (name) {
            attributesObject[name] = String(attr.value ?? "");
          }
        }
      });
    } else if (attributes && typeof attributes === "object") {
      Object.entries(attributes).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          attributesObject[key] = String(val);
        }
      });
    }

    // 2. Clean connection ID and credDefId
    const cleanConnId = String(holderDidOrConnId || "").trim();
    let cleanCredDefId = String(credentialDefId || "").trim();

    // Never guess an id: a made-up credential definition id would offer the wrong
    // credential (or one from another issuer). Without a real id, stop here.
    if (!cleanCredDefId || !cleanCredDefId.includes(":3:CL:")) {
      return {
        success: false,
        message: "Choose a document template before issuing.",
        code: "CRED_DEF_REQUIRED",
      };
    }
    if (!cleanConnId) {
      return {
        success: false,
        message: "Choose who to issue the document to.",
        code: "CONNECTION_REQUIRED",
      };
    }

    // 3. Exact payload matching Swagger API spec
    const payload = {
      connectionId: cleanConnId,
      credDefId: cleanCredDefId,
      attributes: attributesObject,
      comment: schemaDetails?.comment || "Direct student identity credential issuance",
      auto_issue: true,
    };

    try {
      const res = await issuerApi.issueCredential(payload);
      return res;
    } catch (err) {
      console.error("issueCredential error:", err);
      const errMsg =
        err?.response?.data?.message ||
        err?.response?.data?.details ||
        err?.message ||
        "Failed to issue credential";
      return {
        success: false,
        message: errMsg,
        code: err?.code,
        status: err?.status,
      };
    }
  },

  revokeCredential: async (recordOrId, reason) => {
    let credRevId;
    let revRegId = "";
    let credExId;
    let connectionId = "";

    if (typeof recordOrId === "object" && recordOrId !== null) {
      const raw = recordOrId.raw || recordOrId;
      credExId = recordOrId.id || raw.cred_ex_id || raw.id || "";
      connectionId = recordOrId.connectionId || raw.connection_id || recordOrId.holderDid || "";
      credRevId =
        recordOrId.credRevId ||
        recordOrId.cred_rev_id ||
        raw.cred_rev_id ||
        raw.revocationId ||
        raw.revocation_id ||
        raw.rev_id ||
        raw.by_format?.cred_issue?.indy?.cred_rev_id ||
        "1";
      revRegId =
        recordOrId.revRegId ||
        recordOrId.rev_reg_id ||
        raw.rev_reg_id ||
        raw.revoc_reg_id ||
        raw.revocationRegistryId ||
        raw.revocation_registry_id ||
        raw.by_format?.cred_issue?.indy?.rev_reg_id ||
        "";

      // If revRegId is still missing, try looking up active revocation registry for this credDef
      if (!revRegId) {
        const credDefId = recordOrId.credentialDefinitionId || raw.cred_def_id || raw.credential_definition_id;
        if (credDefId && issuerApi.getActiveRevocationRegistry) {
          try {
            const regRes = await issuerApi.getActiveRevocationRegistry(credDefId);
            const foundRegId =
              regRes?.data?.revoc_reg_id ||
              regRes?.data?.revRegId ||
              regRes?.data?.rev_reg_id ||
              regRes?.revoc_reg_id;
            if (foundRegId) revRegId = foundRegId;
          } catch {
            // ignore
          }
        }
      }
    } else {
      credExId = String(recordOrId);
      credRevId = "1";
    }

    const payload = {
      credRevId: String(credRevId),
      cred_rev_id: String(credRevId),
      revRegId: revRegId,
      rev_reg_id: revRegId,
      credExId,
      cred_ex_id: credExId,
      connectionId,
      connection_id: connectionId,
      publish: true,
      notify: true,
      reason: reason || "Administrative revocation",
    };

    const res = await issuerApi.revokeCredential(payload);
    return res;
  },

  createInvitation: async (alias) => {
    return await connectionsApi.createInvitation(alias);
  },

  receiveInvitation: async (payload) => {
    return await connectionsApi.receiveInvitation(payload);
  },

  getConnections: async () => {
    try {
      const res = await connectionsApi.listConnections();
      return { success: true, data: extractList(res) };
    } catch (err) {
      return { success: false, error: err };
    }
  },

  getQrRecords: async () => {
    const res = await issuerApi.getQrRecords();
    return res;
  },

  createOnboardingQr: async (payload) => {
    const res = await issuerApi.createOnboardingQr(payload);
    return res;
  },

  deleteActivityRecord: async (credExId) => {
    const res = await issuerApi.deleteCredentialRecord(credExId);
    return res;
  },
};

/**
 * Holder Service
 */
/**
 * Deduplicate credentials having identical attributes and schema/type.
 * Keeps the most recent or active credential record.
 */
export const deduplicateCredentials = (list) => {
  if (!Array.isArray(list) || list.length <= 1) return list || [];

  const map = new Map();

  for (const cred of list) {
    if (!cred) continue;

    // 1. Build deterministic attributes fingerprint
    const rawAttrs = cred.attrs || {};
    let attrEntries = [];
    if (Array.isArray(rawAttrs)) {
      attrEntries = rawAttrs.map((item) => {
        if (typeof item === "object" && item !== null) {
          return [
            String(item.name || item.name_tag || item.key || "").toLowerCase().trim(),
            String(item.value ?? "").toLowerCase().trim(),
          ];
        }
        return ["", String(item ?? "").toLowerCase().trim()];
      });
    } else if (rawAttrs && typeof rawAttrs === "object") {
      attrEntries = Object.entries(rawAttrs).map(([k, v]) => [
        String(k).toLowerCase().trim(),
        typeof v === "object" && v?.value !== undefined
          ? String(v.value).toLowerCase().trim()
          : String(v ?? "").toLowerCase().trim(),
      ]);
    }

    const sortedAttrs = attrEntries
      .filter(([k]) => Boolean(k))
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => `${k}=${v}`)
      .join("|");

    // 2. Identify Schema / Type
    const schemaKey = (
      cred.schema_id ||
      cred.schema_name ||
      ""
    ).toLowerCase().trim();

    // 3. Identify Issuer DID
    const issuerKey = (
      cred.issuer_did ||
      cred.issuer_alias ||
      ""
    ).toLowerCase().trim();

    // 4. Identify Cred Def ID if attributes are empty
    const credDefKey = (
      cred.cred_def_id ||
      ""
    ).toLowerCase().trim();

    // Composite key:
    // If attributes exist: schema + issuer + attributes
    // If no attributes: schema + credDef + issuer
    const dedupKey = sortedAttrs
      ? `${schemaKey}::__${issuerKey}::__${sortedAttrs}`
      : `${schemaKey}::__${credDefKey}::__${issuerKey}`;

    if (!map.has(dedupKey)) {
      map.set(dedupKey, cred);
    } else {
      // If duplicate exists, keep the latest one (by date or higher id)
      const existing = map.get(dedupKey);
      const existingTime = new Date(existing.issuance_date || existing.created_at || 0).getTime();
      const currentTime = new Date(cred.issuance_date || cred.created_at || 0).getTime();
      if (currentTime > existingTime) {
        map.set(dedupKey, cred);
      }
    }
  }

  return Array.from(map.values());
};

const storedCredExIds = new Set();

/** Holder side of a proof exchange, in words a holder understands. */
const holderProofStatus = (p) => {
  const s = String(p?.state || "request_received").toLowerCase().replace(/-/g, "_");
  if (s === "request_received") return "action_needed";
  if (s === "presentation_sent") return "sent";
  if (s === "done") return p?.verified === false || p?.verified === "false" ? "not_accepted" : "completed";
  if (["abandoned", "declined", "rejected", "deleted"].includes(s)) return "declined";
  return "pending";
};

/** Holder side of a credential exchange; takes the hyphenated state. */
const holderOfferStatus = (s) => {
  if (s === "offer-received") return "action_needed";
  if (s === "credential-received") return "store";
  if (s === "request-sent" || s === "proposal-sent") return "waiting";
  if (s === "done" || s === "credential-acked") return "completed";
  if (["abandoned", "declined", "rejected", "deleted", "credential-revoked"].includes(s)) return "declined";
  return "waiting";
};

const HOLDER_OFFER_LABELS = {
  action_needed: "Offer received",
  store: "Ready to save",
  waiting: "Waiting for the organization",
  completed: "Completed",
  declined: "Declined or cancelled",
};

export const holderService = {
  getDID: async () => {
    try {
      const meRes = await apiClient.get(ENDPOINTS.PROFILE.ME);
      const meData = meRes.data?.data || meRes.data;
      if (meData?.did) {
        return { success: true, data: { did: meData.did }, did: meData.did };
      }
      const didsRes = await apiClient.get(ENDPOINTS.PROFILE.DIDS);
      const didList = didsRes.data?.data?.results || didsRes.data?.data || didsRes.data || [];
      if (Array.isArray(didList) && didList.length > 0) {
        const d = didList[0]?.did || didList[0];
        return { success: true, data: { did: d }, did: d };
      }
    } catch {
      // fallback to session storage
      try {
        const stored = localStorage.getItem("user");
        if (stored) {
          const u = JSON.parse(stored);
          if (u.did) return { success: true, data: { did: u.did }, did: u.did };
        }
      } catch {
        // ignore
      }
    }
    return { success: true, data: { did: null }, did: null };
  },

  getCredentials: async () => {
    try {
      const res = await holderApi.getStoredCredentials();
      const rawList =
        res?.data?.results ||
        res?.data?.credentials ||
        res?.data ||
        res?.results ||
        (Array.isArray(res) ? res : []);
      const normalized = (Array.isArray(rawList) ? rawList : []).map((item, idx) =>
        normalizeStoredCredential(item, idx)
      );
      return { success: true, data: deduplicateCredentials(normalized) };
    } catch (err) {
      console.warn("getCredentials error:", err);
      // A failed load is not an empty wallet: say so, so the page does not show "no documents"
      return {
        success: false,
        data: [],
        message: err?.response?.data?.message || "Your documents could not be loaded. Try again in a moment.",
      };
    }
  },

  getMyCredentials: async () => {
    return await holderService.getCredentials();
  },

  getOffers: async () => {
    try {
      const res = await holderApi.getOffers();
      if (res?.success === false) throw new Error("Could not load document offers");
      let rawOffers = [];
      if (res?.cred_ex_record) {
        rawOffers = [res.cred_ex_record];
      } else if (res?.data?.cred_ex_record) {
        rawOffers = [res.data.cred_ex_record];
      } else if (Array.isArray(res?.data?.results)) {
        rawOffers = res.data.results;
      } else if (Array.isArray(res?.data)) {
        rawOffers = res.data;
      } else if (Array.isArray(res?.results)) {
        rawOffers = res.results;
      } else if (Array.isArray(res)) {
        rawOffers = res;
      } else if (res?.data && typeof res.data === "object") {
        rawOffers = [res.data];
      }

      const normalized = rawOffers.map((item, idx) => {
        const o = item?.cred_ex_record || item?.record || item;
        if (!o?.cred_ex_id && !o?.credential_exchange_id) throw new Error("Missing credential exchange ID");
        const cleanState = String(o.state || "").toLowerCase().replace(/_/g, "-");
        const offerStatus = holderOfferStatus(cleanState);
        const displayStatus = HOLDER_OFFER_LABELS[offerStatus];
        return normalizeCredentialOffer(o, idx, offerStatus, displayStatus);
      });
      return { success: true, data: normalized };
    } catch (err) {
      return { success: false, message: err?.message || "Unable to load offers" };
    }
  },

  acceptOffer: async (credExId) => {
    const res = await holderApi.acceptOffer(credExId);
    // Background auto-store retry after 1.5s to capture the incoming credential once
    if (!storedCredExIds.has(credExId)) {
      setTimeout(async () => {
        try {
          if (!storedCredExIds.has(credExId)) {
            await holderApi.storeCredential(credExId);
            storedCredExIds.add(credExId);
          }
        } catch {
          // ignore if not yet arrived or already handled
        }
      }, 1500);
    }
    return res;
  },

  declineOffer: async (credExId) => {
    const res = await holderApi.declineOffer(credExId);
    return res;
  },

  storeCredential: async (credExId) => {
    storedCredExIds.add(credExId);
    const res = await holderApi.storeCredential(credExId);
    return res;
  },

  deleteCredential: async (credentialId) => {
    const res = await holderApi.deleteCredential(credentialId);
    return res;
  },

  getProofRequests: async () => {
    try {
      const res = await holderApi.getProofRequests();
      const rawRequests = res?.data?.results || res?.data || res?.results || [];
      if (res?.success === false || !Array.isArray(rawRequests)) throw new Error("Invalid proof response");
      const normalized = rawRequests.map((item) => {
        const p = item?.pres_ex_record || item?.record || item;
        const id = p.pres_ex_id || p.presentation_exchange_id || p.id;
        if (!id) throw new Error("Missing proof exchange ID");

        // Locate presentation request in all possible Aries 1.0, 2.0, and custom structures
        const presReq =
          p.by_format?.pres_request?.anoncreds ||
          p.by_format?.pres_request?.indy ||
          p.by_format?.pres_request ||
          p.presentation_request?.indy ||
          p.presentation_request?.anoncreds ||
          p.presentation_request ||
          p.presentation_request_dict?.indy ||
          p.presentation_request_dict ||
          p.pres_request?.anoncreds ||
          p.pres_request?.indy ||
          p.pres_request ||
          p.proof_request?.indy ||
          p.proof_request ||
          p.proofRequest ||
          p.request ||
          {};

        const terms = holderProofTerms(
          presReq.requested_attributes ?? presReq.requestedAttributes ?? p.requested_attributes ?? p.requestedAttributes,
          presReq.requested_predicates ?? presReq.requestedPredicates ?? p.requested_predicates ?? p.requestedPredicates
        );
        const uniqueAttrs = terms.requestedAttributes;

        // Extract verifier details
        const verifierName =
          p.verifierName ||
          p.verifier_name ||
          p.contact_label ||
          p.their_label ||
          p.alias ||
          p.sender_name ||
          p.connection?.their_label ||
          "Unknown organization";

        const verifierDid =
          p.their_did ||
          p.verifier_did ||
          p.verifierDid ||
          p.sender_did ||
          (p.connection_id ? `Connection: ${p.connection_id.slice(0, 16)}...` : "");

        const reqName =
          presReq.name ||
          p.name ||
          p.display_title ||
          (uniqueAttrs.length > 0 ? `${uniqueAttrs.slice(0, 2).join(", ")} Verification` : "Verification Request");

        return {
          id,
          presExId: id,
          connection_id: p.connection_id,
          name: reqName,
          verifierName,
          verifierDid,
          purpose: p.comment || presReq.name || "Proof verification requested",
          state: p.state || "request_received",
          // Agent states come hyphenated (request-received) or underscored
          status: holderProofStatus(p),
          status_reason: p.error_msg || null,
          ...terms,
          createdAt: p.created_at || new Date().toISOString(),
          raw: p,
        };
      });
      return { success: true, data: normalized };
    } catch (err) {
      return { success: false, message: err?.message || "Unable to load verification requests" };
    }
  },

  respondToProofRequest: (requestId, selection) => holderApi.presentProof(requestId, selection),

  sendProof: async (presExId, payload) => {
    const res = await holderApi.presentProof(presExId, payload);
    return res;
  },

  // Errors reach the caller: a failed decline must not look declined.
  declineProofRequest: async (presExId, reason) => holderApi.declineProofRequest(presExId, reason),

  createInvitation: async (alias) => {
    return await connectionsApi.createInvitation(alias);
  },

  receiveInvitation: async (payload) => {
    return await connectionsApi.receiveInvitation(payload);
  },

  getConnections: async () => {
    try {
      const res = await connectionsApi.listConnections();
      return { success: true, data: extractList(res) };
    } catch (err) {
      console.warn("getConnections error:", err?.message || err);
      return { success: true, data: [] };
    }
  },
};

/**
 * Safely parse any JSON string (or nested JSON string, or base64 JSON string)
 */
export const safeParseJson = (val) => {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    try {
      const parsed = JSON.parse(trimmed);
      return safeParseJson(parsed);
    } catch {
      return val;
    }
  }
  if (trimmed.length > 20 && /^[A-Za-z0-9+/=_-]+$/.test(trimmed)) {
    try {
      const decoded = atob(trimmed).trim();
      if ((decoded.startsWith("{") && decoded.endsWith("}")) || (decoded.startsWith("[") && decoded.endsWith("]"))) {
        return safeParseJson(JSON.parse(decoded));
      }
    } catch {
      // not base64 json
    }
  }
  return val;
};

/**
 * Format raw claim keys to user-friendly titles
 */
export const formatClaimLabel = (key) => {
  if (!key) return "Attribute";
  const lower = String(key).toLowerCase().trim();
  if (lower === "dob" || lower === "date_of_birth" || lower === "birth_date") return "Date of Birth (DOB)";
  if (lower === "email" || lower === "email_address" || lower === "mail") return "Email Address";
  if (lower === "name" || lower === "full_name") return "Full Name";
  if (lower === "student_name") return "Student Name";
  if (lower === "employee_name") return "Employee Name";
  if (lower === "candidate_name") return "Candidate Name";
  if (lower === "holder_name") return "Holder Name";
  if (lower === "phone" || lower === "mobile" || lower === "phone_number") return "Phone Number";

  return String(key)
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

/**
 * Deduplicate and format requested claims into clean, human-readable labels:
 * e.g. ["full_name", "Full Name", "grade", "Grade"] -> ["Full Name", "Grade"]
 */
export const getCleanClaimTags = (rawItems) => {
  if (!rawItems) return [];
  const items = Array.isArray(rawItems) ? rawItems : Object.values(rawItems);
  const map = new Map();

  items.forEach((item) => {
    let raw = "";
    if (typeof item === "string") {
      raw = item;
    } else if (item && typeof item === "object") {
      raw = item.label || item.name || (Array.isArray(item.names) ? item.names[0] : "") || "";
    }
    raw = String(raw || "").trim();
    if (!raw) return;

    const normKey = raw
      .toLowerCase()
      .replace(/^attr_\d+_/i, "")
      .replace(/_referent$/i, "")
      .replace(/[\s()_-]+/g, "");

    if (!normKey) return;

    const formatted = formatClaimLabel(
      raw
        .replace(/^attr_\d+_/i, "")
        .replace(/_referent$/i, "")
    );

    if (!map.has(normKey)) {
      map.set(normKey, formatted);
    } else {
      const existing = map.get(normKey);
      const isExistingVariable = existing.includes("_") || existing === existing.toLowerCase();
      const isNewHuman = !formatted.includes("_") && formatted !== formatted.toLowerCase();
      if (isExistingVariable && isNewHuman) {
        map.set(normKey, formatted);
      }
    }
  });

  return Array.from(map.values());
};

/**
 * Deep recursive extraction of all disclosed claims from any Aries / Indy / ACA-Py structure
 */
export const extractAllDisclosedClaims = (record) => {
  if (!record) return [];

  const parsedRecord = safeParseJson(record);
  const map = new Map();
  const referentMap = new Map();

  // 1. Collect referent mappings (requested_attributes) recursively
  const findRequestedAttrs = (obj, depth = 0) => {
    if (!obj || depth > 8) return;
    const parsed = safeParseJson(obj);
    if (typeof parsed !== "object" || parsed === null) return;

    if (parsed.requested_attributes && typeof parsed.requested_attributes === "object") {
      const reqObj = safeParseJson(parsed.requested_attributes);
      if (typeof reqObj === "object" && reqObj !== null) {
        Object.entries(reqObj).forEach(([k, spec]) => {
          const s = safeParseJson(spec);
          const name = s?.name || s?.label || (Array.isArray(s?.names) ? s.names[0] : null);
          if (name) {
            referentMap.set(k, name);
            referentMap.set(k.toLowerCase(), name);
          }
        });
      }
    }

    if (Array.isArray(parsed.requestedAttributes)) {
      parsed.requestedAttributes.forEach((item, idx) => {
        const s = safeParseJson(item);
        const name = typeof s === "string" ? s : s?.name || s?.label;
        if (name) {
          referentMap.set(`attr_${idx + 1}_referent`, name);
          referentMap.set(`attr_${idx}_referent`, name);
          referentMap.set(`attr_${idx + 1}`, name);
        }
      });
    }

    for (const v of Object.values(parsed)) {
      if (v && (typeof v === "object" || typeof v === "string")) {
        findRequestedAttrs(v, depth + 1);
      }
    }
  };

  findRequestedAttrs(parsedRecord);

  // Helper to add attribute to map
  const addAttr = (rawKey, rawVal) => {
    if (rawVal === undefined || rawVal === null || rawVal === "" || rawVal === "undefined" || rawVal === "null") return;
    const strVal = String(rawVal).trim();
    if (!strVal) return;

    let cleanLabel = referentMap.get(rawKey) || referentMap.get(String(rawKey).toLowerCase());
    if (!cleanLabel) {
      const cleaned = String(rawKey)
        .replace(/^attr_\d+_/i, "")
        .replace(/^attr_/i, "")
        .replace(/_referent$/i, "")
        .replace(/^claim_\d+_/i, "")
        .replace(/^claim_/i, "")
        .trim();
      if (cleaned && cleaned !== "referent" && cleaned !== "attr" && cleaned !== "claim") {
        cleanLabel = cleaned;
      }
    }

    if (!cleanLabel) {
      if (strVal.includes("@")) {
        cleanLabel = "email";
      } else if (/^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(strVal)) {
        cleanLabel = "dob";
      } else if (/^[a-zA-Z\s.'-]+$/.test(strVal) && strVal.length >= 2 && strVal.length <= 60) {
        cleanLabel = "name";
      } else {
        const idxMatch = String(rawKey).match(/^attr_(\d+)_/i);
        if (idxMatch) {
          cleanLabel = `Attribute ${idxMatch[1]}`;
        } else {
          cleanLabel = String(rawKey);
        }
      }
    }

    const displayLabel = formatClaimLabel(cleanLabel);
    const key = displayLabel.toLowerCase();

    if (!map.has(key)) {
      map.set(key, { label: displayLabel, value: strVal });
    }
  };

  // 2. Recursively search for revealed claims, requested_proof, revealed_attrs
  const searchRevealed = (obj, depth = 0) => {
    if (!obj || depth > 8) return;
    const parsed = safeParseJson(obj);
    if (typeof parsed !== "object" || parsed === null) return;

    // A. Direct revealed_attributes / revealedClaims
    const directAttrs = parsed.revealed_attributes || parsed.revealedClaims;
    if (directAttrs && typeof directAttrs === "object" && !Array.isArray(directAttrs)) {
      const d = safeParseJson(directAttrs);
      if (typeof d === "object" && d !== null) {
        Object.entries(d).forEach(([k, v]) => {
          const valObj = safeParseJson(v);
          const rawVal = typeof valObj === "object" && valObj !== null ? (valObj.raw ?? valObj.value) : valObj;
          addAttr(k, rawVal);
        });
      }
    }

    // B. Check for revealed_attrs in requested_proof
    const reqProof = parsed.requested_proof || (parsed.revealed_attrs ? parsed : null);
    if (reqProof && typeof reqProof === "object") {
      const rp = safeParseJson(reqProof);
      const revAttrs = safeParseJson(rp?.revealed_attrs);
      if (revAttrs && typeof revAttrs === "object") {
        Object.entries(revAttrs).forEach(([refKey, valObj]) => {
          const v = safeParseJson(valObj);
          const rawVal = v?.raw !== undefined ? v.raw : v?.value !== undefined ? v.value : (typeof v === "string" ? v : null);
          addAttr(refKey, rawVal);
        });
      }

      // Check revealed_attr_groups
      const revGroups = safeParseJson(rp?.revealed_attr_groups);
      if (revGroups && typeof revGroups === "object") {
        Object.values(revGroups).forEach((grp) => {
          const g = safeParseJson(grp);
          const values = safeParseJson(g?.values);
          if (values && typeof values === "object") {
            Object.entries(values).forEach(([k, valObj]) => {
              const v = safeParseJson(valObj);
              const rawVal = v?.raw !== undefined ? v.raw : v?.value;
              addAttr(k, rawVal);
            });
          }
        });
      }

      // Check self_attested_attrs
      const selfAttested = safeParseJson(rp?.self_attested_attrs);
      if (selfAttested && typeof selfAttested === "object") {
        Object.entries(selfAttested).forEach(([k, val]) => {
          addAttr(k, val);
        });
      }
    }

    // Traverse all child keys
    for (const [k, v] of Object.entries(parsed)) {
      if (k === "key_correctness_proof" || k === "witness" || k === "a_prime") continue;
      if (v && (typeof v === "object" || typeof v === "string")) {
        searchRevealed(v, depth + 1);
      }
    }
  };

  searchRevealed(parsedRecord);

  // Fallback: If map is still empty, check if record has top-level claims
  if (map.size === 0 && parsedRecord.claims && typeof parsedRecord.claims === "object") {
    Object.entries(parsedRecord.claims).forEach(([k, v]) => addAttr(k, v));
  }

  return Array.from(map.values());
};

export const verifierService = {
  getStats: async () => {
    try {
      const res = await verifierApi.getDashboardStats();
      return { success: true, data: res?.data || res };
    } catch (err) {
      console.warn("getStats error:", err);
      return { success: false, data: null };
    }
  },

  getDID: async () => {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      if (u.did) return { did: u.did };
      const res = await verifierApi.getDashboardStats().catch(() => null);
      return { did: res?.verifier_did || res?.data?.verifier_did || null };
    } catch {
      return { did: null };
    }
  },

  getCredentialCatalog: async () => {
    try {
      const res = await verifierApi.getCredentialCatalog();
      const list = extractList(res);
      return { success: true, data: list };
    } catch (err) {
      console.warn("getCredentialCatalog error:", err);
      return { success: true, data: [] };
    }
  },

  getCatalog: (query) => verifierApi.getCredentialCatalog(query),

  createProofRequest: async (payload, options = {}) => {
    return verifierService.requestProof(payload, options);
  },

  requestProof: async (payload, options = {}) => {
    const connId = payload.connection_id || payload.connectionId;
    const name = payload.name || "Credential Verification";
    const version = payload.version || "1.0";
    const comment = payload.comment || "Please share required credential attributes for verification";
    const schemaId = payload.schema_id || payload.schemaId || undefined;
    const credDefId = payload.cred_def_id || payload.credDefId || undefined;

    const restrictions = proofRestrictions(schemaId, credDefId, payload.restrictions);

    // Build Indy requested_attributes format
    const indyRequestedAttributes = {};
    const attrList = (payload.requested_attributes || payload.requestedAttributes || payload.attributes || []).map((attr, idx) => {
      const attrName = typeof attr === "string" ? attr : attr.name || attr.label || `attribute_${idx + 1}`;
      const referent = `attr_${idx + 1}_${attrName.replace(/[^a-zA-Z0-9_]/g, "_")}`;
      indyRequestedAttributes[referent] = {
        name: attrName,
        restrictions: restrictions.length > 0 ? restrictions : undefined,
      };
      return attrName;
    });

    // Build Indy requested_predicates format
    const indyRequestedPredicates = {};
    const predicateList = (payload.requested_predicates || payload.requestedPredicates || payload.predicates || []).map((pr, idx) => {
      const attr = pr.name || pr.attribute || "";
      const op = pr.p_type || pr.operator || ">=";
      const val = Number(pr.p_value ?? pr.value ?? 0);
      const referent = `pred_${idx + 1}_${String(attr).replace(/[^a-zA-Z0-9_]/g, "_")}`;
      if (attr) {
        indyRequestedPredicates[referent] = {
          name: attr,
          p_type: op,
          p_value: val,
          restrictions: restrictions.length > 0 ? restrictions : undefined,
        };
      }
      return { attribute: attr, operator: op, value: val };
    });

    const nonce = String(Math.floor(Math.random() * 9000000000000000) + 1000000000000000);

    const indyProofRequest = {
      name,
      version,
      nonce,
      requested_attributes: indyRequestedAttributes,
      requested_predicates: indyRequestedPredicates,
    };

    const reqPayload = {
      connectionId: connId,
      connection_id: connId,
      name,
      version,
      comment,
      ...(schemaId ? { schemaId, schema_id: schemaId } : {}),
      ...(credDefId ? { credDefId, cred_def_id: credDefId } : {}),
      allow_unrestricted: payload.allow_unrestricted === true || payload.allowUnrestricted === true,
      auto_verify: (payload.auto_verify ?? payload.autoVerify) === true,
      auto_remove: false,
      revealedAttributes: attrList,
      predicates: predicateList,
      requestedAttributes: indyRequestedAttributes,
      requested_attributes: indyRequestedAttributes,
      requestedPredicates: indyRequestedPredicates,
      requested_predicates: indyRequestedPredicates,
      presentation_request: {
        indy: indyProofRequest,
      },
      proof_request: indyProofRequest,
    };

    const useForce = Boolean(options?.force ?? payload?.force);
    const params = useForce ? { force: true } : {};
    const res = await verifierApi.requestProof(reqPayload, params);
    return res;
  },

  getVerifications: async () => {
    try {
      const res = await verifierApi.getVerifications();
      const rawList = res?.data?.results || res?.data?.verifications || res?.data || res?.results || [];

      // Fetch connections to map connection_id to holder name/label
      let connectionMap = {};
      try {
        const connRes = await connectionsApi.listConnections().catch(() => null);
        const conns = extractList(connRes);
        if (Array.isArray(conns)) {
          conns.forEach((c) => {
            const cid = c.connection_id || c.id;
            if (cid) connectionMap[cid] = c;
          });
        }
      } catch {
        // ignore connection lookup error
      }

      const normalized = (Array.isArray(rawList) ? rawList : []).map((item, idx) => {
        const v = item?.pres_ex_record || item?.record || item;
        const id = v.id || v.presExId || v.pres_ex_id || `verif-${idx + 1}`;
        const connId = v.connectionId || v.connection_id;
        const conn = connectionMap[connId] || {};

        const presReq =
          v.presentation_request_dict ||
          item?.presentation_request_dict ||
          v.by_format?.pres_request?.indy ||
          v.by_format?.pres_request?.anoncreds ||
          item?.by_format?.pres_request?.indy ||
          v.presentation_request?.indy ||
          v.presentation_request ||
          item?.presentation_request ||
          v.proof_request ||
          item?.proof_request ||
          {};

        // Extract revealed claims / attributes recursively across all depths and formats
        const revealedClaims = {};
        const extractedClaimsList = extractAllDisclosedClaims(item);
        extractedClaimsList.forEach((c) => {
          revealedClaims[c.label] = c.value;
        });

        const connLabel = conn?.their_label || conn?.alias || v.contact_label || v.their_label || "";
        const nameInClaims =
          revealedClaims["Full Name"] ||
          revealedClaims["Student Name"] ||
          revealedClaims["Employee Name"] ||
          revealedClaims["Candidate Name"] ||
          revealedClaims["Holder Name"] ||
          revealedClaims.name ||
          revealedClaims.student_name ||
          revealedClaims.full_name ||
          revealedClaims.holder_name ||
          revealedClaims.candidate_name ||
          revealedClaims.user_name ||
          "";

        const holderName = nameInClaims || connLabel || v.holderName || v.holder_name || "Connected Holder";

        const computedState = verificationState(v);
        const isRejected = computedState === "rejected";
        const isVerified = computedState === "verified";
        const isFailedCheck = computedState === "not_verified";
        const rejectionReason =
          v.error_msg ||
          v.rejection_reason ||
          (isFailedCheck
            ? "The proof was not verified."
            : isRejected
              ? "Declined or cancelled"
              : null);

        const reqProof =
          safeParseJson(v.requested_proof) ||
          safeParseJson(item?.requested_proof) ||
          safeParseJson(v.presentation?.requested_proof) ||
          safeParseJson(item?.presentation?.requested_proof) ||
          safeParseJson(v.by_format?.pres?.indy?.requested_proof) ||
          safeParseJson(v.by_format?.pres?.anoncreds?.requested_proof) ||
          {};

        const presObj =
          safeParseJson(v.presentation) ||
          safeParseJson(item?.presentation) ||
          safeParseJson(v.by_format?.pres?.indy) ||
          safeParseJson(v.by_format?.pres?.anoncreds) ||
          (reqProof && Object.keys(reqProof).length > 0 ? { requested_proof: reqProof } : {});

        const ledgerIds = extractLedgerIdentifiers({ ...item, ...v, presentation: presObj });

        return {
          id,
          presentation_exchange_id: v.presExId || v.pres_ex_id || item?.presExId || item?.pres_ex_id || id,
          connection_id: connId,
          holderName,
          holder_name: holderName,
          their_label: connLabel || v.their_label || "",
          their_did: v.their_did || v.holder_did || conn?.their_did || "",
          holder_did: v.holder_did || v.their_did || conn?.their_did || "",
          requestName: presReq.name || v.name || v.display_title || "Credential Verification",
          comment: v.comment || presReq.name || "Credential Verification",
          state: computedState,
          status: computedState,
          verified: isVerified ? "true" : "false",
          verifiedAt: v.verifiedAt || v.completed_at || null,
          created_at: v.created_at || v.createdAt || v.updated_at || null,
          rejection_reason: rejectionReason,
          error_msg: rejectionReason,
          revealedClaims,
          revealed_attributes: revealedClaims,
          predicates: v.predicate_results || v.predicates || {},
          predicate_results: v.predicate_results || v.predicates || {},
          requested_proof: reqProof,
          presentation: presObj,
          presentation_request: presReq,
          schema_id: ledgerIds.schemaId,
          schemaId: ledgerIds.schemaId,
          cred_def_id: ledgerIds.credDefId,
          credDefId: ledgerIds.credDefId,
          rev_reg_id: ledgerIds.revRegId,
          revRegId: ledgerIds.revRegId,
          issuer_did: ledgerIds.issuerDid,
          issuerDid: ledgerIds.issuerDid,
          raw: v,
        };
      });
      return { success: true, data: normalized };
    } catch (err) {
      console.warn("getVerifications error:", err);
      return { success: true, data: [] };
    }
  },

  getPresentations: async () => {
    return verifierService.getVerifications();
  },

  getProofRequests: async () => {
    return verifierService.getVerifications();
  },

  getProofRecord: async (presExId) => {
    try {
      const res = await verifierApi.getVerificationStatus(presExId);
      if (res?.data && typeof res.data === "object") {
        const item = res.data;
        const claimsList = extractAllDisclosedClaims(item);
        if (claimsList.length > 0 && (!item.revealed_attributes || Object.keys(item.revealed_attributes).length === 0)) {
          const claims = {};
          claimsList.forEach((c) => {
            claims[c.label] = c.value;
            const rk = c.label.toLowerCase().replace(/[\s()_-]+/g, "_");
            if (!claims[rk]) claims[rk] = c.value;
          });
          item.revealed_attributes = claims;
          item.revealedClaims = claims;
        }
        const ledgerIds = extractLedgerIdentifiers(item);
        item.schema_id = ledgerIds.schemaId;
        item.schemaId = ledgerIds.schemaId;
        item.cred_def_id = ledgerIds.credDefId;
        item.credDefId = ledgerIds.credDefId;
        item.rev_reg_id = ledgerIds.revRegId;
        item.revRegId = ledgerIds.revRegId;
        item.issuer_did = ledgerIds.issuerDid;
        item.issuerDid = ledgerIds.issuerDid;
      }
      return res;
    } catch (err) {
      console.warn("getProofRecord error:", err);
      return null;
    }
  },

  // Verify and reject report the backend's answer. They used to fall back to a status read (or
  // nothing) and return success, so a failed verification looked verified.
  verifyPresentation: async (presExId) => {
    try {
      const res = await verifierApi.verifyPresentation(presExId);
      return { success: true, ...(res || {}) };
    } catch (err) {
      return {
        success: false,
        message: err?.response?.data?.message || err?.message || "The shared details could not be verified",
      };
    }
  },

  rejectPresentation: async (presExId, reason = "Verifier rejected presentation") => {
    try {
      const res = await verifierApi.rejectPresentation(presExId, reason);
      return { success: true, ...(res || {}) };
    } catch (err) {
      return {
        success: false,
        message: err?.response?.data?.message || err?.message || "The rejection could not be sent",
      };
    }
  },

  createInvitation: async (alias) => {
    return await connectionsApi.createInvitation(alias);
  },

  receiveInvitation: async (payload) => {
    return await connectionsApi.receiveInvitation(payload);
  },

  getConnections: async () => {
    try {
      const res = await connectionsApi.listConnections();
      return { success: true, data: extractList(res) };
    } catch (err) {
      console.warn("getConnections error:", err?.message || err);
      return { success: true, data: [] };
    }
  },

  createQrRequest: async (payload) => {
    const res = await verifierApi.createVerificationQr(payload);
    return res;
  },

  getQrRecords: async () => {
    const res = await verifierApi.getQrRecords();
    return res;
  },
};

/**
 * Admin Service (Innkeeper)
 */
export const adminService = {
  getUsers: async (filters) => {
    try {
      const [res, regsRes] = await Promise.all([
        adminApi.getUsers(filters),
        adminApi.getAllRegistrations(filters).catch(() => null),
      ]);

      const extractUserArray = (payload) => {
        if (Array.isArray(payload)) return payload;
        if (Array.isArray(payload?.data)) return payload.data;
        if (Array.isArray(payload?.data?.users)) return payload.data.users;
        if (Array.isArray(payload?.data?.registrations)) return payload.data.registrations;
        if (Array.isArray(payload?.data?.results)) return payload.data.results;
        if (Array.isArray(payload?.data?.items)) return payload.data.items;
        if (Array.isArray(payload?.users)) return payload.users;
        if (Array.isArray(payload?.registrations)) return payload.registrations;
        if (Array.isArray(payload?.results)) return payload.results;
        return [];
      };

      const rawUsers = extractUserArray(res);
      const rawRegs = extractUserArray(regsRes);

      const regById = new Map();
      const regByEmail = new Map();
      const regByUsername = new Map();
      rawRegs.forEach((r) => {
        if (!r || typeof r !== "object") return;
        const rid = r.userId || r.id || r._id;
        if (rid) regById.set(String(rid), r);
        if (r.email) regByEmail.set(String(r.email).toLowerCase(), r);
        if (r.username) regByUsername.set(String(r.username).toLowerCase(), r);
      });

      // Registrants' details come from the backend only; they are no longer cached in this browser.
      const localCache = {};

      const normalized = rawUsers.map((u) => {
        const uid = u.userId || u.id || u._id;
        const reg =
          (uid && regById.get(String(uid))) ||
          (u.email && regByEmail.get(String(u.email).toLowerCase())) ||
          (u.username && regByUsername.get(String(u.username).toLowerCase())) ||
          null;

        const pd = {
          ...(reg?.profileDetails || reg?.profile || {}),
          ...(u.profileDetails || u.profile || {}),
        };

        const cachedData =
          (u.username && localCache[String(u.username).toLowerCase()]) ||
          (u.email && localCache[String(u.email).toLowerCase()]) ||
          (uid && localCache[String(uid)]) ||
          {};

        const approvedAt = u.approvedAt || u.approved_at || reg?.approvedAt || reg?.approved_at || null;
        const tenantId = u.tenantId || u.tenant_id || reg?.tenantId || reg?.tenant_id || null;
        const walletId = u.walletId || u.wallet_id || reg?.walletId || reg?.wallet_id || null;
        const did = u.did || u.publicDid || reg?.did || reg?.publicDid || null;

        const explicitIsActive = u.isActive ?? u.is_active ?? reg?.isActive ?? reg?.is_active;
        const explicitStatus = String(u.status || reg?.status || "").toLowerCase();
        const displayStatus = String(u.display_status || reg?.display_status || "").toUpperCase();

        let regStatus = String(
          u.registrationStatus ||
          u.registration_status ||
          reg?.registrationStatus ||
          reg?.registration_status ||
          ""
        ).toUpperCase();

        if (!regStatus && (displayStatus === "APPROVED" || displayStatus === "ACTIVE")) {
          regStatus = "APPROVED";
        }
        if (!regStatus && (approvedAt || tenantId || walletId || did)) {
          regStatus = "APPROVED";
        }
        if (
          !regStatus &&
          (explicitStatus === "active" ||
            explicitStatus === "approved" ||
            explicitIsActive === true ||
            String(u.role || "").toLowerCase() === "admin")
        ) {
          regStatus = "APPROVED";
        }

        let status;
        if (
          explicitStatus === "suspended" ||
          explicitStatus === "disabled" ||
          explicitStatus === "inactive" ||
          displayStatus === "SUSPENDED"
        ) {
          status = "suspended";
        } else if (
          regStatus === "REJECTED" ||
          explicitStatus === "rejected" ||
          explicitStatus === "denied" ||
          displayStatus === "REJECTED"
        ) {
          status = "rejected";
        } else if (regStatus === "APPROVED" || regStatus === "REGISTERED") {
          status = explicitIsActive === false ? "suspended" : "active";
        } else if (regStatus) {
          status = "pending";
        } else if (
          explicitStatus === "active" ||
          explicitStatus === "approved" ||
          explicitIsActive === true
        ) {
          status = "active";
        } else {
          status = "pending";
        }

        const rawEmailVerified =
          u.emailVerified ??
          u.isEmailVerified ??
          u.email_verified ??
          u.verificationData?.emailVerified ??
          u.verificationData?.email_verified ??
          pd.emailVerified ??
          pd.email_verified ??
          reg?.emailVerified ??
          reg?.isEmailVerified ??
          reg?.email_verified ??
          reg?.verificationData?.emailVerified ??
          reg?.verificationData?.email_verified;

        const isEmailVerified =
          rawEmailVerified !== undefined && rawEmailVerified !== null
            ? Boolean(rawEmailVerified)
            : regStatus === "APPROVED" || regStatus === "REGISTERED" || status === "active";

        const phoneVal =
          u.phone ||
          u.contact_phone ||
          u.contactPhone ||
          u.phoneNumber ||
          u.phone_number ||
          u.mobile ||
          u.mobileNumber ||
          u.contactNumber ||
          u.verificationData?.phone ||
          u.verificationData?.phoneNumber ||
          pd.phone ||
          pd.contactPhone ||
          reg?.phone ||
          cachedData.phone ||
          cachedData.contact_phone ||
          "";

        const fullName =
          u.fullName ||
          u.full_name ||
          u.display_name ||
          (u.first_name ? `${u.first_name} ${u.last_name || ""}`.trim() : "") ||
          (pd.first_name ? `${pd.first_name} ${pd.last_name || ""}`.trim() : "") ||
          (reg?.first_name ? `${reg.first_name} ${reg.last_name || ""}`.trim() : "") ||
          reg?.fullName ||
          u.contact_name ||
          cachedData.fullName ||
          "";

        const organization =
          u.organizationName ||
          u.organization_name ||
          u.organization ||
          pd.organizationName ||
          pd.organization_name ||
          pd.organization ||
          pd.institutionOrOrganization ||
          u.institutionOrOrganization ||
          reg?.organizationName ||
          reg?.organization_name ||
          reg?.organization ||
          cachedData.organizationName ||
          "CDAC Enclave";

        return {
          ...reg,
          ...u,
          id: u.id || u._id || u.userId,
          userId: u.userId || u.id || u._id,
          username: u.username || u.email,
          email: u.email || u.username,
          contact_name: fullName || u.username,
          organization,
          phone: phoneVal,
          contact_phone: phoneVal,
          role: u.role || reg?.role || "user",
          approvedAt,
          tenantId,
          walletId,
          did,
          registrationStatus: regStatus || (status === "active" ? "APPROVED" : "PENDING"),
          emailVerified: isEmailVerified,
          status,
          createdAt: u.createdAt || u.created_at || reg?.createdAt || new Date().toISOString(),
        };
      });
      return { success: true, data: normalized };
    } catch (err) {
      console.warn("Failed to fetch live admin users:", err);
      return { success: true, data: [] };
    }
  },

  getUser: async (id) => {
    const res = await adminApi.getUser(id);
    return res;
  },

  updateUserStatus: async (id, status, extraRecord) => {
    const regSt = String(extraRecord?.registrationStatus || "").toUpperCase();
    const isAlreadyApproved =
      regSt === "APPROVED" ||
      regSt === "REGISTERED" ||
      Boolean(extraRecord?.approvedAt);

    // If activating or approving a new/pending user, use the official approve endpoint (POST /api/v1/admin/registrations/{userId}/approve)
    if ((status === "active" || status === "approved") && !isAlreadyApproved) {
      const rawTenant =
        (extraRecord && (extraRecord.organization || extraRecord.tenant_name || extraRecord.username)) ||
        "subwallet";
      const cleanWallet = String(rawTenant)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "_")
        .slice(0, 32);
      const walletName = cleanWallet.endsWith("_subwallet") || cleanWallet.endsWith("_wallet")
        ? cleanWallet
        : `${cleanWallet}_subwallet`;

      return await adminApi.approveRegistration(id, {
        walletName,
        notes: "Approved by Governance Administrator.",
      });
    }

    const payload = {
      status,
      isActive: status === "active" || status === "approved",
      alreadyApproved: isAlreadyApproved,
    };
    const res = await adminApi.updateUserStatus(id, payload);
    return res;
  },

  deleteUser: async (id) => {
    const res = await adminApi.deleteUser(id);
    return res;
  },

  getReservations: async () => {
    try {
      const res = await adminApi.getAllRegistrations();
      const rawList = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.registrations)
          ? res.data.registrations
          : Array.isArray(res)
            ? res
            : [];
      const mapped = rawList.filter(reviewStatus).map((item) => {
        const isEmailVerified = Boolean(
          item.emailVerified ??
          item.isEmailVerified ??
          item.email_verified ??
          item.verificationData?.emailVerified ??
          item.verificationData?.email_verified ??
          false
        );

        const cleanUsername = item.username || item.email?.split("@")[0] || "agent";
        const role = (item.role || "issuer").toLowerCase();

        const fullName =
          item.fullName ||
          item.full_name ||
          (item.first_name ? `${item.first_name} ${item.last_name || ""}`.trim() : "") ||
          item.contact_name ||
          "";

        // Role-based network capabilities
        let capabilities = item.requested_capabilities;
        if (!capabilities || !Array.isArray(capabilities) || capabilities.length === 0) {
          if (role === "issuer") {
            capabilities = [
              "Ledger Schema Registration",
              "Credential Definition & Public Key Anchoring",
              "Verifiable Credential Issuance",
              "Revocation Registry Hosting",
              "Aries Sub-Wallet Provisioning",
            ];
          } else if (role === "verifier") {
            capabilities = [
              "Proof Presentation Request Dispatch",
              "Zero-Knowledge Proof Verification",
              "Schema & CredDef Ledger Resolving",
              "Revocation Witness Auditing",
              "Aries Sub-Wallet Provisioning",
            ];
          } else {
            capabilities = [
              "Self-Sovereign Identity DID Ownership",
              "Encrypted Credential Storage",
              "Zero-Knowledge Selective Disclosure",
              "DIDComm Presentation Exchange",
            ];
          }
        }

        // Format region
        let formattedRegion = "";
        if (typeof item.region === "object" && item.region !== null) {
          const parts = [item.region.city, item.region.state, item.region.country].filter(Boolean);
          formattedRegion = parts.join(", ");
        } else if (item.regionCity || item.regionState) {
          const parts = [item.regionCity, item.regionState, item.regionCountry || "India"].filter(Boolean);
          formattedRegion = parts.join(", ");
        } else if (typeof item.region === "string") {
          formattedRegion = item.region;
        }

        // Comprehensive phone extraction across backend schemas and registration cache
        const extractPhone = (src) => {
          if (!src || typeof src !== "object") return "";
          const list = [
            src.phone,
            src.contact_phone,
            src.contactPhone,
            src.phoneNumber,
            src.phone_number,
            src.mobile,
            src.mobileNumber,
            src.mobile_number,
            src.contactNumber,
            src.contact_number,
            src.contact_no,
            src.tel,
            src.telephone,
            src.verificationData?.phone,
            src.verificationData?.phoneNumber,
            src.verificationData?.mobile,
            src.profile?.phone,
            src.profile?.phoneNumber,
            src.profile?.mobile,
            src.user?.phone,
            src.user?.phoneNumber,
            src.meta?.phone,
            src.metadata?.phone,
          ];
          for (const v of list) {
            if (typeof v === "string") {
              const t = v.trim();
              if (t && t !== "Not specified" && t !== "N/A" && t !== "null" && t !== "undefined") {
                return t;
              }
            }
          }
          return "";
        };

        // Registrants' details come from the backend only; they are no longer cached in this browser.
        const cachedData = {};

        const resolvedPhone =
          extractPhone(item) ||
          extractPhone(item.raw) ||
          cachedData.phone ||
          cachedData.contact_phone ||
          cachedData.phoneNumber ||
          "";

        return {
          ...item,
          reservation_id: item.userId || item.id || item.reservation_id,
          userId: item.userId || item.id,
          id: item.id || item.userId,
          username: cleanUsername,
          first_name: item.first_name || item.firstName || cachedData.first_name || "",
          last_name: item.last_name || item.lastName || cachedData.last_name || "",
          fullName: fullName || cachedData.fullName || "",
          tenant_name: item.organizationName || item.organization || cachedData.organizationName || cleanUsername,
          organizationName: item.organizationName || item.organization || cachedData.organizationName || "",
          organization_type: item.organizationType || item.organization_type || cachedData.organizationType || "Participant Organization",
          domain: item.domain || item.email?.split("@")[1] || "cdac.in",
          contact_name: fullName || item.contact_name || cachedData.fullName || cleanUsername,
          contact_email: item.email || item.contact_email || item.username,
          phone: resolvedPhone,
          contact_phone: resolvedPhone,
          requested_role: role,
          requested_capabilities: capabilities,
          issuerDomain: item.CredentialIssuerDomain || item.credentialIssuerDomain || item.issuerDomain || "",
          verifierDomain: item.verifierDomain || "",
          region: formattedRegion || item.region || "Not specified",
          dob: item.dob || item.dateOfBirth || "",
          gender: item.gender || "",
          occupation: item.occupation || "",
          institution: item.institutionOrOrganization || item.institution || "",
          skills: Array.isArray(item.skills) ? item.skills : [],
          wallet_name: item.walletName || `${cleanUsername.toLowerCase().replace(/[^a-z0-9_-]/g, "_")}_subwallet`,
          emailVerified: isEmailVerified,
          verificationMethod: item.verificationMethod || item.verificationData?.verificationMethod || "email",
          ...reviewStatus(item),
          updated_at: item.approvedAt || item.approved_at || item.updatedAt || item.updated_at,
          created_at: item.createdAt || item.created_at || new Date().toISOString(),
          state_notes: item.state_notes || item.rejectionReason || "Awaiting Governance Review",
          raw: item,
        };
      });
      return { success: true, data: mapped };
    } catch (err) {
      return { success: false, message: err?.message || "Registration history unavailable" };
    }
  },

  approveReservation: async (reservationId, notesOrPayload, extraRecord) => {

    // Resolve target userId (UUID or unique username)
    const targetUserId =
      (typeof notesOrPayload === "object" && (notesOrPayload.userId || notesOrPayload.id)) ||
      (extraRecord && (extraRecord.userId || extraRecord.id || extraRecord.username)) ||
      reservationId;

    const rawTenant =
      (typeof notesOrPayload === "object" && notesOrPayload.walletName) ||
      (extraRecord && (extraRecord.tenant_name || extraRecord.username)) ||
      "subwallet";

    const cleanWallet = String(rawTenant)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_")
      .slice(0, 32);

    const walletName = cleanWallet.endsWith("_subwallet") || cleanWallet.endsWith("_wallet")
      ? cleanWallet
      : `${cleanWallet}_subwallet`;

    const notes =
      typeof notesOrPayload === "string"
        ? notesOrPayload
        : notesOrPayload?.notes || "Approved by Governance Administrator. Dedicated tenant enclave provisioned.";

    const payload = {
      walletName,
      notes,
    };

    // Strictly call POST /api/v1/admin/registrations/{userId}/approve (No PATCH fallback)
    try {
      const res = await adminApi.approveRegistration(targetUserId, payload);
      return res;
    } catch (err) {
      const rawMsg = err?.response?.data?.message || err?.message || "";
      const lower = rawMsg.toLowerCase();
      const displayName =
        (extraRecord && (extraRecord.username || extraRecord.contact_name || extraRecord.tenant_name)) ||
        (typeof notesOrPayload === "object" && (notesOrPayload.username || notesOrPayload.contact_name)) ||
        targetUserId;

      if (
        lower.includes("identity verification") ||
        lower.includes("verify their email") ||
        lower.includes("ekyc") ||
        lower.includes("epramaan") ||
        lower.includes("verification is still pending") ||
        lower.includes("verification pending")
      ) {
        err.friendlyMessage = `${displayName} email verification pending`;
      }
      throw err;
    }
  },

  denyReservation: async (reservationId, reason, extraRecord) => {
    const targetUserId = (extraRecord && (extraRecord.userId || extraRecord.id)) || reservationId;
    const res = await adminApi.rejectRegistration(targetUserId, {
      reason: reason || "Organization failed governance verification criteria.",
    });
    return res;
  },

  getTenants: async () => {
    try {
      // Derive active multi-tenant enclaves from live users/organizations
      const uRes = await adminApi.getUsers();
      const rawUsers = Array.isArray(uRes?.data) ? uRes.data : uRes?.data?.users || [];
      const tenantsFromUsers = rawUsers
        .filter((u) => u.organizationName || u.organization || u.role === "issuer" || u.role === "verifier")
        // Only what the user record holds. Endorser, wallet and key values used to be made up here.
        .map((u) => ({
          tenant_id: u.id,
          tenant_name: u.organizationName || u.organization || u.username,
          role: u.role,
          is_active: u.status === "active" || u.isActive !== false,
          did: u.did || null,
          created_at: u.createdAt || null,
        }));
      return { success: true, data: tenantsFromUsers };
    } catch (err) {
      return { success: false, data: [], message: err?.message || "Organizations could not be loaded" };
    }
  },

  // There is no backend for changing or deleting an organization's agent settings. These used to
  // return success without calling anything; now they say so.
  updateTenantConfig: async () => {
    throw new Error("Changing organization settings is not available yet.");
  },

  deleteTenant: async () => {
    throw new Error("Removing an organization is not available here. Suspend the user on the Users tab instead.");
  },

  // Agent version, configuration and plugins as the backend reports them. Nothing is made up:
  // a value the backend could not give stays empty.
  getServerConfig: async () => {
    const [statusRes, configRes, pluginsRes] = await Promise.allSettled([
      apiClient.get(ENDPOINTS.SERVER.STATUS),
      apiClient.get(ENDPOINTS.SERVER.CONFIG),
      apiClient.get(ENDPOINTS.SERVER.PLUGINS),
    ]);
    const statusData = statusRes.status === "fulfilled" ? statusRes.value?.data?.data : null;
    const configData = configRes.status === "fulfilled" ? configRes.value?.data?.data : null;
    const pluginsData = pluginsRes.status === "fulfilled" ? pluginsRes.value?.data?.data : null;
    const plugins = Array.isArray(pluginsData)
      ? pluginsData
      : Array.isArray(pluginsData?.result)
        ? pluginsData.result
        : [];

    return {
      success: true,
      data: {
        acapy_version: statusData?.version || null,
        agent_label: statusData?.label || null,
        conductor: statusData?.conductor || {},
        config: configData?.config || {},
        plugins,
      },
    };
  },

  // Real status of every service from GET /server/health (admins only). `fresh` checks again now
  // instead of using the backend's result from the last 15 seconds.
  getSystemHealth: async ({ fresh = false } = {}) => {
    const res = await apiClient.get(ENDPOINTS.SERVER.HEALTH, { params: fresh ? { fresh: true } : undefined });
    return { success: true, data: res?.data?.data || null };
  },

  getAuditLogs: async () => {
    try {
      const res = await adminApi.getAuditLogs();
      const rawLogs = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.logs)
          ? res.data.logs
          : Array.isArray(res)
            ? res
            : [];

      const normalizedLogs = rawLogs.map((log, idx) => {
        let detailsStr;
        if (typeof log.details === "object" && log.details !== null) {
          try {
            const d = log.details;
            const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            if (d.deleted_username || d.deletedUsername || d.deleted_user_id || d.deletedUserId) {
              const who = d.deleted_username || d.deletedUsername || d.deleted_user_id || d.deletedUserId;
              const meta = [d.deleted_user_role || d.deletedUserRole, d.deleted_user_email || d.deletedUserEmail].filter(Boolean).join(", ");
              const actorName = d.deleted_by_username || log.display_name || log.user_label || (!uuidPattern.test(String(d.deleted_by || "")) ? d.deleted_by : "Admin");
              const purgedObj = d.purged_rows || d.purgedRows;
              const purgedTotal = purgedObj && typeof purgedObj === "object"
                ? Object.values(purgedObj).reduce((acc, n) => acc + (Number(n) || 0), 0)
                : 0;
              const parts = [
                `Deleted user: ${who}${meta ? ` (${meta})` : ""}`,
                actorName ? `By: ${actorName}` : null,
                d.wallet_removed !== undefined ? `Wallet removed: ${d.wallet_removed ? "Yes" : "No"}` : null,
                purgedTotal > 0 ? `Records cleaned: ${purgedTotal}` : null,
              ].filter(Boolean);
              detailsStr = parts.join(" • ");
            } else {
              const hiddenKeys = new Set(["deleted_by", "deleted_user_id", "deletedUserId", "target_user_id", "targetUserId", "user_id", "userId", "admin_id"]);
              detailsStr = Object.entries(d)
                .filter(([k, v]) => !(hiddenKeys.has(k) && uuidPattern.test(String(v || ""))))
                .map(([k, v]) => {
                  const label = k.replace(/_/g, " ");
                  const val = typeof v === "boolean" ? (v ? "Yes" : "No") : (typeof v === "object" && v !== null ? JSON.stringify(v) : v);
                  return `${label}: ${val}`;
                })
                .join(", ");
            }
          } catch {
            detailsStr = JSON.stringify(log.details);
          }
        } else {
          detailsStr = String(log.details || log.message || "Administrative action executed");
        }

        const rawAction = log.display_action || log.action || log.event || "SYSTEM_EVENT";
        const cat =
          log.category ||
          (rawAction.includes("REGISTRATION")
            ? "Organization Onboarding"
            : rawAction.includes("USER")
              ? "User Governance"
              : rawAction.includes("TENANT") || rawAction.includes("CONFIG")
                ? "Tenant Configuration"
                : rawAction.includes("CREDENTIAL") || rawAction.includes("PROOF")
                  ? "Credentials & Proofs"
                  : "Organization Onboarding");

        return {
          id: log.id || `log-${idx + 1}`,
          event: rawAction,
          category: cat,
          user: log.display_name || log.user_label || log.username || log.userId || log.user || "System Administrator",
          target: auditTarget(log),
          details: detailsStr,
          rawDetails: log.details,
          status: log.status || "success",
          ipAddress: log.ipAddress || "127.0.0.1",
          timestamp: log.createdAt || log.timestamp || new Date().toISOString(),
        };
      });

      return { success: true, data: normalizedLogs };
    } catch (err) {
      console.warn("Failed to fetch live audit logs:", err);
      return { success: true, data: [] };
    }
  },
};

export default {
  auth: authService,
  issuer: issuerService,
  holder: holderService,
  verifier: verifierService,
  admin: adminService,
  connections: connectionsApi,
};

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Table,
  Tag,
  Modal,
  Button,
  Form,
  Input,
  message,
  Select,
  Checkbox,
  Space,
  Card,
  Descriptions,
  Popconfirm,
  Tooltip,

  Collapse,
  Alert,
  Empty,
  Switch,
} from "antd";
import {
  SafetyCertificateOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  PlusOutlined,
  AuditOutlined,
  TeamOutlined,
  EyeOutlined,
  SearchOutlined,
  ScanOutlined,
  FileProtectOutlined,
  LinkOutlined,
  DeleteOutlined,
  CheckOutlined,
  StopOutlined,
  ArrowRightOutlined,
  InfoCircleOutlined,
  CopyOutlined,
  QuestionCircleOutlined,
  SendOutlined,
  SyncOutlined,
  BankOutlined,
} from "@ant-design/icons";
import StatusTag from "../../components/status/StatusTag";
import VerificationProgress from "../../components/verification/VerificationProgress";
import ResultMark from "../../components/verification/ResultMark";
import BarChart from "../../components/charts/BarChart";
import countByDay from "../../components/charts/countByDay";
import AnimatedNumber from "../../components/motion/AnimatedNumber";
import DashboardLayout from "../../layouts/DashboardLayout/DashboardLayout";
import { describeApiError } from "../../utils/apiErrors";
import ClaimsByCredential, { hasSeveralCredentials } from "../../components/ClaimsByCredential/ClaimsByCredential";
import StatCard from "../../components/cards/StatCard/StatCard";
import ConnectionModal from "../../components/modals/ConnectionModal/ConnectionModal";
import ProofTemplatesModal from "../../components/modals/ProofTemplatesModal/ProofTemplatesModal";
import { verifierApi, directoryApi } from "../../services/api/index.js";
import {
  verifierService,
  extractAllDisclosedClaims,
  getCleanClaimTags,
  formatClaimLabel,
} from "../../services/apiClient";
import { useAuth } from "../../context/AuthContext";
import { cancellationMessage, extractLedgerIdentifiers, verificationState } from "../../contracts/verifier.js";
import { websocketClient } from "../../services/websocket";
import "./VerifierDashboard.css";
import { pageTitle, PORTAL_NAMES } from "../../copy/terms";

// Declined, cancelled, failed, or finished without passing the checks
const isUnsuccessful = (state) => ["abandoned", "rejected", "failed", "not_verified"].includes(state);

const { Option } = Select;

/**
 * Helper to resolve the best human-readable holder name from verified claims,
 * connections list (by connection_id), or record metadata.
 */
export const getHolderDisplayName = (record, connections = []) => {
  if (!record) return "Connected person";

  // 1. Check all extracted disclosed claims for actual personal name
  const allDisclosed = extractAllDisclosedClaims(record);
  const nameClaim = allDisclosed.find((item) => {
    const l = item.label.toLowerCase().replace(/[\s()_-]+/g, "");
    return [
      "name",
      "fullname",
      "studentname",
      "holdername",
      "employeename",
      "candidatename",
      "username",
      "firstname",
      "applicantname",
    ].includes(l);
  });
  if (nameClaim?.value && String(nameClaim.value).trim()) {
    return String(nameClaim.value).trim();
  }

  // Direct claims object
  const claims = record.revealedClaims || record.revealed_attributes || record.claims || {};
  const nameClaimKeys = [
    "student_name",
    "name",
    "full_name",
    "holder_name",
    "user_name",
    "username",
    "candidate_name",
    "employee_name",
    "applicant_name",
    "first_name",
  ];

  if (typeof claims === "object" && claims !== null) {
    for (const key of nameClaimKeys) {
      for (const [k, v] of Object.entries(claims)) {
        if (k.toLowerCase() === key || k.toLowerCase().replace(/[\s_-]+/g, "") === key.replace(/[\s_-]+/g, "")) {
          const rawVal = typeof v === "object" && v !== null ? (v.raw || v.value || "") : String(v ?? "");
          if (rawVal && rawVal.trim() && rawVal !== "undefined" && rawVal !== "null") {
            return rawVal.trim();
          }
        }
      }
    }
  }

  // 2. Cross-reference connections list by connection_id
  const connId = record.connection_id || record.connectionId;
  if (connId && Array.isArray(connections) && connections.length > 0) {
    const conn = connections.find((c) => (c.connection_id || c.id) === connId);
    if (conn) {
      const connName = conn.their_label || conn.alias || conn.label || conn.their_role;
      if (connName && connName.trim() && !connName.toLowerCase().includes("default") && connName !== "Connected Holder") {
        return connName.trim();
      }
    }
  }

  // 3. Direct fields on the record
  const directName =
    record.holder_name ||
    record.holderName ||
    record.their_label ||
    record.contact_label ||
    record.alias ||
    record.sender_name;

  if (directName && directName.trim() && directName !== "Connected Holder") {
    return directName.trim();
  }

  // 4. Fallback: formatted DID or connection ID
  const did = record.holder_did || record.holderDid || record.their_did;
  if (did && typeof did === "string") {
    const cleanDid = did.replace(/^did:sov:/, "");
    return `Holder (${cleanDid.slice(0, 8)}...${cleanDid.slice(-4)})`;
  }

  if (connId && typeof connId === "string") {
    return `Holder (${connId.slice(0, 8)}...)`;
  }

  return "Connected person";
};

/**
 * Helper to extract all disclosed attributes from various ACA-Py / SSI backend formats:
 * Uses deep recursive extraction to handle any nesting level, AnonCreds/Indy formats, and JSON strings.
 */
/**
 * After the verifier verifies or rejects, the backend removes the shared values; drop the copy
 * on screen too, keeping which details were shared.
 */
const dropSharedValues = (record) => {
  if (!record) return record;
  const names = record.shared_detail_names?.length
    ? record.shared_detail_names
    : Object.keys(record.revealedClaims || record.revealed_attributes || {});
  return {
    ...record,
    revealedClaims: {},
    revealed_attributes: {},
    revealed_claims: {},
    claims_by_credential: undefined,
    values_kept: false,
    shared_detail_names: names,
  };
};

export const getDisclosedAttributes = (record) => {
  if (!record) return [];
  return record.values_kept === false ? [] : extractAllDisclosedClaims(record);
};

/**
 * Helper to extract satisfied zero-knowledge predicates
 */
export const getPredicateResults = (record) => {
  if (!record) return [];
  const results = [];

  // Direct predicate results
  const directSources = [
    record.predicate_results,
    record.predicates,
    record.raw?.predicate_results,
    record.raw?.predicates,
  ];

  directSources.forEach((direct) => {
    if (typeof direct === "object" && direct !== null && !Array.isArray(direct)) {
      Object.entries(direct).forEach(([k, v]) => {
        if (!results.some((r) => r.name === k)) {
          if (typeof v === "object" && v !== null) {
            results.push({
              name: k,
              condition: v.condition || `${v.p_type || ">="} ${v.p_value || ""}`,
              satisfied: v.satisfied === true || v.satisfied === "true",
            });
          } else {
            results.push({
              name: k,
              condition: "Requested condition",
              satisfied: v === true || v === "true",
            });
          }
        }
      });
    }
  });

  // Indy predicates in requested_proof
  const predSources = [
    record.requested_proof?.predicates,
    record.presentation?.requested_proof?.predicates,
    record.presentation?.indy?.requested_proof?.predicates,
    record.by_format?.pres?.indy?.requested_proof?.predicates,
    record.raw?.requested_proof?.predicates,
    record.raw?.presentation?.requested_proof?.predicates,
    record.raw?.by_format?.pres?.indy?.requested_proof?.predicates,
  ];

  const reqPreds =
    record.presentation_request?.requested_predicates ||
    record.presentation_request?.indy?.requested_predicates ||
    record.presentation_request_dict?.requested_predicates ||
    record.by_format?.pres_request?.indy?.requested_predicates ||
    record.raw?.presentation_request?.requested_predicates ||
    record.raw?.presentation_request_dict?.requested_predicates ||
    record.raw?.by_format?.pres_request?.indy?.requested_predicates ||
    {};

  predSources.forEach((indyPreds) => {
    if (typeof indyPreds === "object" && indyPreds !== null) {
      Object.entries(indyPreds).forEach(([refKey, predObj]) => {
        const req = reqPreds[refKey] || {};
        const name = req.name || predObj.name || refKey;
        if (!results.some((r) => r.name === name)) {
          results.push({
            name,
            condition: req.p_type ? `${req.p_type} ${req.p_value}` : "Cryptographic Assertion",
            satisfied: true,
          });
        }
      });
    }
  });

  return results;
};

const cleanDidValue = (did = "") =>
  String(did || "")
    .trim()
    .replace(/^did:(sov|indy):([^:]+:)?/i, "");

const buildDirectoryLookup = (directoryPayload) => {
  const rawList =
    directoryPayload?.data?.results ||
    directoryPayload?.data?.issuers ||
    directoryPayload?.data ||
    directoryPayload?.results ||
    directoryPayload?.issuers ||
    (Array.isArray(directoryPayload) ? directoryPayload : []);

  const byId = new Map();
  const byDid = new Map();
  const bySchemaKey = new Map();

  if (!Array.isArray(rawList)) return { byId, byDid, bySchemaKey };

  rawList.forEach((issuer) => {
    if (!issuer || typeof issuer !== "object") return;
    const orgName =
      issuer.organizationName || issuer.organization || issuer.name || issuer.username || "";
    const did = issuer.did || issuer.publicDid || issuer.issuerDid || "";
    const cleanDid = cleanDidValue(did);
    const info = {
      issuerId: issuer.id || issuer.userId || "",
      issuerName: orgName,
      issuerDid: did,
      cleanDid,
      issuerDomain: issuer.CredentialIssuerDomain || issuer.domain || issuer.sector || "",
    };

    if (info.issuerId) byId.set(String(info.issuerId), info);
    if (cleanDid) byDid.set(cleanDid, info);
    if (did) byDid.set(String(did), info);

    const pubSchemas = issuer.publicSchemas || issuer.schemas || [];
    if (Array.isArray(pubSchemas)) {
      pubSchemas.forEach((ps) => {
        if (typeof ps === "string") {
          bySchemaKey.set(ps, info);
        } else if (ps && typeof ps === "object") {
          const sid = ps.schemaId || ps.schema_id || ps.id;
          const sname = ps.schemaName || ps.schema_name || ps.name;
          const sver = ps.version || "1.0";
          if (sid) bySchemaKey.set(String(sid), info);
          if (sname) bySchemaKey.set(`${sname}:${sver}`, info);
        }
      });
    }
  });

  return { byId, byDid, bySchemaKey };
};

const normalizeCatalogSchema = (raw = {}, directoryLookup = null) => {
  const schemaId = raw.schemaId || raw.schema_id || raw.id || "";
  const rawAttributes =
    (Array.isArray(raw.attributes) && raw.attributes) ||
    (Array.isArray(raw.attrNames) && raw.attrNames) ||
    (Array.isArray(raw.attr_names) && raw.attr_names) ||
    [];
  const attributes = rawAttributes
    .map((a) => (typeof a === "object" ? a.name || a.attribute : a))
    .filter(Boolean);
  const rawCredDefs =
    (Array.isArray(raw.credentialDefinitions) && raw.credentialDefinitions) ||
    (Array.isArray(raw.credential_definitions) && raw.credential_definitions) ||
    (Array.isArray(raw.credDefs) && raw.credDefs) ||
    [];
  let credentialDefinitions = rawCredDefs
    .map((cd) => {
      if (typeof cd === "string") return { credDefId: cd, tag: "" };
      return {
        credDefId: cd.credDefId || cd.cred_def_id || cd.id || "",
        tag: cd.tag || "",
      };
    })
    .filter((cd) => cd.credDefId);
  if (credentialDefinitions.length === 0 && (raw.credDefId || raw.cred_def_id)) {
    credentialDefinitions = [
      {
        credDefId: raw.credDefId || raw.cred_def_id,
        tag: raw.tag || "default",
      },
    ];
  }

  const parts = schemaId.split(":");
  const schemaName = raw.schemaName || raw.schema_name || raw.name || parts[2] || "Schema";
  const version = raw.version || raw.schemaVersion || raw.schema_version || parts[3] || "1.0";

  const rawIssuerId =
    raw.issuer?.id || raw.issuer?.userId || raw.issuerId || raw.issuer_id || "";
  const credDefDid = credentialDefinitions[0]?.credDefId?.includes(":")
    ? credentialDefinitions[0].credDefId.split(":")[0]
    : "";
  const rawIssuerDid =
    raw.issuer?.did ||
    raw.issuer?.publicDid ||
    raw.issuerDid ||
    raw.issuer_did ||
    raw.authorDid ||
    raw.author_did ||
    (parts.length >= 4 ? parts[0] : "") ||
    credDefDid ||
    "";
  const cleanIssuerDid = cleanDidValue(rawIssuerDid);

  const dirMatch =
    (rawIssuerId && directoryLookup?.byId?.get(String(rawIssuerId))) ||
    (cleanIssuerDid && directoryLookup?.byDid?.get(cleanIssuerDid)) ||
    (rawIssuerDid && directoryLookup?.byDid?.get(String(rawIssuerDid))) ||
    (schemaId && directoryLookup?.bySchemaKey?.get(String(schemaId))) ||
    directoryLookup?.bySchemaKey?.get(`${schemaName}:${version}`) ||
    null;

  const resolvedIssuerId = rawIssuerId || dirMatch?.issuerId || "";
  const resolvedIssuerDid = rawIssuerDid || dirMatch?.issuerDid || "";
  const resolvedCleanDid = cleanIssuerDid || dirMatch?.cleanDid || "";
  const resolvedIssuerName =
    raw.issuer?.organizationName ||
    raw.issuer?.organization ||
    raw.issuer?.name ||
    raw.issuer?.username ||
    raw.issuer_name ||
    raw.issuerName ||
    raw.organizationName ||
    raw.organization ||
    dirMatch?.issuerName ||
    "";
  const resolvedDomain =
    raw.issuer?.CredentialIssuerDomain ||
    raw.issuer?.domain ||
    raw.issuer?.sector ||
    raw.issuerDomain ||
    raw.issuer_domain ||
    dirMatch?.issuerDomain ||
    "";

  return {
    schemaId,
    schemaName,
    version,
    attributes,
    issuerId: resolvedIssuerId,
    issuerDid: resolvedIssuerDid || resolvedCleanDid,
    cleanIssuerDid: resolvedCleanDid,
    issuerName: resolvedIssuerName,
    issuerDomain: resolvedDomain,
    credentialDefinitions,
  };
};

const extractCatalogList = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.data)) return payload.data;
  if (payload.data && Array.isArray(payload.data.results)) return payload.data.results;
  if (payload.data && Array.isArray(payload.data.schemas)) return payload.data.schemas;
  if (payload.data && Array.isArray(payload.data.data)) return payload.data.data;
  if (Array.isArray(payload.results)) return payload.results;
  if (Array.isArray(payload.schemas)) return payload.schemas;
  return [];
};

const buildCatalogIssuerGroups = (catalogSchemas = [], directoryIssuers = []) => {
  const groupsMap = new Map();
  catalogSchemas.forEach((schema) => {
    const key = schema.issuerKey || schema.cleanIssuerDid || schema.issuerId || "network-ledger";
    if (!groupsMap.has(key)) {
      groupsMap.set(key, {
        key,
        issuerId: schema.issuerId || "",
        issuerName: schema.issuerName || "Issuer",
        issuerDid: schema.issuerDid || schema.cleanIssuerDid || "",
        issuerDomain: schema.issuerDomain || "",
        isNamedIssuer: Boolean(schema.isNamedIssuer),
        schemas: [],
      });
    }
    const grp = groupsMap.get(key);
    if (!grp.issuerId && schema.issuerId) grp.issuerId = schema.issuerId;
    if (schema.isNamedIssuer && !grp.isNamedIssuer) {
      grp.issuerName = schema.issuerName;
      grp.isNamedIssuer = true;
    }
    if (!grp.issuerDomain && schema.issuerDomain) {
      grp.issuerDomain = schema.issuerDomain;
    }
    grp.schemas.push(schema);
  });

  directoryIssuers.forEach((dir) => {
    const existing = Array.from(groupsMap.values()).find(
      (g) =>
        g.key === dir.issuerKey ||
        (dir.issuerId && g.issuerId && String(g.issuerId) === String(dir.issuerId)) ||
        (dir.cleanIssuerDid && cleanDidValue(g.issuerDid) === dir.cleanIssuerDid)
    );
    if (existing) {
      if (!existing.issuerId && dir.issuerId) existing.issuerId = dir.issuerId;
      if (!existing.isNamedIssuer && dir.issuerName) {
        existing.issuerName = dir.issuerName;
        existing.isNamedIssuer = true;
      }
      if (!existing.issuerDomain && dir.issuerDomain) existing.issuerDomain = dir.issuerDomain;
    } else {
      groupsMap.set(dir.issuerKey, {
        key: dir.issuerKey,
        issuerId: dir.issuerId || "",
        issuerName: dir.issuerName,
        issuerDid: dir.issuerDid || "",
        issuerDomain: dir.issuerDomain || "",
        isNamedIssuer: true,
        schemas: [],
      });
    }
  });

  return Array.from(groupsMap.values())
    .map((grp) => ({
      ...grp,
      schemas: [...grp.schemas].sort((a, b) =>
        String(a.schemaName || "").localeCompare(String(b.schemaName || ""))
      ),
    }))
    .sort((a, b) => {
      if (a.isNamedIssuer !== b.isNamedIssuer) return a.isNamedIssuer ? -1 : 1;
      return String(a.issuerName || "").localeCompare(String(b.issuerName || ""));
    });
};

const VerifierDashboard = ({ activeTab = "dashboard" }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [presentations, setPresentations] = useState([]);
  const { user } = useAuth();
  const owner = user?.userId || user?.id;
  const hiddenKey = owner ? "verifier.hidden." + owner : null;
  const [hiddenIds, setHiddenIds] = useState(() => {
    try {
      const ids = hiddenKey && JSON.parse(sessionStorage.getItem(hiddenKey));
      return Array.isArray(ids) ? ids : [];
    } catch {
      return [];
    }
  });
  const detailRequest = useRef(0);
  const [connections, setConnections] = useState([]);
  const [searchFilter, setSearchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [historySearch, setHistorySearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState("all");
  const [connectionSearch, setConnectionSearch] = useState("");

  const [currentVerifierDID, setCurrentVerifierDID] = useState(user?.did || null);

  // Modals
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [isConnectionModalOpen, setIsConnectionModalOpen] = useState(false);
  const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState(false);
  const [selectedRecordForDetails, setSelectedRecordForDetails] = useState(null);
  const [isTemplatesModalOpen, setIsTemplatesModalOpen] = useState(false);

  // Request form state
  const [requestForm] = Form.useForm();
  const [requestMode, setRequestMode] = useState("own");
  const [requestedAttributes, setRequestedAttributes] = useState([]);
  const [customAttribute, setCustomAttribute] = useState("");
  const [catalogSchemas, setCatalogSchemas] = useState([]);
  const [directoryIssuers, setDirectoryIssuers] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [issuerSchemasLoading, setIssuerSchemasLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [selectedCatalogIssuerKey, setSelectedCatalogIssuerKey] = useState(null);
  const [selectedCatalogSchemaId, setSelectedCatalogSchemaId] = useState(null);
  const catalogLoadingRef = useRef(false);
  const catalogLoadedRef = useRef(false);
  const [predicateEnabled, setPredicateEnabled] = useState(false);
  const [predicateAttr, setPredicateAttr] = useState("age");
  const [predicateOp, setPredicateOp] = useState(">=");
  const [predicateVal, setPredicateVal] = useState("18");
  const [hasRestrictions, setHasRestrictions] = useState(false);
  const [restrictionIssuerDid, setRestrictionIssuerDid] = useState("");
  const [manualReviewEnabled, setManualReviewEnabled] = useState(true);
  const [forceOverrideInFlight, setForceOverrideInFlight] = useState(false);
  const [inFlightConflict, setInFlightConflict] = useState(null);
  const [submittingRequest, setSubmittingRequest] = useState(false);

  // Requests still open reload by themselves: live events first, a slow poll as a fallback
  const hasOpenRequests = presentations.some((p) => ["request_sent", "presentation_received"].includes(p.state));
  const loadDataRef = useRef(null);
  useEffect(
    () =>
      websocketClient.on("refresh", ({ kinds = [] } = {}) => {
        if (kinds.includes("proof") || kinds.includes("connection")) loadDataRef.current?.();
      }),
    []
  );
  useEffect(() => {
    if (!hasOpenRequests) return undefined;
    const timer = setInterval(() => loadDataRef.current?.(), 15000);
    return () => clearInterval(timer);
  }, [hasOpenRequests]);

  const loadData = async (showLoadingSpinner = false) => {
    if (showLoadingSpinner) setLoading(true);
    try {
      const [presRes, connRes, didRes] = await Promise.all([
        verifierService.getPresentations ? verifierService.getPresentations() : verifierService.getProofRequests(),
        verifierService.getConnections(),
        verifierService.getDID ? verifierService.getDID() : Promise.resolve({ did: null }),
      ]);

      if (presRes?.success) {
        setPresentations(presRes.data || []);
      }
      if (connRes?.success) {
        setConnections(connRes.data || []);
      }
      if (didRes?.did) {
        setCurrentVerifierDID(didRes.did);
      }
    } catch {
      message.error("Your organization's data could not be loaded. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    loadDataRef.current = loadData;
  });

  const loadCredentialCatalog = useCallback(async (force = false) => {
    if (catalogLoadingRef.current || (catalogLoadedRef.current && !force)) return;
    catalogLoadingRef.current = true;
    setCatalogLoading(true);
    setCatalogError("");
    try {
      const [res, dirRes] = await Promise.all([
        verifierService.getCatalog({ source: "all" }),
        directoryApi.getIssuers().catch(() => null),
      ]);
      const directoryLookup = buildDirectoryLookup(dirRes);
      const dirRawList =
        dirRes?.data?.results ||
        dirRes?.data?.issuers ||
        dirRes?.data ||
        dirRes?.results ||
        dirRes?.issuers ||
        (Array.isArray(dirRes) ? dirRes : []);
      const normalizedDirIssuers = Array.isArray(dirRawList)
        ? dirRawList
            .filter((item) => item && typeof item === "object")
            .map((item) => {
              const did = item.did || item.publicDid || item.issuerDid || "";
              const cleanDid = cleanDidValue(did);
              const issuerId = item.id || item.userId || "";
              const issuerName =
                item.organizationName ||
                item.organization ||
                item.name ||
                item.username ||
                (cleanDid ? `Issuer (${cleanDid.slice(0, 8)}...${cleanDid.slice(-4)})` : "Accredited Issuer");
              const issuerKey = cleanDid || issuerId || issuerName.toLowerCase();
              return {
                issuerId,
                issuerDid: did || cleanDid,
                cleanIssuerDid: cleanDid,
                issuerName,
                issuerDomain: item.CredentialIssuerDomain || item.domain || item.sector || "",
                issuerKey,
              };
            })
        : [];
      setDirectoryIssuers(normalizedDirIssuers);

      const list = extractCatalogList(res)
        .map((item) => normalizeCatalogSchema(item, directoryLookup))
        .filter((s) => s.schemaId || s.schemaName);

      // Propagate known issuer names across sibling schemas sharing the same DID or issuerId
      const didMetadataMap = new Map();
      list.forEach((item) => {
        if (!item.issuerName) return;
        if (item.cleanIssuerDid && !didMetadataMap.has(item.cleanIssuerDid)) {
          didMetadataMap.set(item.cleanIssuerDid, {
            issuerName: item.issuerName,
            issuerDomain: item.issuerDomain,
            issuerId: item.issuerId,
            issuerDid: item.issuerDid,
          });
        }
      });

      const enriched = list.map((item) => {
        const siblingMeta =
          !item.issuerName && item.cleanIssuerDid
            ? didMetadataMap.get(item.cleanIssuerDid)
            : null;
        const issuerName =
          item.issuerName ||
          siblingMeta?.issuerName ||
          (item.cleanIssuerDid
            ? `Issuer (${item.cleanIssuerDid.slice(0, 8)}...${item.cleanIssuerDid.slice(-4)})`
            : "Issuer");
        const issuerDomain = item.issuerDomain || siblingMeta?.issuerDomain || "";
        const issuerId = item.issuerId || siblingMeta?.issuerId || "";
        const issuerKey =
          item.cleanIssuerDid ||
          issuerId ||
          issuerName.toLowerCase() ||
          "network-ledger";

        return {
          ...item,
          issuerId,
          issuerName,
          issuerDomain,
          issuerKey,
          isNamedIssuer: Boolean(item.issuerName || siblingMeta?.issuerName),
        };
      });

      const seen = new Set();
      const unique = enriched.filter((s) => {
        const key = s.schemaId || `${s.issuerKey}:${s.schemaName}:${s.version}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setCatalogSchemas(unique);
      catalogLoadedRef.current = true;
    } catch (err) {
      setCatalogError(err?.message || "The list of documents could not be loaded");
      setCatalogSchemas([]);
    } finally {
      catalogLoadingRef.current = false;
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const fetchInitialData = async () => {
      try {
        const [presRes, connRes, didRes] = await Promise.all([
          verifierService.getPresentations ? verifierService.getPresentations() : verifierService.getProofRequests(),
          verifierService.getConnections(),
          verifierService.getDID ? verifierService.getDID() : Promise.resolve({ did: null }),
        ]);
        if (!isMounted) return;
        if (presRes?.success) setPresentations(presRes.data || []);
        if (connRes?.success) setConnections(connRes.data || []);
        if (didRes?.did) setCurrentVerifierDID(didRes.did);
      } catch {
        if (isMounted) message.error("Your organization's data could not be loaded. Try again in a moment.");
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    fetchInitialData();
    loadCredentialCatalog();
    return () => {
      isMounted = false;
    };
  }, [loadCredentialCatalog]);

  const catalogIssuerGroups = useMemo(
    () => buildCatalogIssuerGroups(catalogSchemas, directoryIssuers),
    [catalogSchemas, directoryIssuers]
  );

  const handleRequestModeChange = (mode) => {
    setRequestMode(mode);
    if (mode === "catalog") loadCredentialCatalog();
  };

  const hasRequestedAttribute = (name) =>
    requestedAttributes.some(
      (a) => a.name.toLowerCase() === String(name || "").toLowerCase()
    );

  const addRequestedAttribute = (name, source = "custom") => {
    const trimmed = String(name || "").trim();
    if (!trimmed) return;
    setRequestedAttributes((prev) => {
      if (prev.some((a) => a.name.toLowerCase() === trimmed.toLowerCase())) return prev;
      return [...prev, { name: trimmed, label: trimmed, source }];
    });
  };

  const removeRequestedAttribute = (name) => {
    setRequestedAttributes((prev) => prev.filter((a) => a.name !== name));
  };

  const toggleCatalogAttribute = (attrName) => {
    setRequestedAttributes((prev) => {
      const exists = prev.some((a) => a.name === attrName);
      if (exists) return prev.filter((a) => a.name !== attrName);
      return [...prev, { name: attrName, label: attrName, source: "catalog" }];
    });
  };

  const handleAddCustomAttribute = () => {
    const value = customAttribute.trim();
    if (!value) return;
    if (hasRequestedAttribute(value)) {
      message.info("That detail is already added");
      return;
    }
    addRequestedAttribute(value, "custom");
    setCustomAttribute("");
  };

  const handleCatalogSchemaChange = (schemaId) => {
    setSelectedCatalogSchemaId(schemaId || null);
    // Avoid mixing attributes selected from different catalog schemas
    setRequestedAttributes((prev) => prev.filter((a) => a.source !== "catalog"));
  };

  const handleCatalogIssuerChange = async (issuerKey) => {
    const nextKey = issuerKey || null;
    setSelectedCatalogIssuerKey(nextKey);
    setSelectedCatalogSchemaId(null);
    setRequestedAttributes((prev) => prev.filter((a) => a.source !== "catalog"));

    if (!nextKey) return;

    const grp = catalogIssuerGroups.find((g) => g.key === nextKey);
    if (grp && grp.issuerId && grp.schemas.length === 0) {
      setIssuerSchemasLoading(true);
      try {
        const res = await directoryApi.getIssuerSchemas(grp.issuerId);
        const dirLookup = buildDirectoryLookup({ data: [grp] });
        const fetched = extractCatalogList(res)
          .map((item) => normalizeCatalogSchema(item, dirLookup))
          .filter((s) => s.schemaId || s.schemaName)
          .map((s) => ({
            ...s,
            issuerId: s.issuerId || grp.issuerId,
            issuerDid: s.issuerDid || grp.issuerDid,
            cleanIssuerDid: s.cleanIssuerDid || cleanDidValue(grp.issuerDid),
            issuerName: s.issuerName || grp.issuerName,
            issuerDomain: s.issuerDomain || grp.issuerDomain,
            issuerKey: grp.key,
            isNamedIssuer: true,
          }));
        if (fetched.length > 0) {
          setCatalogSchemas((prev) => {
            const existingIds = new Set(prev.map((x) => x.schemaId || `${x.issuerKey}:${x.schemaName}:${x.version}`));
            const additions = fetched.filter(
              (x) => !existingIds.has(x.schemaId || `${x.issuerKey}:${x.schemaName}:${x.version}`)
            );
            return additions.length > 0 ? [...prev, ...additions] : prev;
          });
        }
      } catch {
        // Issuer may simply not have published schemas yet
      } finally {
        setIssuerSchemasLoading(false);
      }
    }
  };

  const selectAllCatalogAttributes = () => {
    const schema = catalogSchemas.find((s) => s.schemaId === selectedCatalogSchemaId);
    if (!schema) return;
    setRequestedAttributes((prev) => {
      const existing = new Set(prev.map((a) => a.name));
      const additions = schema.attributes
        .filter((attr) => !existing.has(attr))
        .map((attr) => ({ name: attr, label: attr, source: "catalog" }));
      return [...prev, ...additions];
    });
  };

  const clearCatalogAttributes = () => {
    setRequestedAttributes((prev) => prev.filter((a) => a.source !== "catalog"));
  };

  const handleOpenCreateRequest = (connectionId = null) => {
    const firstConn = connections.find((c) => !c.is_endorser);
    const targetConnId =
      connectionId || firstConn?.connection_id || firstConn?.id || undefined;
    requestForm.setFieldsValue({
      connectionId: targetConnId,
      requestName: "",
      comment: "",
    });
    setRequestMode("own");
    setRequestedAttributes([]);
    setCustomAttribute("");
    setSelectedCatalogIssuerKey(null);
    setSelectedCatalogSchemaId(null);
    setPredicateEnabled(false);
    setPredicateAttr("age");
    setPredicateOp(">=");
    setPredicateVal("18");
    setHasRestrictions(false);
    setRestrictionIssuerDid("");
    setForceOverrideInFlight(false);
    setInFlightConflict(null);
    setIsRequestModalOpen(true);
  };

  const isInFlightProofConflict = (errOrRes) => {
    if (!errOrRes) return false;
    const raw = errOrRes?.response?.data || errOrRes;
    const msg = String(raw?.message || errOrRes?.message || "").toLowerCase();
    const note = String(raw?.note || errOrRes?.note || "").toLowerCase();
    return (
      errOrRes?.status === 409 ||
      errOrRes?.statusCode === 409 ||
      msg.includes("in-flight") ||
      msg.includes("already in flight") ||
      note.includes("force=true")
    );
  };

  const dispatchProofRequest = async (payload, force = false) => {
    setSubmittingRequest(true);
    setInFlightConflict(null);
    try {
      const res = await verifierService.createProofRequest(payload, { force });
      if (res?.success) {
        message.success(
          force
            ? "Verification request sent. The earlier request was replaced."
            : "Verification request sent"
        );
        setIsRequestModalOpen(false);
        requestForm.resetFields();
        setRequestMode("own");
        setRequestedAttributes([]);
        setCustomAttribute("");
        setSelectedCatalogIssuerKey(null);
        setSelectedCatalogSchemaId(null);
        setPredicateEnabled(false);
        setHasRestrictions(false);
        setRestrictionIssuerDid("");
        setForceOverrideInFlight(false);
        setInFlightConflict(null);
        await loadData();
      } else if (isInFlightProofConflict(res) && !force) {
        setInFlightConflict({
          payload,
          message: res?.message,
          data: res?.data,
          note: res?.note,
        });
        message.warning(
          "This person already has a request waiting. Choose Send anyway to replace it."
        );
      } else {
        message.error(res?.message || "The verification request could not be sent");
      }
    } catch (err) {
      const errData = err?.response?.data || err;
      if (isInFlightProofConflict(err) && !force) {
        setInFlightConflict({
          payload,
          message: errData?.message || err?.message,
          data: errData?.data || err?.data,
          note: errData?.note || err?.note,
        });
        message.warning(
          "This person already has a request waiting. Choose Send anyway to replace it."
        );
      } else {
        message.error(describeApiError(err, "The verification request could not be sent"));
      }
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleCreateProofRequest = async (values) => {
    const hasPredicate = predicateEnabled && Boolean(predicateAttr.trim());
    if (requestedAttributes.length === 0 && !hasPredicate) {
      message.warning("Add at least one detail to ask for");
      return;
    }

    const catalogSchema = selectedCatalogSchemaId
      ? catalogSchemas.find((s) => s.schemaId === selectedCatalogSchemaId)
      : null;

    const predicates = hasPredicate
      ? [
          {
            name: predicateAttr.trim(),
            p_type: predicateOp,
            p_value: Number(predicateVal) || 0,
            label: `${predicateAttr} ${predicateOp} ${predicateVal}`,
          },
        ]
      : [];

    if (hasRestrictions && !restrictionIssuerDid.trim()) {
      message.warning("Enter an organization ID address or uncheck the restriction option");
      return;
    }

    const restrictions =
      hasRestrictions && restrictionIssuerDid.trim()
        ? [{ issuer_id: restrictionIssuerDid.trim() }]
        : [];

    const hasTrustAnchor =
      Boolean(catalogSchema?.schemaId || catalogSchema?.credentialDefinitions?.[0]?.credDefId) ||
      restrictions.length > 0;

    const payload = {
      name: values.requestName || "Custom Proof Request",
      connection_id: values.connectionId,
      ...(catalogSchema?.schemaId ? { schema_id: catalogSchema.schemaId } : {}),
      ...(catalogSchema?.credentialDefinitions?.[0]?.credDefId
        ? { cred_def_id: catalogSchema.credentialDefinitions[0].credDefId }
        : {}),
      requested_attributes: requestedAttributes.map((attr) => ({
        name: attr.name,
        label: attr.label || attr.name,
      })),
      requested_predicates: predicates,
      restrictions,
      ...(hasTrustAnchor ? {} : { allow_unrestricted: true }),
      comment: values.comment || "Proof verification requested via Verifier Portal",
      auto_verify: !manualReviewEnabled,
    };

    if (!hasTrustAnchor) {
      Modal.confirm({
        title: "Send an unrestricted proof request?",
        content: "Any issuer may qualify. Some answers may be self-attested. Review their source before accepting them.",
        okText: "Send for manual review",
        onOk: () => dispatchProofRequest({ ...payload, auto_verify: false }, forceOverrideInFlight),
      });
      return;
    }
    await dispatchProofRequest(payload, forceOverrideInFlight);
  };

  const finishReview = (exchangeId, state, reason) => {
    if (selectedRecordForDetails?.presentation_exchange_id !== exchangeId) return;
    detailRequest.current += 1;
    setSelectedRecordForDetails((current) => {
      if (current?.presentation_exchange_id !== exchangeId) return current;
      if (state !== "verified" && !isUnsuccessful(state)) return null;
      return {
        ...dropSharedValues(current),
        state,
        status: state,
        verified: state === "verified" ? "true" : "false",
        rejection_reason: reason,
        completed_at: new Date().toISOString(),
      };
    });
  };

  const handleApproveVerify = async (exchangeId) => {
    const res = await verifierService.verifyPresentation(exchangeId);
    if (!res?.success) {
      message.error(res?.message || "The shared details could not be verified");
      return;
    }
    const state = verificationState(res.data ?? res);
    if (state === "verified") message.success("Proof verified.");
    else if (isUnsuccessful(state)) message.error("The proof was not verified.");
    else message.info("No verification result yet. Check the request status.");
    finishReview(exchangeId, state);
    await loadData();
  };

  const handleRejectPresentation = async (exchangeId) => {
    const reason = prompt("Why are you rejecting this? The person will see your reason.", "The details did not meet our requirements");
    if (reason === null) return;
    try {
      const res = await verifierService.rejectPresentation(exchangeId, reason);
      if (res?.success) {
        message.info(cancellationMessage(res.data));
        finishReview(exchangeId, "rejected", reason);
        await loadData();
      } else {
        message.error(res?.message || "It could not be rejected");
      }
    } catch (err) {
      message.error(describeApiError(err, "It could not be rejected"));
    }
  };

  const handleOpenDetails = async (record) => {
    const request = ++detailRequest.current;
    setSelectedRecordForDetails(record);
    const exId = record.presentation_exchange_id || record.id || record.presExId;
    if (exId) {
      try {
        const res = await verifierApi.getVerificationStatus(exId);
        const detailData = res?.data || res;
        if (detailData && typeof detailData === "object") {
          setSelectedRecordForDetails((prev) => {
            if (!prev || request !== detailRequest.current) return prev;
            const current = prev;
            const computedState = verificationState(detailData);

            const mergedPres = detailData.presentation || current.presentation || {};
            const mergedReqProof =
              detailData.requested_proof ||
              detailData.presentation?.requested_proof ||
              current.requested_proof ||
              current.presentation?.requested_proof ||
              {};

            const currentClaims = current.revealedClaims || current.revealed_attributes || {};
            const detailClaims = detailData.revealedClaims || detailData.revealed_attributes || {};
            const mergedRevealed = { ...currentClaims, ...detailClaims };

            const ledgerIds = extractLedgerIdentifiers({
              ...current,
              ...detailData,
              raw: { ...(current.raw || {}), ...(detailData.raw || detailData || {}) },
              presentation: mergedPres,
              requested_proof: mergedReqProof,
            });

            return {
              ...current,
              ...detailData,
              id: detailData.id || current.id,
              presentation_exchange_id:
                detailData.presExId || detailData.pres_ex_id || current.presentation_exchange_id || exId,
              presentation: mergedPres,
              requested_proof: mergedReqProof,
              raw: { ...(current.raw || {}), ...(detailData.raw || detailData || {}) },
              revealed_attributes: Object.keys(mergedRevealed).length > 0 ? mergedRevealed : current.revealed_attributes,
              revealedClaims: Object.keys(mergedRevealed).length > 0 ? mergedRevealed : current.revealedClaims,
              predicate_results:
                detailData.predicate_results ||
                detailData.predicates ||
                current.predicate_results,
              schema_id: ledgerIds.schemaId,
              schemaId: ledgerIds.schemaId,
              cred_def_id: ledgerIds.credDefId,
              credDefId: ledgerIds.credDefId,
              rev_reg_id: ledgerIds.revRegId,
              revRegId: ledgerIds.revRegId,
              issuer_did: ledgerIds.issuerDid,
              issuerDid: ledgerIds.issuerDid,
              state: computedState,
              status: computedState,
              verified: computedState === "verified" ? "true" : "false",
            };
          });
        }
      } catch (err) {
        console.warn("Could not fetch verification details:", err);
      }

      // The shared values are read live from the verifier agent, and only while they are kept:
      // after the verifier decides, the backend removes them and says so (values_kept: false).
      try {
        if (request !== detailRequest.current) return;
        const claimsRes = await verifierApi.getVerificationClaims(exId);
        const claims = claimsRes?.data || {};
        const revealed = claims.revealed_claims || {};
        const kept = claims.values_kept !== false;
        setSelectedRecordForDetails((prev) => {
          if (!prev || request !== detailRequest.current) return prev;
          return {
            ...prev,
            values_kept: kept,
            shared_detail_names: Object.keys(revealed),
            ...(kept && Object.values(revealed).some((v) => v !== null && v !== undefined)
              ? {
                  revealedClaims: { ...(prev.revealedClaims || {}), ...revealed },
                  revealed_attributes: { ...(prev.revealed_attributes || {}), ...revealed },
                  claims_by_credential: claims.claims_by_credential || prev.claims_by_credential,
                }
              : {}),
          };
        });
      } catch (err) {
        console.warn("Could not fetch the shared values:", err);
      }
    }
  };

  const updateHidden = (ids) => {
    setHiddenIds(ids);
    try {
      if (hiddenKey) sessionStorage.setItem(hiddenKey, JSON.stringify(ids));
    } catch {
      message.info("Hidden requests will reappear when you reload this page.");
    }
  };
  const visibleRequests = presentations.filter((p) => !hiddenIds.includes(p.presentation_exchange_id));

  // Status-derived datasets
  const verifiedCount = presentations.filter(
    (p) => p.state === "verified" || p.verified === "true" || p.verified === true
  ).length;

  const presentationsAwaitingVerification = presentations.filter(
    (p) => p.state === "presentation_received"
  );

  const requestsAwaitingHolder = presentations.filter(
    (p) => p.state === "request_sent"
  );

  const completedPresentations = presentations.filter(
    (p) => p.state === "verified" || p.verified === "true" || p.verified === true
  );

  const failedOrRejectedPresentations = presentations.filter((p) => isUnsuccessful(p.state));

  const handleCopyDID = () => {
    navigator.clipboard.writeText(currentVerifierDID);
    message.success("Digital identity address copied");
  };

  // Helper for human-readable statuses
  const renderStatusBadge = (record) => {
    const state = record.state;
    const isVerified = state === "verified" || record.verified === "true" || record.verified === true;
    const isRejected = state === "abandoned" || state === "rejected" || state === "failed";
    if (state === "not_verified") return <StatusTag tone="bad" label="Not verified" title={record.rejection_reason} />;
    if (isVerified) return <StatusTag tone="ok" label="Verified" />;
    if (state === "presentation_received") return <StatusTag tone="info" label="Details received" />;
    if (state === "request_sent") return <StatusTag tone="warn" label="Waiting for the person" />;
    if (isRejected) return <StatusTag tone="bad" label="Declined or cancelled" title={record.rejection_reason} />;
    return <StatusTag tone="neutral" label={state || "Pending"} />;
  };

  // Top header DID badge
  const didBadgeAction = currentVerifierDID && (
    <div
      onClick={handleCopyDID}
      title="Your organization's digital identity address. Click to copy it."
      className="verifier-topbar-did-badge"
    >
      <SafetyCertificateOutlined style={{ color: "var(--primary-color)" }} />
      <span>ID address: {currentVerifierDID.slice(0, 15)}...</span>
      <CopyOutlined style={{ fontSize: 11, color: "var(--text-muted)" }} />
    </div>
  );

  // Filtered Proof Requests
  const filteredPresentations = visibleRequests.filter((p) => {
    const idStr = p.presentation_exchange_id || p.id || "";
    const holderStr = getHolderDisplayName(p, connections);
    const nameStr = p.name || p.requestName || "";
    const matchesSearch =
      idStr.toLowerCase().includes(searchFilter.toLowerCase()) ||
      holderStr.toLowerCase().includes(searchFilter.toLowerCase()) ||
      nameStr.toLowerCase().includes(searchFilter.toLowerCase());

    if (!matchesSearch) return false;

    if (statusFilter === "awaiting_presentation") return p.state === "request_sent";
    if (statusFilter === "presentation_received") return p.state === "presentation_received";
    if (statusFilter === "verified") return p.state === "verified" || p.verified === "true" || p.verified === true;
    if (statusFilter === "rejected") return isUnsuccessful(p.state);
    return true;
  });

  // Filtered History
  const filteredHistory = presentations
    .filter((p) => p.state === "verified" || p.verified === "true" || isUnsuccessful(p.state))
    .filter((p) => {
      const idStr = p.presentation_exchange_id || p.id || "";
      const holderStr = getHolderDisplayName(p, connections);
      const nameStr = p.name || p.requestName || "";
      const matchesSearch =
        idStr.toLowerCase().includes(historySearch.toLowerCase()) ||
        holderStr.toLowerCase().includes(historySearch.toLowerCase()) ||
        nameStr.toLowerCase().includes(historySearch.toLowerCase());

      if (!matchesSearch) return false;

      if (historyFilter === "verified") return p.state === "verified" || p.verified === "true";
      if (historyFilter === "rejected") return isUnsuccessful(p.state);
      return true;
    });

  // Filtered Connections
  const filteredConnections = connections.filter((c) => {
    const label = c.their_label || "";
    const did = c.their_did || "";
    return (
      label.toLowerCase().includes(connectionSearch.toLowerCase()) ||
      did.toLowerCase().includes(connectionSearch.toLowerCase())
    );
  });

  // Proof Requests Columns
  const proofRequestColumns = [
    {
      title: "Person",
      key: "holder_name",
      width: 220,
      render: (_, record) => {
        const holderName = getHolderDisplayName(record, connections);
        const displayId = record.presentation_exchange_id || record.id;
        return (
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5, color: "var(--text-primary)" }}>
              {holderName}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
              <Tooltip title={`Request ID: ${displayId} (Click to copy)`}>
                <span
                  className="mono-subtext"
                  style={{ cursor: "pointer", fontSize: 11, color: "var(--text-muted)" }}
                  onClick={() => {
                    navigator.clipboard.writeText(displayId);
                    message.success("Reference copied");
                  }}
                >
                  ID: {displayId ? `${displayId.slice(0, 14)}...` : "—"}
                </span>
              </Tooltip>
            </div>
          </div>
        );
      },
    },
    {
      title: "Connection",
      key: "holder",
      width: 200,
      render: (_, record) => {
        const connId = record.connection_id || record.connectionId;
        const conn = connections.find((c) => (c.connection_id || c.id) === connId);
        const connLabel = conn?.their_label || conn?.alias || record.contact_label || record.their_label || "Connected Holder";
        const did = record.holder_did || record.their_did || conn?.their_did;
        return (
          <div>
            <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>{connLabel}</div>
            {did ? (
              <Tooltip title={`Holder DID: ${did}`}>
                <div className="mono-subtext" style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                  {did.slice(0, 16)}...
                </div>
              </Tooltip>
            ) : connId ? (
              <div className="mono-subtext" style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                Conn: {connId.slice(0, 12)}...
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      title: "Request",
      dataIndex: "name",
      key: "name",
      width: 230,
      render: (name, record) => (
        <div>
          <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
            {name || record.requestName || "Credential Verification"}
          </div>
          {record.comment && (
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
              {record.comment.length > 55 ? `${record.comment.slice(0, 55)}...` : record.comment}
            </div>
          )}
        </div>
      ),
    },
    {
      title: "Details asked for",
      key: "claims",
      width: 250,
      render: (_, record) => {
        const presReq =
          record.presentation_request?.indy ||
          record.presentation_request ||
          record.by_format?.pres_request?.indy ||
          record.raw?.by_format?.pres_request?.indy ||
          record.proof_request ||
          {};

        const attrsObj = presReq.requested_attributes || record.presentation_request?.requested_attributes || {};
        const predsObj = presReq.requested_predicates || record.presentation_request?.requested_predicates || {};
        let rawAttrs = Object.values(attrsObj);
        let predList = Object.values(predsObj);

        if (rawAttrs.length === 0 && Array.isArray(record.requestedAttributes) && record.requestedAttributes.length > 0) {
          rawAttrs = record.requestedAttributes;
        }

        if (rawAttrs.length === 0 && record.revealedClaims && Object.keys(record.revealedClaims).length > 0) {
          rawAttrs = Object.keys(record.revealedClaims);
        }

        // Deduplicate and filter out raw variable names in favor of clean asked attribute names
        const cleanAttrTags = getCleanClaimTags(rawAttrs);

        return (
          <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", alignItems: "center" }}>
            {cleanAttrTags.map((tagText, i) => (
              <Tag key={i} style={{ fontSize: 11 }}>
                {tagText}
              </Tag>
            ))}
            {predList.map((pr, i) => (
              <Tag key={`pr-${i}`} style={{ fontSize: 11 }}>
                {pr.label || `${formatClaimLabel(pr.name || pr.attribute)} ${pr.p_type || pr.operator} ${pr.p_value ?? pr.value}`}
              </Tag>
            ))}
            {cleanAttrTags.length === 0 && predList.length === 0 && (
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Details</span>
            )}
          </div>
        );
      },
    },
    {
      title: "Status",
      key: "status",
      width: 170,
      render: (_, record) => renderStatusBadge(record),
    },
    {
      title: "Date",
      dataIndex: "created_at",
      key: "created_at",
      width: 120,
      render: (d, record) => {
        const dateVal = d || record.created_at || record.createdAt || record.verifiedAt;
        return (
          <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {dateVal ? new Date(dateVal).toLocaleDateString() : "—"}
          </span>
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 250,
      align: "right",
      render: (_, record) => {
        const exId = record.presentation_exchange_id || record.id;
        const isReceived = record.state === "presentation_received";

        return (
          <Space size="small" style={{ whiteSpace: "nowrap" }}>
            {isReceived ? (
              <>
                <Button
                  size="small"
                  type="primary"
                  icon={<AuditOutlined />}
                  style={{ background: "var(--primary-color)", borderColor: "var(--primary-color)" }}
                  onClick={() => handleOpenDetails(record)}
                >
                  Review
                </Button>
                <Button
                  size="small"
                  type="primary"
                  icon={<CheckOutlined />}
                  style={{ background: "var(--success-color)", borderColor: "var(--success-color)" }}
                  onClick={() => handleApproveVerify(exId)}
                >
                  Verify
                </Button>
                <Button
                  size="small"
                  danger
                  icon={<StopOutlined />}
                  onClick={() => handleRejectPresentation(exId)}
                >
                  Reject
                </Button>
              </>
            ) : (
              <Button
                size="small"
                type="primary"
                icon={<EyeOutlined />}
                onClick={() => handleOpenDetails(record)}
              >
                View
              </Button>
            )}

            <Popconfirm
              title="Remove this record from your list?"
              description="Hide this request in this tab. The record and verification history are kept."
              onConfirm={() => updateHidden([...hiddenIds, exId])}
              okText="Yes"
              cancelText="No"
            >
              <Button size="small" type="text" danger icon={<DeleteOutlined />} title="Remove from list" aria-label="Remove from list" />
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  // Holder Connections Columns
  const connectionColumns = [
    {
      title: "Person",
      dataIndex: "their_label",
      key: "their_label",
      width: 240,
      render: (label, record) => (
        <div>
          <strong style={{ fontSize: 13.5, color: "var(--text-primary)" }}>
            {label || record.holderName || "Connected Holder"}
          </strong>
          {record.role && (
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              Role: {record.role}
            </div>
          )}
        </div>
      ),
    },
    {
      title: "ID address",
      dataIndex: "their_did",
      key: "their_did",
      width: 280,
      render: (d, record) => {
        const targetDid = d || record.holderDid;
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className="mono-subtext" style={{ whiteSpace: "nowrap" }}>
              {targetDid ? `${targetDid.slice(0, 22)}...` : "—"}
            </span>
            {targetDid && (
              <Tooltip title="Copy ID address">
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined style={{ fontSize: 11 }} />}
                  onClick={() => {
                    navigator.clipboard.writeText(targetDid);
                    message.success("ID address copied");
                  }}
                />
              </Tooltip>
            )}
          </div>
        );
      },
    },
    {
      title: "Status",
      dataIndex: "state",
      key: "state",
      width: 150,
      render: (s) => (
        <Tag color={s === "active" || s === "completed" ? "green" : "gold"} style={{ whiteSpace: "nowrap" }}>
          {s === "active" || s === "completed" ? "Connected" : "Invitation Sent"}
        </Tag>
      ),
    },
    {
      title: "Connected on",
      dataIndex: "created_at",
      key: "created_at",
      width: 140,
      render: (d) => (
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
          {d ? new Date(d).toLocaleDateString() : "Recent"}
        </span>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 160,
      align: "right",
      render: (_, record) => {
        const connId = record.connection_id || record.id;
        const isActive = record.state === "active" || record.state === "completed";
        return (
          <Button
            size="small"
            type="primary"
            icon={<SendOutlined />}
            disabled={!isActive}
            onClick={() => handleOpenCreateRequest(connId)}
            style={{ background: isActive ? "var(--primary-color)" : undefined, borderColor: isActive ? "var(--primary-color)" : undefined }}
          >
            Request verification
          </Button>
        );
      },
    },
  ];

  // Verification History Columns
  const historyColumns = [
    {
      title: "Person",
      key: "holder_name",
      width: 220,
      render: (_, record) => {
        const holderName = getHolderDisplayName(record, connections);
        const displayId = record.presentation_exchange_id || record.id;
        return (
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5, color: "var(--text-primary)" }}>
              {holderName}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
              <Tooltip title={`Exchange ID: ${displayId} (Click to copy)`}>
                <span
                  className="mono-subtext"
                  style={{ cursor: "pointer", fontSize: 11, color: "var(--text-muted)" }}
                  onClick={() => {
                    navigator.clipboard.writeText(displayId);
                    message.success("Reference copied");
                  }}
                >
                  ID: {displayId ? `${displayId.slice(0, 14)}...` : "—"}
                </span>
              </Tooltip>
            </div>
          </div>
        );
      },
    },
    {
      title: "Verification Request",
      dataIndex: "name",
      key: "name",
      width: 240,
      render: (name, record) => {
        const connId = record.connection_id || record.connectionId;
        const conn = connections.find((c) => (c.connection_id || c.id) === connId);
        const connLabel = conn?.their_label || conn?.alias || record.contact_label || record.their_label || "Active Peer";
        return (
          <div>
            <div style={{ fontWeight: 600 }}>{name || record.requestName || "Credential Verification"}</div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
              Connection: {connLabel}
            </div>
          </div>
        );
      },
    },
    {
      title: "Outcome",
      key: "outcome",
      width: 140,
      render: (_, record) => {
        const isVerified = record.state === "verified" || record.verified === "true";
        return isVerified ? <StatusTag tone="ok" label="Verified" /> : renderStatusBadge(record);
      },
    },
    {
      title: "Checks",
      key: "checks",
      width: 240,
      render: (_, record) => {
        const isVerified = record.state === "verified" || record.verified === "true";
        return isVerified ? (
          <span style={{ fontSize: 12, color: "var(--success-text)" }}>
            <CheckCircleOutlined style={{ marginRight: 4 }} /> Proof verified
          </span>
        ) : (
          <span style={{ fontSize: 12, color: "var(--danger-text)" }}>
            <CloseCircleOutlined style={{ marginRight: 4 }} /> {record.rejection_reason || "Declined by the person"}
          </span>
        );
      },
    },
    {
      title: "Completed on",
      dataIndex: "completed_at",
      key: "completed_at",
      width: 150,
      render: (d, record) => {
        const dateVal = d || record.updated_at || record.created_at;
        return (
          <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {dateVal ? new Date(dateVal).toLocaleString() : "—"}
          </span>
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 140,
      align: "right",
      render: (_, record) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => handleOpenDetails(record)}>
          View
        </Button>
      ),
    },
  ];

  const tabTitles = {
    dashboard: pageTitle("verifier", "Overview"),
    "proof-requests": pageTitle("verifier", "Verification requests"),
    history: pageTitle("verifier", "Verification history"),
    connections: pageTitle("verifier", "Connected people"),
  };

  // The ledger endorser is never asked for documents.
  const activeHolderConnections = connections.filter((c) => {
    if (c.is_endorser) return false;
    const state = String(c.state || c.rfc23_state || "").toLowerCase();
    return !state || ["active", "completed"].includes(state);
  });
  const holderConnections = activeHolderConnections.length
    ? activeHolderConnections
    : connections.filter((c) => !c.is_endorser);
  const selectedCatalogSchema =
    catalogSchemas.find((s) => s.schemaId === selectedCatalogSchemaId) || null;

  const selectedIssuerGroup =
    catalogIssuerGroups.find((g) => g.key === selectedCatalogIssuerKey) || null;
  const selectedIssuerSchemas = selectedIssuerGroup?.schemas || [];

  return (
    <DashboardLayout title={tabTitles[activeTab] || PORTAL_NAMES.verifier} role="verifier" actions={didBadgeAction}>
      <div className="verifier-dashboard animate-in">
        {/* ========================================================= */}
        {/* TAB 1: OVERVIEW DASHBOARD                                 */}
        {/* ========================================================= */}
        {activeTab === "dashboard" && (
          <>
            {/* 4 Summary Stat Cards */}
            <div className="kpi-stats-row">
              <StatCard
                title="VERIFIED"
                value={verifiedCount}
                label="Verified proofs"
                accent={{
                  color: "var(--primary-color)",
                  bg: "var(--primary-light)",

                  icon: <SafetyCertificateOutlined />,
                }}
              />
              <StatCard
                title="OPEN REQUESTS"
                value={requestsAwaitingHolder.length}
                label="Waiting for the person"
                accent={{
                  color: "var(--primary-color)",
                  bg: "var(--primary-light)",

                  icon: <ClockCircleOutlined />,
                }}
              />
              <StatCard
                title="ALL REQUESTS"
                value={presentations.length}
                label="Sent so far"
                accent={{
                  color: "var(--primary-color)",
                  bg: "var(--primary-light)",

                  icon: <AuditOutlined />,
                }}
              />
              <StatCard
                title="CONNECTED PEOPLE"
                value={connections.length}
                label="Active connections"
                accent={{
                  color: "var(--primary-color)",
                  bg: "var(--primary-light)",

                  icon: <TeamOutlined />,
                }}
              />
            </div>

            {/* Verifier Identity Bar & Quick Workflow Guide */}
            <div className="verifier-did-banner">
              <div className="verifier-did-banner-left">
                <SafetyCertificateOutlined style={{ color: "var(--primary-color)", fontSize: 20, flexShrink: 0 }} />
                <div className="verifier-did-info">
                  <span className="verifier-did-label">
                    Organization ID address:
                  </span>{" "}
                  <code className="verifier-did-code">{currentVerifierDID || "Unavailable"}</code>
                </div>
              </div>
              <div className="verifier-did-banner-actions">
                <Button size="small" icon={<CopyOutlined />} disabled={!currentVerifierDID} onClick={handleCopyDID}>
                  Copy
                </Button>
                <Button
                  size="small"
                  icon={<QuestionCircleOutlined />}
                  onClick={() => setIsWorkflowModalOpen(true)}
                  style={{ color: "var(--primary-color)", borderColor: "var(--info-border)", background: "var(--primary-light)" }}
                >
                  How verification works
                </Button>
              </div>
            </div>

            {/* VERIFICATION STATUS & PENDING WORK SECTION (Replaces Technical Cards) */}
            <div className="verification-status-section animate-in-d1">
              <div className="verification-status-header">
                <h3>
                  <AuditOutlined style={{ color: "var(--primary-color)" }} /> Verification Status & Pending Attention
                </h3>
                <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                  Where your requests stand
                </span>
              </div>

              <div className="verification-status-grid">
                {/* 1. Presentations Awaiting Verification */}
                <div className={`status-mini-card ${presentationsAwaitingVerification.length > 0 ? "attention" : "muted"}`}>
                  <div className="status-mini-top">
                    <div>
                      <div className="status-mini-title">Ready to check</div>
                      <div className="status-mini-count" style={{ color: presentationsAwaitingVerification.length > 0 ? "var(--primary-color)" : undefined }}>
                        <AnimatedNumber value={presentationsAwaitingVerification.length} />
                      </div>
                    </div>
                    <div className="status-mini-icon" style={{ background: "var(--primary-light)", color: "var(--primary-color)" }}>
                      <EyeOutlined />
                    </div>
                  </div>
                  <div className="status-mini-desc">
                    {presentationsAwaitingVerification.length > 0
                      ? "People have shared their details. Check them now."
                      : "Nothing to check right now."}
                  </div>
                  {presentationsAwaitingVerification.length > 0 && (
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => {
                        setStatusFilter("presentation_received");
                        navigate("/verifier-proof-requests");
                      }}
                      className="status-mini-action"
                    >
                      Review
                    </Button>
                  )}
                </div>

                {/* 2. Requests Awaiting Holder Response */}
                <div className="status-mini-card warning">
                  <div className="status-mini-top">
                    <div>
                      <div className="status-mini-title">Waiting for the person</div>
                      <div className="status-mini-count"><AnimatedNumber value={requestsAwaitingHolder.length} /></div>
                    </div>
                    <div className="status-mini-icon" style={{ background: "var(--warning-bg)", color: "var(--warning-text)" }}>
                      <ClockCircleOutlined />
                    </div>
                  </div>
                  <div className="status-mini-desc">
                    Requests sent that the person has not answered yet.
                  </div>
                  <Button
                    size="small"
                    type="link"
                    style={{ padding: 0, height: "auto" }}
                    onClick={() => {
                      setStatusFilter("awaiting_presentation");
                      navigate("/verifier-proof-requests");
                    }}
                  >
                    View Inquiries <ArrowRightOutlined />
                  </Button>
                </div>

                {/* 3. Recently Completed Verifications */}
                <div className="status-mini-card success">
                  <div className="status-mini-top">
                    <div>
                      <div className="status-mini-title">Verified</div>
                      <div className="status-mini-count"><AnimatedNumber value={completedPresentations.length} /></div>
                    </div>
                    <div className="status-mini-icon" style={{ background: "var(--success-bg)", color: "var(--success-text)" }}>
                      <CheckCircleOutlined />
                    </div>
                  </div>
                  <div className="status-mini-desc">
                    Proofs that passed the requested checks.
                  </div>
                  <Button
                    size="small"
                    type="link"
                    style={{ padding: 0, height: "auto" }}
                    onClick={() => navigate("/verifier-history")}
                  >
                    View History <ArrowRightOutlined />
                  </Button>
                </div>

                {/* 4. Failed or Incomplete Inquiries */}
                <div className="status-mini-card muted">
                  <div className="status-mini-top">
                    <div>
                      <div className="status-mini-title">Not verified or declined</div>
                      <div className="status-mini-count"><AnimatedNumber value={failedOrRejectedPresentations.length} /></div>
                    </div>
                    <div className="status-mini-icon" style={{ background: "var(--surface-2)", color: "var(--text-muted)" }}>
                      <CloseCircleOutlined />
                    </div>
                  </div>
                  <div className="status-mini-desc">
                    Requests you rejected, or the person declined.
                  </div>
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    Listed in verification history
                  </span>
                </div>
              </div>
            </div>

            {/* Verification activity over the last 14 days, from your own records */}
            <div className="content-card animate-in-d2">
              <div className="chart-card-head">
                <h3>Verification requests, last 14 days</h3>
                <span>{presentations.length} in total</span>
              </div>
              <BarChart
                data={countByDay(presentations, 14)}
                height={190}
                label="Verification requests per day"
                valueLabel="requests"
                emptyText="No verification requests in the last 14 days."
              />
            </div>

            {/* Recent Verification Activity */}
            <div className="content-card animate-in-d2">
              <div className="issuance-subtab-toolbar" style={{ borderBottom: "none", paddingBottom: 0, marginBottom: 16 }}>
                <div>
                  <h2 className="issuance-subtab-title" style={{ fontSize: 17 }}>Recent requests</h2>
                  <p className="issuance-subtab-desc">
                    The latest verification requests you sent
                  </p>
                </div>
                <Space>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => handleOpenCreateRequest()}
                    style={{ background: "var(--primary-dark)", borderColor: "var(--primary-color)" }}
                  >
                    New verification request
                  </Button>
                  <Button type="link" onClick={() => navigate("/verifier-proof-requests")} style={{ fontWeight: 600, color: "var(--primary-color)" }}>
                    View All Requests <ArrowRightOutlined />
                  </Button>
                </Space>
              </div>

              <Table
                dataSource={visibleRequests.slice(0, 4)}
                columns={proofRequestColumns}
                rowKey={(r) => r.presentation_exchange_id || r.id}
                loading={loading}
                pagination={false}
                className="issuance-table"
                scroll={{ x: 1000 }}
              />
            </div>
          </>
        )}

        {/* ========================================================= */}
        {/* TAB 2: PROOF REQUESTS & AUDIT LOG                        */}
        {/* ========================================================= */}
        {activeTab === "proof-requests" && (
          <div className="content-card animate-in-d1">
            <div className="issuance-subtab-toolbar">
              <div>
                <h2 className="issuance-subtab-title">Verification requests</h2>
                <p className="issuance-subtab-desc">
                  Ask people to share details from their documents, then check what they share.
                </p>
              </div>
              <Space>
                <Button
                  icon={<FileProtectOutlined />}
                  onClick={() => setIsTemplatesModalOpen(true)}
                >
                  Request templates
                </Button>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => handleOpenCreateRequest()}
                  style={{ background: "var(--primary-dark)", borderColor: "var(--primary-color)" }}
                >
                  New verification request
                </Button>
              </Space>
            </div>

            {hiddenIds.length > 0 && (
              <Button type="link" onClick={() => updateHidden([])}>Show hidden requests</Button>
            )}
            {/* Filter toolbar */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Button
                  size="small"
                  type={statusFilter === "all" ? "primary" : "default"}
                  onClick={() => setStatusFilter("all")}
                >
                  All ({visibleRequests.length})
                </Button>
                <Button
                  size="small"
                  type={statusFilter === "presentation_received" ? "primary" : "default"}
                  onClick={() => setStatusFilter("presentation_received")}
                >
                  Details received ({visibleRequests.filter((p) => p.state === "presentation_received").length})
                </Button>
                <Button
                  size="small"
                  type={statusFilter === "awaiting_presentation" ? "primary" : "default"}
                  onClick={() => setStatusFilter("awaiting_presentation")}
                >
                  Waiting for the person ({visibleRequests.filter((p) => p.state === "request_sent").length})
                </Button>
                <Button
                  size="small"
                  type={statusFilter === "verified" ? "primary" : "default"}
                  onClick={() => setStatusFilter("verified")}
                >
                  Verified ({visibleRequests.filter((p) => p.state === "verified").length})
                </Button>
                <Button
                  size="small"
                  type={statusFilter === "rejected" ? "primary" : "default"}
                  onClick={() => setStatusFilter("rejected")}
                >
                  Not verified or declined ({visibleRequests.filter((p) => isUnsuccessful(p.state)).length})
                </Button>
              </div>

              <Input
                prefix={<SearchOutlined style={{ color: "var(--text-muted)" }} />}
                placeholder="Search by person, request or reference"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="verifier-table-search-input"
                allowClear
              />
            </div>

            <Table
              dataSource={filteredPresentations}
              columns={proofRequestColumns}
              rowKey={(r) => r.presentation_exchange_id || r.id}
              loading={loading}
              pagination={{ pageSize: 8, showTotal: (t) => `Total ${t} proof requests` }}
              className="issuance-table"
              scroll={{ x: 1000 }}
              locale={{
                emptyText: (
                  <Empty
                    description="No verification requests here"
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                  >
                    <Button type="primary" size="small" onClick={() => handleOpenCreateRequest()}>
                      New verification request
                    </Button>
                  </Empty>
                ),
              }}
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 3: VERIFICATION HISTORY                               */}
        {/* ========================================================= */}
        {activeTab === "history" && (
          <div className="content-card animate-in-d1">
            <div className="issuance-subtab-toolbar">
              <div>
                <h2 className="issuance-subtab-title">Verification history</h2>
                <p className="issuance-subtab-desc">
                  Every finished verification and its result.
                </p>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <Button
                  size="small"
                  type={historyFilter === "all" ? "primary" : "default"}
                  onClick={() => setHistoryFilter("all")}
                >
                  All History ({completedPresentations.length + failedOrRejectedPresentations.length})
                </Button>
                <Button
                  size="small"
                  type={historyFilter === "verified" ? "primary" : "default"}
                  onClick={() => setHistoryFilter("verified")}
                >
                  Verified ({completedPresentations.length})
                </Button>
                <Button
                  size="small"
                  type={historyFilter === "rejected" ? "primary" : "default"}
                  onClick={() => setHistoryFilter("rejected")}
                >
                  Not verified or declined ({failedOrRejectedPresentations.length})
                </Button>
              </div>

              <Input
                prefix={<SearchOutlined style={{ color: "var(--text-muted)" }} />}
                placeholder="Search by person, request or reference"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="verifier-table-search-input"
                allowClear
              />
            </div>

            <Table
              dataSource={filteredHistory}
              columns={historyColumns}
              rowKey={(r) => r.presentation_exchange_id || r.id}
              loading={loading}
              pagination={{ pageSize: 8, showTotal: (t) => `Total ${t} history records` }}
              className="issuance-table"
              scroll={{ x: 960 }}
              locale={{
                emptyText: <Empty description="No finished verifications yet" image={Empty.PRESENTED_IMAGE_SIMPLE} />,
              }}
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB 4: HOLDER CONNECTIONS                                 */}
        {/* ========================================================= */}
        {activeTab === "connections" && (
          <div className="content-card animate-in-d1">
            <div className="issuance-subtab-toolbar">
              <div>
                <h2 className="issuance-subtab-title">Connected people</h2>
                <p className="issuance-subtab-desc">
                  People who connected their digital identity wallet to your organization.
                </p>
              </div>
              <Button
                type="primary"
                icon={<LinkOutlined />}
                onClick={() => setIsConnectionModalOpen(true)}
                style={{ background: "var(--primary-dark)", borderColor: "var(--primary-color)" }}
              >
                Manage connections
              </Button>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 16 }}>
              <Input
                prefix={<SearchOutlined style={{ color: "var(--text-muted)" }} />}
                placeholder="Search connected people"
                value={connectionSearch}
                onChange={(e) => setConnectionSearch(e.target.value)}
                className="verifier-table-search-input"
                allowClear
              />
            </div>

            <Table
              dataSource={filteredConnections}
              columns={connectionColumns}
              rowKey={(r) => r.connection_id || r.id}
              loading={loading}
              pagination={false}
              className="issuance-table"
              scroll={{ x: 800 }}
              locale={{
                emptyText: <Empty description="No one is connected yet" image={Empty.PRESENTED_IMAGE_SIMPLE} />,
              }}
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* MODAL 1: CREATE / DISPATCH PROOF REQUEST                  */}
        {/* ========================================================= */}
        <Modal
          title={
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "var(--primary-light)", color: "var(--primary-color)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <ScanOutlined />
              </div>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>New verification request</div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 400 }}>
                  Choose who to ask and which details they should share
                </div>
              </div>
            </div>
          }
          open={isRequestModalOpen}
          onCancel={() => {
            setIsRequestModalOpen(false);
            setInFlightConflict(null);
            setForceOverrideInFlight(false);
          }}
          maskClosable={true}
          keyboard={true}
          footer={null}
          width={760}
          destroyOnHidden
        >
          <Form
            form={requestForm}
            layout="vertical"
            onFinish={handleCreateProofRequest}
            style={{ marginTop: 16 }}
          >
            {/* 1. Recipient Connection */}
            <Form.Item
              name="connectionId"
              label="Send to"
              rules={[{ required: true, message: "Choose a person" }]}
            >
              <Select
                placeholder="Choose a person"
                showSearch
                optionFilterProp="children"
                onChange={() => setInFlightConflict(null)}
              >
                {holderConnections.map((c) => (
                  <Option key={c.connection_id || c.id} value={c.connection_id || c.id}>
                    {c.their_label || c.holderName || "Connected Holder"} {c.role ? `(${c.role})` : ""} — {c.their_did ? `${c.their_did.slice(0, 16)}...` : ""}
                  </Option>
                ))}
              </Select>
            </Form.Item>

            {/* 2. Attribute source: Own Template vs Credential Catalog */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", marginBottom: 6, fontWeight: 600, fontSize: 13 }}>
                Choose details from:
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {[
                  {
                    id: "own",
                    title: "Your own list",
                    desc: "Type the details you want to ask for",
                  },
                  {
                    id: "catalog",
                    title: "Document list",
                    desc: "Pick a document type and choose its details",
                  },
                ].map((opt) => (
                  <div
                    key={opt.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleRequestModeChange(opt.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleRequestModeChange(opt.id);
                      }
                    }}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      border:
                        requestMode === opt.id
                          ? "2px solid var(--primary-color)"
                          : "1px solid var(--border-color)",
                      background:
                        requestMode === opt.id
                          ? "var(--primary-light)"
                          : "var(--surface-2)",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 12.5,
                        color:
                          requestMode === opt.id
                            ? "var(--primary-color)"
                            : "var(--text-primary)",
                      }}
                    >
                      {opt.title}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                      {opt.desc}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 2b. Credential Catalog picker (Side-by-side Issuer & Schema dropdowns) */}
            {requestMode === "catalog" && (
              <div style={{ marginBottom: 16 }}>
                <div className="catalog-browser-header">
                  <div>
                    <label style={{ fontWeight: 600, fontSize: 13, margin: 0 }}>
                      Document list:
                    </label>
                    {!catalogLoading && catalogIssuerGroups.length > 0 && (
                      <span className="catalog-browser-summary">
                        {catalogIssuerGroups.length}{" "}
                        {catalogIssuerGroups.length === 1 ? "organization" : "organizations"} •{" "}
                        {catalogSchemas.length}{" "}
                        {catalogSchemas.length === 1 ? "document type" : "document types"}
                      </span>
                    )}
                  </div>
                  <Button
                    size="small"
                    type="text"
                    icon={<SyncOutlined spin={catalogLoading} />}
                    onClick={() => loadCredentialCatalog(true)}
                  >
                    Refresh
                  </Button>
                </div>

                {catalogError && !catalogLoading && (
                  <Alert
                    type="warning"
                    showIcon
                    message={catalogError}
                    style={{ marginBottom: 10 }}
                  />
                )}

                <div className="catalog-dropdown-grid">
                  <div className="catalog-dropdown-field">
                    <label className="catalog-dropdown-label">
                      1. Select Issuer
                    </label>
                    <Select
                      showSearch
                      allowClear
                      loading={catalogLoading}
                      placeholder={
                        catalogLoading ? "Loading issuers..." : "Choose an issuer"
                      }
                      value={selectedCatalogIssuerKey || undefined}
                      onChange={handleCatalogIssuerChange}
                      optionFilterProp="searchText"
                      notFoundContent={
                        catalogLoading
                          ? "Loading organizations..."
                          : catalogError || "No issuers found"
                      }
                      style={{ width: "100%" }}
                      options={catalogIssuerGroups.map((grp) => ({
                        value: grp.key,
                        searchText: `${grp.issuerName} ${grp.issuerDid} ${grp.issuerDomain}`,
                        label: `${grp.issuerName} (${grp.schemas.length} ${
                          grp.schemas.length === 1 ? "document type" : "document types"
                        })`,
                        grp,
                      }))}
                      optionRender={(option) => {
                        const grp = option.data?.grp;
                        if (!grp) return option.label;
                        return (
                          <div className="catalog-select-option-row">
                            <div className="catalog-select-option-main">
                              <span className="catalog-select-option-title">
                                <BankOutlined style={{ color: "var(--primary-color)", marginRight: 6 }} />
                                {grp.issuerName}
                              </span>
                              {(grp.issuerDid || grp.issuerDomain) && (
                                <span className="catalog-select-option-sub">
                                  {grp.issuerDid || ""}
                                  {grp.issuerDid && grp.issuerDomain ? " • " : ""}
                                  {grp.issuerDomain || ""}
                                </span>
                              )}
                            </div>
                            <Tag color="blue" style={{ marginInlineEnd: 0, flexShrink: 0 }}>
                              {grp.schemas.length}{" "}
                              {grp.schemas.length === 1 ? "document type" : "document types"}
                            </Tag>
                          </div>
                        );
                      }}
                    />
                  </div>

                  <div className="catalog-dropdown-field">
                    <label className="catalog-dropdown-label">
                      2. Select Schema
                    </label>
                    <Select
                      showSearch
                      allowClear
                      disabled={!selectedCatalogIssuerKey}
                      loading={issuerSchemasLoading}
                      placeholder={
                        !selectedCatalogIssuerKey
                          ? "Choose an organization first"
                          : issuerSchemasLoading
                          ? "Loading document types..."
                          : selectedIssuerSchemas.length === 0
                          ? "No document types available"
                          : "Choose a document type"
                      }
                      value={selectedCatalogSchemaId || undefined}
                      onChange={handleCatalogSchemaChange}
                      optionFilterProp="searchText"
                      notFoundContent={
                        !selectedCatalogIssuerKey
                          ? "Choose an organization first"
                          : issuerSchemasLoading
                          ? "Loading document types..."
                          : "This organization has no document types yet"
                      }
                      style={{ width: "100%" }}
                      options={selectedIssuerSchemas.map((schema) => ({
                        value: schema.schemaId,
                        searchText: `${schema.schemaName} v${schema.version} ${schema.schemaId} ${schema.attributes.join(
                          " "
                        )}`,
                        label: `${schema.schemaName} (v${schema.version}) — ${
                          schema.attributes.length
                        } ${schema.attributes.length === 1 ? "detail" : "details"}`,
                        schema,
                      }))}
                      optionRender={(option) => {
                        const schema = option.data?.schema;
                        if (!schema) return option.label;
                        const attrPreview =
                          schema.attributes.length > 0
                            ? schema.attributes.slice(0, 4).join(", ") +
                              (schema.attributes.length > 4
                                ? ` +${schema.attributes.length - 4} more`
                                : "")
                            : "No details listed";
                        return (
                          <div className="catalog-select-option-row">
                            <div className="catalog-select-option-main">
                              <span className="catalog-select-option-title">
                                {schema.schemaName}
                                <Tag style={{ marginLeft: 6, marginInlineEnd: 0, fontSize: 11 }}>
                                  v{schema.version}
                                </Tag>
                              </span>
                              <span className="catalog-select-option-sub">
                                {attrPreview}
                              </span>
                            </div>
                            <Tag style={{ marginInlineEnd: 0, flexShrink: 0 }}>
                              {schema.attributes.length}{" "}
                              {schema.attributes.length === 1 ? "detail" : "details"}
                            </Tag>
                          </div>
                        );
                      }}
                    />
                  </div>
                </div>

                {selectedCatalogSchema && (
                  <div
                    style={{
                      marginTop: 10,
                      border: "1px solid var(--info-border)",
                      background: "var(--surface-hover)",
                      borderRadius: 8,
                      padding: 14,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        marginBottom: 8,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>
                          {selectedCatalogSchema.schemaName}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          v{selectedCatalogSchema.version}
                          {selectedCatalogSchema.issuerName
                            ? ` • ${selectedCatalogSchema.issuerName}`
                            : ""}
                        </div>
                      </div>
                      <Space size="small">
                        <Button
                          size="small"
                          type="link"
                          style={{ padding: 0 }}
                          onClick={selectAllCatalogAttributes}
                        >
                          Select all
                        </Button>
                        <Button
                          size="small"
                          type="link"
                          style={{ padding: 0 }}
                          onClick={clearCatalogAttributes}
                        >
                          Clear
                        </Button>
                        <Button
                          size="small"
                          type="link"
                          danger
                          style={{ padding: 0 }}
                          onClick={() => handleCatalogSchemaChange(null)}
                        >
                          Unselect
                        </Button>
                      </Space>
                    </div>

                    {selectedCatalogSchema.credentialDefinitions?.[0]?.credDefId && (
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--text-muted)",
                          marginBottom: 10,
                          wordBreak: "break-all",
                        }}
                      >
                        Cred Def: {selectedCatalogSchema.credentialDefinitions[0].credDefId}
                      </div>
                    )}

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
                        gap: 6,
                      }}
                    >
                      {selectedCatalogSchema.attributes.map((attr) => (
                        <Checkbox
                          key={attr}
                          checked={hasRequestedAttribute(attr)}
                          onChange={() => toggleCatalogAttribute(attr)}
                        >
                          <span style={{ fontSize: 12.5 }}>{attr}</span>
                        </Checkbox>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. Requested Attributes to Reveal */}
            <div style={{ background: "var(--surface-2, var(--surface-hover))", border: "1px solid var(--border-color, var(--border-color))", padding: 14, borderRadius: 8, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8, flexWrap: "wrap" }}>
                <label style={{ fontWeight: 600, fontSize: 13, margin: 0 }}>
                  Details to ask for:
                </label>
                <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                  {requestedAttributes.length} selected
                </Tag>
              </div>

              <Space.Compact style={{ width: "100%", marginBottom: 12 }}>
                <Input
                  placeholder="Add a detail, e.g. full_name"
                  value={customAttribute}
                  onChange={(e) => setCustomAttribute(e.target.value)}
                  onPressEnter={(e) => {
                    e.preventDefault();
                    handleAddCustomAttribute();
                  }}
                  allowClear
                />
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={handleAddCustomAttribute}
                >
                  Add
                </Button>
              </Space.Compact>

              {requestedAttributes.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "6px 0" }}>
                  No details chosen yet. Type your own or pick them from the document list.
                </div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {requestedAttributes.map((attr) => (
                    <Tag
                      key={attr.name}
                      closable
                      color={attr.source === "catalog" ? "blue" : "default"}
                      onClose={() => removeRequestedAttribute(attr.name)}
                      style={{ marginInlineEnd: 0 }}
                    >
                      {attr.label || attr.name}
                    </Tag>
                  ))}
                </div>
              )}
            </div>

            {/* 4. Title & Purpose */}
            <Form.Item
              name="requestName"
              label="Request title"
              rules={[{ required: true, message: "Enter a title" }]}
            >
              <Input placeholder="e.g. Age check, Degree check" />
            </Form.Item>

            <Form.Item name="comment" label="Why you are asking (the person sees this)">
              <Input.TextArea
                rows={2}
                placeholder="e.g. To confirm your degree for the job application"
              />
            </Form.Item>

            {/* 5. Zero-Knowledge Predicates */}
            <div
              style={{
                background: predicateEnabled ? "var(--success-bg)" : "var(--surface-2, #f8fafc)",
                border: predicateEnabled ? "1px solid var(--success-color)" : "1px solid var(--border-color)",
                borderRadius: 8,
                padding: 14,
                marginBottom: 16,
                transition: "all 0.2s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong style={{ fontSize: 13, color: predicateEnabled ? "var(--success-color)" : "var(--text-primary)" }}>
                    Check a number without seeing it
                  </strong>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    For example, confirm age is at least 18 without learning the date of birth
                  </div>
                </div>
                <Switch checked={predicateEnabled} onChange={setPredicateEnabled} />
              </div>

              {predicateEnabled && (
                <div style={{ display: "flex", gap: 10, marginTop: 12, alignItems: "center" }}>
                  <Input
                    placeholder="Detail"
                    value={predicateAttr}
                    onChange={(e) => setPredicateAttr(e.target.value)}
                    style={{ width: "40%" }}
                  />
                  <Select value={predicateOp} onChange={setPredicateOp} style={{ width: "25%" }}>
                    <Option value=">=">&gt;= (At least)</Option>
                    <Option value=">">&gt; (Greater than)</Option>
                    <Option value="<=">&lt;= (At most)</Option>
                    <Option value="<">&lt; (Less than)</Option>
                  </Select>
                  <Input
                    placeholder="Value"
                    value={predicateVal}
                    onChange={(e) => setPredicateVal(e.target.value)}
                    style={{ width: "35%" }}
                  />
                </div>
              )}
            </div>

            {/* 6. Issuer Restrictions (Optional) */}
            <div style={{ marginBottom: 16 }}>
              <Checkbox checked={hasRestrictions} onChange={(e) => setHasRestrictions(e.target.checked)}>
                <span style={{ fontSize: 12.5 }}>Only accept documents from one organization (optional)</span>
              </Checkbox>
              {hasRestrictions && (
                <div style={{ marginTop: 8 }}>
                  <Input
                    placeholder="Organization ID address"
                    value={restrictionIssuerDid}
                    onChange={(e) => setRestrictionIssuerDid(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* 7. Verification Review Policy */}
            <div
              style={{
                background: manualReviewEnabled ? "var(--primary-light)" : "var(--surface-2, #f8fafc)",
                border: manualReviewEnabled ? "1px solid var(--primary-color)" : "1px solid var(--border-color)",
                borderRadius: 8,
                padding: 14,
                marginBottom: 16,
                transition: "all 0.2s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong style={{ fontSize: 13, color: manualReviewEnabled ? "var(--primary-color)" : "var(--text-primary)" }}>
                    Check details myself before verifying
                  </strong>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {manualReviewEnabled
                      ? "Shared details wait under 'Details received' until you check and verify them."
                      : "Shared details are verified automatically as soon as the person shares them."}
                  </div>
                </div>
                <Switch checked={manualReviewEnabled} onChange={setManualReviewEnabled} />
              </div>
            </div>



            {/* 8. Override Pending Proof Request (?force=true) */}
            <div
              style={{
                background: forceOverrideInFlight ? "var(--warning-bg)" : "var(--surface-2, #f8fafc)",
                border: forceOverrideInFlight ? "1px solid var(--warning-color)" : "1px solid var(--border-color)",
                borderRadius: 8,
                padding: 14,
                marginBottom: 16,
                transition: "all 0.2s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <div>
                  <strong style={{ fontSize: 13, color: forceOverrideInFlight ? "var(--warning-color)" : "var(--text-primary)" }}>
                    Replace a waiting request
                  </strong>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    Send this even if the person has not answered an earlier request.
                  </div>
                </div>
                <Switch
                  checked={forceOverrideInFlight}
                  onChange={(checked) => {
                    setForceOverrideInFlight(checked);
                    if (checked) setInFlightConflict(null);
                  }}
                />
              </div>
            </div>

            {inFlightConflict && (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 16, borderRadius: 8 }}
                message="This person already has a request waiting"
                description={
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <span>
                      {inFlightConflict.message || "They have not answered your earlier request yet."}
                    </span>
                    {inFlightConflict.data && (
                      <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                        {inFlightConflict.data.state && (
                          <span>
                            State: <strong>{inFlightConflict.data.state}</strong>
                          </span>
                        )}
                        {inFlightConflict.data.created_at && (
                          <span>
                            {" "}• Created: <strong>{new Date(inFlightConflict.data.created_at).toLocaleString()}</strong>
                          </span>
                        )}
                        {inFlightConflict.data.pres_ex_id && (
                          <div style={{ marginTop: 2, fontFamily: "var(--font-mono)", fontSize: 11 }}>
                            Exchange ID: {inFlightConflict.data.pres_ex_id}
                          </div>
                        )}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                      <Button
                        type="primary"
                        size="small"
                        loading={submittingRequest}
                        onClick={() => dispatchProofRequest(inFlightConflict.payload, true)}
                        style={{ background: "var(--warning-color)", borderColor: "var(--warning-color)" }}
                      >
                        Override &amp; Send Anyway (?force=true)
                      </Button>
                      <Button size="small" onClick={() => setInFlightConflict(null)}>
                        Dismiss
                      </Button>
                    </div>
                  </div>
                }
              />
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button
                onClick={() => {
                  setIsRequestModalOpen(false);
                  setInFlightConflict(null);
                  setForceOverrideInFlight(false);
                }}
              >
                Close
              </Button>
              <Button
                type="primary"
                htmlType="submit"
                loading={submittingRequest}
                icon={<SendOutlined />}
                style={{ background: "var(--primary-dark)", borderColor: "var(--primary-color)" }}
              >
                Send request
              </Button>
            </div>
          </Form>
        </Modal>

        {/* ========================================================= */}
        {/* MODAL 2: VERIFICATION DETAILS & RESULTS                   */}
        {/* ========================================================= */}
        <Modal
          title={
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 34, height: 34, borderRadius: 8, background: "var(--primary-light)", color: "var(--primary-color)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <FileProtectOutlined style={{ fontSize: 18 }} />
              </div>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {selectedRecordForDetails?.name || "Verification Record Details"}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 400 }}>
                  Exchange ID: <span className="mono-subtext">{selectedRecordForDetails?.presentation_exchange_id || selectedRecordForDetails?.id}</span>
                </div>
              </div>
            </div>
          }
          open={Boolean(selectedRecordForDetails)}
          onCancel={() => {
            setSelectedRecordForDetails(null);
          }}
          maskClosable={true}
          keyboard={true}
          destroyOnHidden
          footer={
            !selectedRecordForDetails
              ? null
              : [
                selectedRecordForDetails.state === "presentation_received" && (
                  <Button
                    key="verify"
                    type="primary"
                    icon={<CheckOutlined />}
                    style={{ background: "var(--success-color)", borderColor: "var(--success-color)" }}
                    onClick={() => {
                      handleApproveVerify(selectedRecordForDetails?.presentation_exchange_id || selectedRecordForDetails?.id);
                    }}
                  >
                    Verify
                  </Button>
                ),
                selectedRecordForDetails.state === "presentation_received" && (
                  <Button
                    key="reject"
                    danger
                    icon={<StopOutlined />}
                    onClick={() => {
                      handleRejectPresentation(selectedRecordForDetails?.presentation_exchange_id || selectedRecordForDetails?.id);
                    }}
                  >
                    Reject
                  </Button>
                ),
                <Button
                  key="close"
                  type="default"
                  onClick={(e) => {
                    e?.stopPropagation?.();
                    e?.preventDefault?.();
                    setSelectedRecordForDetails(null);
                  }}
                >
                  Close
                </Button>,
              ].filter(Boolean)
          }
          width={700}
        >
          {selectedRecordForDetails && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {/* Where this verification stands, then the result once it is final */}
              {(() => {
                const state = selectedRecordForDetails.state;
                const isVerified = state === "verified" || selectedRecordForDetails.verified === "true";
                const isReceived = state === "presentation_received" || state === "not_verified";
                const isRejected = isUnsuccessful(state);
                const current = isVerified ? 3 : isReceived ? 2 : 1;
                const outcome = isVerified ? "success" : isRejected ? "failed" : "pending";
                return (
                  <div className="verif-detail-progress">
                    <VerificationProgress
                      current={current}
                      outcome={outcome}
                      steps={[
                        { key: "sent", label: "Request sent" },
                        { key: "shared", label: "Details shared", hint: isReceived || isVerified ? "Received" : isRejected ? "Not shared" : "Waiting for the person" },
                        { key: "checked", label: "Checked", hint: isVerified ? "Passed" : isRejected ? "Stopped" : isReceived ? "Your turn" : "" },
                        { key: "result", label: "Result" },
                      ]}
                    />
                    {outcome !== "pending" && (
                      <div className={`verif-result verif-result--${outcome}`} role="status">
                        <ResultMark verified={outcome === "success"} size={44} />
                        <div>
                          <div className="verif-result-title">
                            {isVerified ? "Verified" : state === "not_verified" ? "Not verified" : "Declined or cancelled"}
                          </div>
                          <div className="verif-result-text">
                            {isVerified
                              ? "The proof passed the requested checks. Self-attested answers are not verified by an issuer."
                              : selectedRecordForDetails.rejection_reason || "This verification did not finish."}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {selectedRecordForDetails.state === "presentation_received" && (
                <Alert
                  type="info"
                  showIcon
                  icon={<AuditOutlined style={{ fontSize: 18, color: "var(--primary-color)" }} />}
                  message={<strong style={{ fontSize: 13.5 }}>Details shared for you to check</strong>}
                  description="The person shared the details below. Check them, then choose Verify to check the proof, or Reject."
                  style={{ background: "var(--primary-light)", borderColor: "var(--info-border)" }}
                />
              )}

              {/* Summary Metadata */}
              <Descriptions bordered size="small" column={2} style={{ borderRadius: 8 }}>
                <Descriptions.Item label="Person" span={2}>
                  <strong style={{ fontSize: 13.5 }}>{getHolderDisplayName(selectedRecordForDetails, connections)}</strong>
                  {selectedRecordForDetails.presentation_exchange_id && (
                    <span className="mono-subtext" style={{ marginLeft: 10 }}>
                      (ID: {selectedRecordForDetails.presentation_exchange_id})
                    </span>
                  )}
                  {selectedRecordForDetails.holder_did && (
                    <div
                      className="mono-subtext"
                      title={selectedRecordForDetails.holder_did}
                      style={{
                        fontSize: 11,
                        color: "var(--text-muted)",
                        marginTop: 2,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      ID address: {selectedRecordForDetails.holder_did}
                    </div>
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="Status">
                  {renderStatusBadge(selectedRecordForDetails)}
                </Descriptions.Item>
                <Descriptions.Item label="Sent on">
                  {selectedRecordForDetails.created_at ? new Date(selectedRecordForDetails.created_at).toLocaleString() : "—"}
                </Descriptions.Item>
                {selectedRecordForDetails.completed_at && (
                  <Descriptions.Item label="Completed on" span={2}>
                    {new Date(selectedRecordForDetails.completed_at).toLocaleString()}
                  </Descriptions.Item>
                )}
                {selectedRecordForDetails.comment && (
                  <Descriptions.Item label="Reason" span={2}>
                    {selectedRecordForDetails.comment}
                  </Descriptions.Item>
                )}
              </Descriptions>

              {/* Disclosed & Verified Claims */}
              {(() => {
                const disclosedAttrs = getDisclosedAttributes(selectedRecordForDetails);
                return (
                  <Card
                    size="small"
                    title={
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>Disclosed Credential Attributes {disclosedAttrs.length > 0 ? `(${disclosedAttrs.length})` : ""}</span>
                        <span style={{ fontSize: 11, fontWeight: 400, color: "var(--text-muted)" }}>
                          Only the requested details were shared
                        </span>
                      </div>
                    }
                  >
                    {hasSeveralCredentials(selectedRecordForDetails) ? (
                      <ClaimsByCredential record={selectedRecordForDetails} />
                    ) : disclosedAttrs.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {disclosedAttrs.map((item) => (
                          <div
                            key={item.label}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              padding: "8px 12px",
                              background: "var(--surface-2, var(--surface-hover))",
                              borderRadius: 6,
                              border: "1px solid var(--border-color, var(--border-color))",
                            }}
                          >
                            <span style={{ fontWeight: 600, fontSize: 13, color: "var(--text-primary)" }}>
                              {item.label}
                            </span>
                            <Tag style={{ fontSize: 12.5, padding: "2px 10px", margin: 0, fontWeight: 500 }}>
                              {item.value}
                            </Tag>
                          </div>
                        ))}
                      </div>
                    ) : selectedRecordForDetails.values_kept === false ? (
                      <div style={{ padding: "12px 0", color: "var(--text-secondary)", fontSize: 13 }}>
                        <InfoCircleOutlined style={{ marginRight: 6, color: "var(--primary-color)" }} />
                        Values are not kept after verification. Only which details were shared is saved.
                        {selectedRecordForDetails.shared_detail_names?.length > 0 && (
                          <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {selectedRecordForDetails.shared_detail_names.map((n) => (
                              <Tag key={n} style={{ margin: 0 }}>{n}</Tag>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ padding: "12px 0", color: "var(--text-secondary)", fontSize: 13 }}>
                        <InfoCircleOutlined style={{ marginRight: 6, color: "var(--primary-color)" }} />
                        {selectedRecordForDetails.state === "request_sent"
                          ? "Waiting for the person. The details appear here once they share them."
                          : "No details were shown. Some checks can be confirmed without showing the value."}
                      </div>
                    )}
                  </Card>
                );
              })()}

              {/* Unrevealed / Withheld Attributes (proven without revealing values) */}
              {(() => {
                const unrevealed =
                  selectedRecordForDetails.unrevealed_attributes ||
                  selectedRecordForDetails.unrevealedAttributes ||
                  [];
                if (!Array.isArray(unrevealed) || unrevealed.length === 0) return null;
                return (
                  <Card
                    size="small"
                    title={
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>Not shared (withheld) ({unrevealed.length})</span>
                        <span style={{ fontSize: 11, fontWeight: 400, color: "var(--text-muted)" }}>
                          Proven from the credential without revealing its value
                        </span>
                      </div>
                    }
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {unrevealed.map((attr) => (
                        <Tag key={attr} color="default" style={{ margin: 0 }}>
                          {formatClaimLabel(attr)} — Not shared
                        </Tag>
                      ))}
                    </div>
                  </Card>
                );
              })()}

              {/* Predicate Proofs */}
              {(() => {
                const preds = getPredicateResults(selectedRecordForDetails);
                if (!preds || preds.length === 0) return null;
                return (
                  <Card size="small" title="Checks done without showing the value">
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {preds.map((pred) => (
                        <div
                          key={pred.name}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "8px 12px",
                            background: "var(--surface-2)",
                            borderRadius: 6,
                            border: "1px solid var(--border-color)",
                          }}
                        >
                          <div>
                            <strong style={{ fontSize: 13, color: "var(--text-primary)" }}>{pred.name}</strong>
                            <div style={{ fontSize: 11.5, color: "var(--text-primary)" }}>
                              Condition: {pred.condition}
                            </div>
                          </div>
                          {selectedRecordForDetails.state === "verified" && pred.satisfied
                            ? <Tag color="green" icon={<CheckCircleOutlined />}>Met</Tag>
                            : <Tag>Not confirmed</Tag>}
                        </div>
                      ))}
                    </div>
                  </Card>
                );
              })()}

              {/* Advanced Technical Details Collapsible */}
              {(() => {
                const ledgerIds = extractLedgerIdentifiers(selectedRecordForDetails);
                const exId = selectedRecordForDetails.presentation_exchange_id || selectedRecordForDetails.id;

                return (
                  <Collapse
                    ghost
                    size="small"
                    items={[
                      {
                        key: "advanced",
                        label: (
                          <span style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 500 }}>
                            Technical details
                          </span>
                        ),
                        children: (
                          <div style={{ background: "var(--surface-2, var(--surface-hover))", padding: "12px 16px", borderRadius: 8, fontSize: 12, border: "1px solid var(--border-color, var(--border-color))" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                                <span style={{ color: "var(--text-muted)", fontSize: 11, textTransform: "uppercase", fontWeight: 600 }}>Schema ID:</span>
                                {ledgerIds.schemaId ? (
                                  <Space>
                                    <code style={{ fontSize: 11, wordBreak: "break-all" }}>{ledgerIds.schemaId}</code>
                                    <Button
                                      type="text"
                                      size="small"
                                      icon={<CopyOutlined />}
                                      onClick={() => {
                                        navigator.clipboard.writeText(ledgerIds.schemaId);
                                        message.success("Copied");
                                      }}
                                    />
                                  </Space>
                                ) : (
                                  <span style={{ color: "var(--text-muted)", fontSize: 11 }}>Not supplied</span>
                                )}
                              </div>

                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                                <span style={{ color: "var(--text-muted)", fontSize: 11, textTransform: "uppercase", fontWeight: 600 }}>Cred Def ID:</span>
                                {ledgerIds.credDefId ? (
                                  <Space>
                                    <code style={{ fontSize: 11, wordBreak: "break-all" }}>{ledgerIds.credDefId}</code>
                                    <Button
                                      type="text"
                                      size="small"
                                      icon={<CopyOutlined />}
                                      onClick={() => {
                                        navigator.clipboard.writeText(ledgerIds.credDefId);
                                        message.success("Copied");
                                      }}
                                    />
                                  </Space>
                                ) : (
                                  <span style={{ color: "var(--text-muted)", fontSize: 11 }}>Not supplied</span>
                                )}
                              </div>

                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                                <span style={{ color: "var(--text-muted)", fontSize: 11, textTransform: "uppercase", fontWeight: 600 }}>Issuer DID:</span>
                                {ledgerIds.issuerDid ? (
                                  <Space>
                                    <code style={{ fontSize: 11, wordBreak: "break-all" }}>{ledgerIds.issuerDid}</code>
                                    <Button
                                      type="text"
                                      size="small"
                                      icon={<CopyOutlined />}
                                      onClick={() => {
                                        navigator.clipboard.writeText(ledgerIds.issuerDid);
                                        message.success("Copied");
                                      }}
                                    />
                                  </Space>
                                ) : (
                                  <span style={{ color: "var(--text-muted)", fontSize: 11 }}>Not known yet</span>
                                )}
                              </div>

                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                                <span style={{ color: "var(--text-muted)", fontSize: 11, textTransform: "uppercase", fontWeight: 600 }}>Rev Reg ID:</span>
                                {ledgerIds.revRegId ? (
                                  <Space>
                                    <code style={{ fontSize: 11, wordBreak: "break-all" }}>{ledgerIds.revRegId}</code>
                                    <Button
                                      type="text"
                                      size="small"
                                      icon={<CopyOutlined />}
                                      onClick={() => {
                                        navigator.clipboard.writeText(ledgerIds.revRegId);
                                        message.success("Copied");
                                      }}
                                    />
                                  </Space>
                                ) : (
                                  <span style={{ color: "var(--text-muted)", fontSize: 11 }}>Not supplied</span>
                                )}
                              </div>

                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4, borderTop: "1px dashed var(--border-color, var(--border-color))", flexWrap: "wrap", gap: 6 }}>
                                <span style={{ color: "var(--text-muted)", fontSize: 11, textTransform: "uppercase", fontWeight: 600 }}>Exchange Record:</span>
                                <Space>
                                  <code style={{ fontSize: 11, color: "var(--text-secondary)", wordBreak: "break-all" }}>{exId}</code>
                                  <Button
                                    type="text"
                                    size="small"
                                    icon={<CopyOutlined />}
                                    onClick={() => {
                                      navigator.clipboard.writeText(exId);
                                      message.success("Copied");
                                    }}
                                  />
                                </Space>
                              </div>
                            </div>
                          </div>
                        ),
                      },
                    ]}
                  />
                );
              })()}
            </div>
          )}
        </Modal>

        {/* ========================================================= */}
        {/* MODAL 3: HOW VERIFICATION WORKS GUIDELINES                */}
        {/* ========================================================= */}
        <Modal
          title={
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <QuestionCircleOutlined style={{ color: "var(--primary-color)" }} />
              <span>How verification works</span>
            </div>
          }
          open={isWorkflowModalOpen}
          onCancel={() => setIsWorkflowModalOpen(false)}
          onOk={() => setIsWorkflowModalOpen(false)}
          okText="Got it"
          cancelButtonProps={{ style: { display: "none" } }}
          destroyOnHidden
          maskClosable={true}
          keyboard={true}
          width={640}
          footer={[
            <Button
              key="workflow-got-it-btn"
              type="primary"
              onClick={(e) => {
                e?.stopPropagation?.();
                e?.preventDefault?.();
                setIsWorkflowModalOpen(false);
              }}
              style={{ minWidth: 90 }}
            >
              Got it
            </Button>,
          ]}
        >
          <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 8 }}>
            You can confirm a person's details are genuine without seeing more than you need, and without contacting the organization that issued them.
          </p>

          <div className="workflow-modal-steps">
            <div className="workflow-step-card">
              <div className="workflow-step-badge">1</div>
              <div className="workflow-step-body">
                <h4>Choose what to ask for</h4>
                <p>Pick the details you need. You can also check a number without seeing it, such as age 18 or over without the date of birth.</p>
              </div>
            </div>

            <div className="workflow-step-card">
              <div className="workflow-step-badge">2</div>
              <div className="workflow-step-body">
                <h4>Send the request</h4>
                <p>The request goes securely to the person's digital identity wallet.</p>
              </div>
            </div>

            <div className="workflow-step-card">
              <div className="workflow-step-badge">3</div>
              <div className="workflow-step-body">
                <h4>The person shares</h4>
                <p>They agree to share only the details you asked for. The rest of their document stays private.</p>
              </div>
            </div>

            <div className="workflow-step-card">
              <div className="workflow-step-badge">4</div>
              <div className="workflow-step-body">
                <h4>Check it is genuine</h4>
                <p>The portal checks the proof against the request. Revocation is checked when required by the request.</p>
              </div>
            </div>

            <div className="workflow-step-card">
              <div className="workflow-step-badge">5</div>
              <div className="workflow-step-body">
                <h4>Record the result</h4>
                <p>The result is saved in your verification history.</p>
              </div>
            </div>
          </div>
        </Modal>

        {/* ========================================================= */}
        {/* MODAL 4: CONNECTION MANAGER                               */}
        {/* ========================================================= */}
        <ConnectionModal
          open={isConnectionModalOpen}
          visible={isConnectionModalOpen}
          onClose={() => {
            setIsConnectionModalOpen(false);
            loadData();
          }}
          connections={connections}
          onChanged={loadData}
          onCreateInvitation={verifierService.createInvitation}
          onReceiveInvitation={verifierService.receiveInvitation}
          role="verifier"
        />

        {/* ========================================================= */}
        {/* MODAL 5: PROOF TEMPLATES MANAGER                          */}
        {/* ========================================================= */}
        <ProofTemplatesModal
          open={isTemplatesModalOpen}
          visible={isTemplatesModalOpen}
          onClose={() => setIsTemplatesModalOpen(false)}
          connections={connections}
          onRequestSent={loadData}
          catalogSchemas={catalogSchemas}
          catalogLoading={catalogLoading}
        />
      </div>
    </DashboardLayout>
  );
};

export default VerifierDashboard;
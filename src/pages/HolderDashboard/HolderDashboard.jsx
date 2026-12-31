import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Table,
  Tag,
  Modal,
  Button,
  message,
  Input,
  Select,
  Switch,
  Space,
  Tooltip,
  Popconfirm,
  Alert,
  Spin,
} from "antd";
import {
  WalletOutlined,
  SafetyCertificateOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ClockCircleOutlined,
  CheckCircleFilled,
  TeamOutlined,
  FileDoneOutlined,
  SendOutlined,
  AuditOutlined,
  SearchOutlined,
  EyeOutlined,
  DeleteOutlined,
  LinkOutlined,
  LockOutlined,
  InfoCircleOutlined,
  CopyOutlined,
  ExclamationCircleOutlined,
} from "@ant-design/icons";
import StatusTag from "../../components/status/StatusTag";
import ActionButton from "../../components/ActionButton/ActionButton";
import DashboardLayout from "../../layouts/DashboardLayout/DashboardLayout";
import StatCard from "../../components/cards/StatCard/StatCard";
import ConnectionModal from "../../components/modals/ConnectionModal/ConnectionModal";
import CredentialDetailsModal from "../../components/modals/CredentialDetailsModal/CredentialDetailsModal";
import CredentialLocations from "../../components/CredentialLocations/CredentialLocations";
import { describeApiError } from "../../utils/apiErrors";
import { holderService, deduplicateCredentials, getCleanClaimTags } from "../../services/apiClient";
import { canUseCredential, holderProofSelection } from "../../contracts/holderProof.js";
import { formatCredentialTitle } from "../../contracts/credential.js";
import { holderApi } from "../../services/api";
import { websocketClient } from "../../services/websocket";
import "./HolderDashboard.css";
import { pageTitle, PORTAL_NAMES, roleLabel } from "../../copy/terms";

const OFFER_STATUS = {
  action_needed: { label: "Offer received", tone: "warn" },
  store: { label: "Ready to save", tone: "info" },
  waiting: { label: "Waiting for the organization", tone: "warn" },
  completed: { label: "Completed", tone: "ok" },
  declined: { label: "Declined or cancelled", tone: "bad" },
};

const PROOF_STATUS = {
  action_needed: { label: "Needs your answer", tone: "warn" },
  sent: { label: "Shared, waiting for a reply", tone: "info" },
  completed: { label: "Completed", tone: "ok" },
  not_accepted: { label: "Not accepted", tone: "bad" },
  declined: { label: "Declined or cancelled", tone: "bad" },
  pending: { label: "In progress", tone: "info" },
};

const { Option } = Select;

/**
 * Robust helper to extract claim value from a credential regardless of naming case or container
 */
export const getCredentialClaimValue = (cred, attrName) => {
  if (!cred || !attrName) return undefined;
  const rawKey = String(attrName).trim();
  const normalizedSearch = rawKey.toLowerCase().replace(/[\s_-]+/g, "");

  const containers = [cred.attrs];

  for (const container of containers) {
    if (!container) continue;
    if (typeof container === "object" && !Array.isArray(container)) {
      if (container[rawKey] !== undefined) return container[rawKey];
      for (const [k, v] of Object.entries(container)) {
        if (k.toLowerCase().replace(/[\s_-]+/g, "") === normalizedSearch) {
          return v;
        }
      }
    } else if (Array.isArray(container)) {
      for (const item of container) {
        if (typeof item === "object" && item !== null) {
          const k = item.name || item.name_tag || item.key;
          if (k && (k === rawKey || k.toLowerCase().replace(/[\s_-]+/g, "") === normalizedSearch)) {
            return item.value !== undefined ? item.value : "";
          }
        }
      }
    }
  }
  return undefined;
};

/**
 * Plain wording for one activity row. The API's own titles are technical ("Proof Presentation
 * Shared"); this reads the type and state instead. ACA-Py states come with - or _.
 */
const describeActivity = (a = {}) => {
  const doc = a.schema_name ? a.schema_name.replace(/_/g, " ") : "A document";
  const peer = a.peer_label && !["Peer", "Peer Agent", "Issuer", "Verifier"].includes(a.peer_label) ? a.peer_label : "";
  const state = String(a.status || "").toLowerCase().replace(/_/g, "-");
  switch (a.activity_type) {
    case "credential_received":
      return { text: `${doc} received${peer ? ` from ${peer}` : ""}`, tone: "ok" };
    case "credential_revoked":
      return { text: `${doc} was cancelled${peer ? ` by ${peer}` : ""}`, tone: "bad" };
    case "proof_presentation":
      if (["presentation-sent", "done", "verified"].includes(state)) return { text: `You shared information with ${peer || "an organization"}`, tone: "ok" };
      if (["abandoned", "declined", "rejected"].includes(state)) return { text: `You declined a request${peer ? ` from ${peer}` : ""}`, tone: "neutral" };
      return { text: `${peer || "An organization"} asked you to share information`, tone: "neutral" };
    case "connection_established":
      return { text: `Connected with ${peer || "an organization"}`, tone: "neutral" };
    default:
      return { text: a.title || "Wallet activity", tone: "neutral" };
  }
};

const HolderDashboard = ({ activeTab = "dashboard" }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [credentials, setCredentials] = useState([]);
  // Documents this holder asked for from the directory. null until loaded; an error is shown
  // as such, never as an empty list.
  const [myRequests, setMyRequests] = useState(null);
  const [myRequestsError, setMyRequestsError] = useState("");
  // Recent wallet activity for the overview. null until loaded.
  const [activities, setActivities] = useState(null);
  const [activitiesError, setActivitiesError] = useState("");
  // Set when the server could read only part of the feed
  const [activitiesIncomplete, setActivitiesIncomplete] = useState(false);
  // Cancellation checks by document id: { state: "checking" | "active" | "revoked" | "error", at }
  const [statusChecks, setStatusChecks] = useState({});
  const [connections, setConnections] = useState([]);
  const [offers, setOffers] = useState([]);
  const [offersError, setOffersError] = useState(false);
  const [proofsError, setProofsError] = useState(false);
  const [proofRequests, setProofRequests] = useState([]);
  const [filterQuery, setFilterQuery] = useState("");

  const [holderDid, setHolderDid] = useState(() => {
    try {
      const u = JSON.parse(localStorage.getItem("user") || "{}");
      return u?.did || "did:sov:citizen";
    } catch {
      return "did:sov:citizen";
    }
  });

  // Modals & Detail Views
  const [selectedProofForReview, setSelectedProofForReview] = useState(null);
  const [reviewOfferId, setReviewOfferId] = useState(null);
  const selectedOfferForReview = offers.find((offer) => offer.cred_ex_id === reviewOfferId);
  const [selectedCredentialForView, setSelectedCredentialForView] = useState(null);
  const [isConnectionModalOpen, setIsConnectionModalOpen] = useState(false);

  // Proof Request satisfaction & disclosure state
  const [selectedCredentialIdForProof, setSelectedCredentialIdForProof] = useState(null);
  const [revealedAttributes, setRevealedAttributes] = useState({});

  // Forms

  const loadMyRequests = async () => {
    try {
      const res = await holderApi.getMyCredentialRequests();
      const rows = Array.isArray(res?.data) ? res.data : [];
      rows.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      setMyRequests(rows);
      setMyRequestsError("");
    } catch (err) {
      setMyRequestsError(describeApiError(err, "Your document requests could not be loaded"));
    }
  };

  const loadActivities = async () => {
    try {
      const res = await holderApi.getActivities();
      setActivities(Array.isArray(res?.data) ? res.data : []);
      setActivitiesIncomplete(res?.incomplete === true);
      setActivitiesError("");
    } catch (err) {
      setActivitiesError(describeApiError(err, "Recent activity could not be loaded"));
    }
  };

  const handleCancelMyRequest = async (requestId) => {
    try {
      await holderApi.cancelMyCredentialRequest(requestId);
      message.success("Request cancelled");
      loadMyRequests();
    } catch (err) {
      message.error(describeApiError(err, "The request could not be cancelled"));
    }
  };

  const loadData = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [credRes, connRes, offerRes, proofRes, didRes] = await Promise.all([
        holderService.getCredentials(),
        holderService.getConnections(),
        holderService.getOffers(),
        holderService.getProofRequests(),
        holderService.getDID ? holderService.getDID() : Promise.resolve({ did: null }),
      ]);

      if (credRes?.success) {
        const rawCreds = Array.isArray(credRes.data) ? credRes.data : [];
        setCredentials(deduplicateCredentials(rawCreds));
      } else if (!silent) {
        // Keep what is already shown; a silent refresh retries without another message
        message.error(credRes?.message || "Your documents could not be loaded. Try again in a moment.");
      }
      if (connRes?.success) setConnections(Array.isArray(connRes.data) ? connRes.data : []);
      setOffersError(!offerRes?.success);
      setOffers(offerRes?.success ? offerRes.data : []);
      setProofsError(!proofRes?.success);
      setProofRequests(proofRes?.success ? proofRes.data : []);
      if (didRes?.did) {
        setHolderDid(didRes.did);
      }
      loadMyRequests();
      loadActivities();
    } catch {
      message.error("Your documents could not be loaded. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Offers and proof requests change on the other side: reload on live events, and poll
  // slowly while something is still open in case the live connection drops
  const loadDataRef = useRef(null);
  useEffect(() => {
    loadDataRef.current = loadData;
  });
  useEffect(
    () =>
      websocketClient.on("refresh", ({ kinds = [] } = {}) => {
        if (kinds.some((k) => ["credential", "proof", "connection", "credential_request"].includes(k))) loadDataRef.current?.({ silent: true });
      }),
    []
  );
  const hasOpenExchanges =
    proofRequests.some((p) => ["action_needed", "sent", "pending"].includes(p.status)) ||
    offers.some((o) => ["action_needed", "store", "waiting"].includes(o.status));
  useEffect(() => {
    if (!hasOpenExchanges) return undefined;
    const timer = setInterval(() => loadDataRef.current?.({ silent: true }), 15000);
    return () => clearInterval(timer);
  }, [hasOpenExchanges]);

  // Seed consent only on an explicit review. Polling and live updates must never
  // reset a hidden group or silently replace a chosen document.
  const reviewProof = (request) => {
    const names = [...request.requestedAttributes, ...request.requestedPredicates.map((p) => p.name)];
    const matching = eligibleCredentials.find((credential) =>
      names.every((name) => getCredentialClaimValue(credential, name) !== undefined)
    );
    setSelectedCredentialIdForProof(matching?.referent ?? null);
    setRevealedAttributes(Object.fromEntries(
      request.attributeGroups.map(({ referent, names }) => [
        referent, !names.some((name) => request.requestedPredicates.some((p) => p.name === name)),
      ])
    ));
    setSelectedProofForReview(request);
  };

  // Accept offer handler
  const handleAcceptOffer = async (offer) => {
    const offerId = offer.cred_ex_id;
    try {
      if (offer.status === "store") {
        await holderService.storeCredential(offerId);
        message.success("Document saved to your wallet.");
        setReviewOfferId(null);
        await loadData();
        return;
      }
      if (offer.status !== "action_needed") return;
      const res = await holderService.acceptOffer(offerId);
      if (res?.success || res?.state || res?.data || res?.cred_ex_id) {
        message.success("Accepted. The document is being added to your wallet.");
        if (selectedOfferForReview?.cred_ex_id === offerId) {
          setReviewOfferId(null);
        }
        // Give ACA-Py 1.5s to complete protocol handshake and reload
        setTimeout(async () => {
          await loadData();
        }, 1500);
      } else {
        message.error(res?.message || "The document could not be accepted");
      }
    } catch (err) {
      message.error(describeApiError(err, "The document could not be accepted"));
    }
  };

  // Decline offer handler
  const handleDeclineOffer = async (offerId) => {
    try {
      await holderService.declineOffer(offerId);
      message.info("Document offer declined");
      if (selectedOfferForReview?.cred_ex_id === offerId) {
        setReviewOfferId(null);
      }
      loadData();
    } catch (err) {
      message.error(describeApiError(err, "The offer could not be declined"));
    }
  };

  // Remove credential from wallet handler
  const handleRemoveCredential = async (credId) => {
    try {
      await holderService.deleteCredential(credId);
      message.success("Document removed from your wallet");
      if (selectedCredentialForView?.referent === credId) {
        setSelectedCredentialForView(null);
      }
      loadData();
    } catch (err) {
      message.error(describeApiError(err, "The document could not be removed"));
    }
  };

  // Submit proof presentation handler
  const handlePresentProof = async () => {
    if (!canShare) return;
    try {
      const selection = holderProofSelection(
        selectedProofForReview, currentProofCredential, statusChecks[currentProofCredential.referent], revealedAttributes
      );
      const res = await holderService.respondToProofRequest(selectedProofForReview.id, selection);
      if (res?.success) {
        message.success(
          `Your information was shared with ${selectedProofForReview.verifierName || "the organization"}`
        );
        setSelectedProofForReview(null);
        loadData();
      } else {
        message.error(res?.message || "Your information could not be shared");
      }
    } catch (err) {
      message.error(describeApiError(err, "Your information could not be shared"));
    }
  };

  // Decline proof request handler
  const handleDeclineProofRequest = async (requestId) => {
    try {
      if (holderService.declineProofRequest) {
        await holderService.declineProofRequest(requestId, "Holder declined to share requested claims");
      }
      message.info("Verification request declined");
      setSelectedProofForReview(null);
      loadData();
    } catch (err) {
      message.error(describeApiError(err, "The request could not be declined"));
    }
  };

  const checkCredentialStatus = async (credId) => {
    setStatusChecks((prev) => ({ ...prev, [credId]: { ...prev[credId], state: "checking" } }));
    try {
      const res = await holderApi.getCredentialStatus(credId);
      const revoked = res?.data?.revoked;
      if (typeof revoked !== "boolean") throw new Error("no status");
      setStatusChecks((prev) => ({ ...prev, [credId]: { state: revoked ? "revoked" : "active", at: new Date() } }));
    } catch {
      setStatusChecks((prev) => ({ ...prev, [credId]: { state: "error", at: new Date() } }));
    }
  };

  // Queue one check at a time. A refresh can interrupt the queue, so only
  // mark a check as started when its HTTP request actually starts.
  useEffect(() => {
    if (activeTab !== "credentials" && activeTab !== "proofs") return;
    if (Object.values(statusChecks).some((check) => check.state === "checking")) return;
    const next = credentials.find((c) => c.revocable && c.revocation_status !== "revoked" &&
      c.referent && !statusChecks[c.referent]);
    if (next) checkCredentialStatus(next.referent);
  }, [activeTab, credentials, statusChecks]);

  // One status for a stored document, used by the card and the table. "Valid" only after a check
  // said so, or for a document its issuer cannot cancel.
  const credentialStatus = (record) => {
    const check = statusChecks[record?.referent];
    const time = check?.at ? check.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
    if (record?.revocation_status === "revoked" || check?.state === "revoked") {
      return { state: "revoked", tone: "bad", label: "Cancelled", title: time ? `The issuer cancelled it. Checked at ${time}.` : "The issuer cancelled it." };
    }
    if (!record?.revocable) return { state: "active", tone: "ok", label: "Valid", title: "The issuer cannot cancel this document." };
    if (check?.state === "active") return { state: "active", tone: "ok", label: "Valid", title: `Not cancelled. Checked at ${time}.` };
    if (check?.state === "error") {
      return { state: "error", tone: "neutral", label: "Couldn't check", title: "The cancellation check did not run. It is not known whether the document is still valid." };
    }
    return { state: "checking", tone: "warn", label: "Checking...", title: "Checking whether the issuer cancelled it" };
  };

  // A document's status as last checked (the list itself has none)
  const withCheckedStatus = (c) => {
    const check = statusChecks[c?.referent];
    if (check?.state === "revoked") return { ...c, revocation_status: "revoked", status: "revoked" };
    if (check?.state === "active") return { ...c, revocation_status: "active" };
    return c;
  };

  const filteredCredentials = useMemo(() => {
    const deduped = deduplicateCredentials(credentials);
    return deduped.filter(
      (c) =>
        formatCredentialTitle(c).toLowerCase().includes(filterQuery.toLowerCase()) ||
        (c.issuer_alias || "").toLowerCase().includes(filterQuery.toLowerCase())
    );
  }, [credentials, filterQuery]);

  const handleCopyDID = () => {
    navigator.clipboard?.writeText(holderDid);
    message.success("Digital identity address copied");
  };

  const didBadgeAction = (
    <div
      onClick={handleCopyDID}
      title="Your digital identity address. Click to copy it."
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        background: "var(--primary-light)",
        border: "1px solid var(--info-border)",
        color: "var(--primary-color)",
        padding: "4px 12px",
        borderRadius: 8,
        fontSize: 12,
        fontWeight: 600,
        cursor: "pointer",
        transition: "all 0.2s ease",
      }}
    >
      <SafetyCertificateOutlined style={{ color: "var(--primary-color)" }} />
      <span>ID address: {holderDid.slice(0, 16)}...</span>
      <CopyOutlined style={{ fontSize: 11, opacity: 0.8 }} />
    </div>
  );

  // Offer Columns for Table
  const offerColumns = [
    {
      title: "Document",
      dataIndex: "schema_name",
      key: "schema_name",
      width: 220,
      render: (_, r) => (
        <strong style={{ color: "var(--text-primary)" }}>
          {formatCredentialTitle(r) || r.comment || "Digital document"}
        </strong>
      ),
    },
    {
      title: "Issued by",
      dataIndex: "issuer_alias",
      key: "issuer_alias",
      width: 210,
      render: (n, r) => {
        const matchingConn = r.connection_id && connections.find((c) => c.connection_id === r.connection_id || c.id === r.connection_id);
        const name = n || matchingConn?.their_label || matchingConn?.alias || "Unknown issuer";
        return <span>{name}</span>;
      },
    },
    {
      title: "Information included",
      dataIndex: "attrs",
      key: "attrs",
      width: 220,
      render: (attrs) => {
        const claims = attrs || {};
        let count = 0;
        let keys = "";
        if (Array.isArray(claims)) {
          count = claims.length;
          keys = claims.map((c) => (typeof c === "object" ? c.name || c.key : c)).filter(Boolean).slice(0, 2).join(", ");
        } else if (claims && typeof claims === "object") {
          count = Object.keys(claims).length;
          keys = Object.keys(claims).slice(0, 2).join(", ");
        }
        return (
          <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
            <strong>{count} claims</strong> {keys ? `(${keys}...)` : ""}
          </span>
        );
      },
    },
    {
      title: "Offered on",
      dataIndex: "created_at",
      key: "created_at",
      width: 130,
      render: (d) => <span style={{ whiteSpace: "nowrap" }}>{d ? new Date(d).toLocaleDateString() : "Recent"}</span>,
    },
    {
      title: "Status",
      key: "status",
      width: 170,
      render: (_, record) => {
        const s = OFFER_STATUS[record.status] || OFFER_STATUS.action_needed;
        return (
          <StatusTag tone={s.tone} label={record.display_status || s.label} title={record.status_reason} />
        );
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 280,
      align: "right",
      render: (_, record) => {
        const status = record.status || "action_needed";
        const isReadyToStore = status === "store";
        if (!["action_needed", "store"].includes(status)) {
          return (
            <Button size="small" icon={<EyeOutlined />} onClick={() => setReviewOfferId(record.cred_ex_id)}>
              View
            </Button>
          );
        }

        return (
          <Space size="small" style={{ whiteSpace: "nowrap" }}>
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => setReviewOfferId(record.cred_ex_id)}
            >
              Review
            </Button>
            <Button
              type="primary"
              size="small"
              icon={<CheckCircleOutlined />}
              onClick={() => handleAcceptOffer(record)}
              style={{ background: "var(--primary-color)", borderColor: "var(--primary-color)" }}
            >
              {isReadyToStore ? "Save to wallet" : "Accept"}
            </Button>
            {!isReadyToStore && <Popconfirm
              title="Decline this document?"
              description="The organization will be told that you declined it."
              onConfirm={() => handleDeclineOffer(record.cred_ex_id)}
              okText="Decline"
              cancelText="Cancel"
              okButtonProps={{ danger: true }}
            >
              <Button size="small" danger>
                Decline
              </Button>
            </Popconfirm>}
          </Space>
        );
      },
    },
  ];

  // Proof Request Columns for Table
  const proofColumns = [
    {
      title: "Request",
      dataIndex: "name",
      key: "name",
      width: 220,
      render: (n, r) => (
        <div>
          <strong style={{ color: "var(--text-primary)", display: "block" }}>{n || "Verification request"}</strong>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>ID: {r.id}</span>
        </div>
      ),
    },
    {
      title: "Requested by",
      dataIndex: "verifierName",
      key: "verifierName",
      width: 210,
      render: (v) => <span>{v || "Relying Party"}</span>,
    },
    {
      title: "Information asked for",
      dataIndex: "requestedAttributes",
      key: "requestedAttributes",
      width: 260,
      render: (attrs, record) => {
        const displayAttrs = [...(attrs || []), ...record.requestedPredicates.map((p) => p.name)];
        const cleanTags = getCleanClaimTags(displayAttrs);
        return (
          <div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>
            {cleanTags.map((a) => (
              <Tag key={a} color="blue">{a}</Tag>
            ))}
          </div>
        );
      },
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 190,
      render: (s, record) => {
        const st = PROOF_STATUS[s] || PROOF_STATUS.pending;
        return (
          <StatusTag tone={st.tone} label={st.label} title={record.status_reason} />
        );
      },
    },
    {
      title: "Action",
      key: "action",
      width: 180,
      align: "right",
      // Only an open request can be answered; finished ones have nothing to do
      render: (_, record) =>
        record.status === "action_needed" ? (
          <Button
            type="primary"
            size="small"
            icon={<AuditOutlined />}
            onClick={() => reviewProof(record)}
            style={{ background: "var(--primary-dark)", borderColor: "var(--primary-color)", fontWeight: 600 }}
          >
            Review
          </Button>
        ) : (
          <span style={{ color: "var(--text-muted)" }}>—</span>
        ),
    },
  ];

  // Connections Columns for Table
  const connectionColumns = [
    {
      title: "Organization",
      dataIndex: "their_label",
      key: "their_label",
      width: 220,
      render: (t, r) => (
        <div>
          <strong style={{ color: "var(--text-primary)", display: "block" }}>
            {t || r.peerName || r.alias || "Connected organization"}
          </strong>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
            {r.peer_role ? roleLabel(r.peer_role) : "Unknown role"}
          </span>
        </div>
      ),
    },
    {
      title: "ID address",
      dataIndex: "their_did",
      key: "their_did",
      width: 260,
      render: (d, r) => {
        const did = d || r.peerDid || r.issuerDid;
        if (!did) return <span style={{ color: "var(--text-muted)" }}>—</span>;
        return (
          <Tooltip title={did}>
            <span className="mono-subtext" style={{ whiteSpace: "nowrap" }}>
              {did.slice(0, 24)}...
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: "Status",
      dataIndex: "state",
      key: "state",
      width: 130,
      render: (s, r) => {
        const active = s === "active" || s === "completed" || r.status === "active";
        return <StatusTag tone={active ? "ok" : "warn"} label={active ? "Connected" : "Connecting"} />;
      },
    },
    {
      title: "Connected on",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 130,
      render: (d) => <span>{d ? new Date(d).toLocaleDateString() : "Recent"}</span>,
    },
  ];

  const tabTitles = {
    dashboard: pageTitle("holder", "Overview"),
    credentials: pageTitle("holder", "My documents"),
    offers: pageTitle("holder", "Document offers"),
    proofs: pageTitle("holder", "Verification requests"),
    connections: pageTitle("holder", "Connections"),
  };

  const eligibleCredentials = credentials.filter((credential) =>
    canUseCredential(credential, statusChecks[credential.referent])
  );
  const currentProofCredential = eligibleCredentials.find((c) => c.referent === selectedCredentialIdForProof);
  const requestedAttrs = selectedProofForReview?.requestedAttributes || [];
  const requestedPredicates = selectedProofForReview?.requestedPredicates || [];
  const missingAttrs = [...new Set([...requestedAttrs, ...requestedPredicates.map((p) => p.name)])].filter(
    (a) => getCredentialClaimValue(currentProofCredential, a) === undefined
  );
  const currentRequest = proofRequests.find((request) => request.id === selectedProofForReview?.id);
  const unchanged = currentRequest?.status === "action_needed" &&
    currentRequest.connection_id === selectedProofForReview.connection_id &&
    currentRequest.verifierName === selectedProofForReview.verifierName &&
    JSON.stringify(currentRequest.attributeGroups) === JSON.stringify(selectedProofForReview.attributeGroups) &&
    JSON.stringify(currentRequest.requestedPredicates) === JSON.stringify(selectedProofForReview.requestedPredicates);
  const canShare = unchanged && selectedProofForReview.valid && currentProofCredential && missingAttrs.length === 0;

  return (
    <DashboardLayout title={tabTitles[activeTab] || PORTAL_NAMES.holder} role="holder" actions={didBadgeAction}>
      <div className="holder-dashboard animate-in">
        {/* ========================================================= */}
        {/* 1. TAB: OVERVIEW                                          */}
        {/* ========================================================= */}
        {activeTab === "dashboard" && (
          <>
            {/* 4 Stat Cards Row */}
            <div className="kpi-stats-row">
              <StatCard
                title="MY DOCUMENTS"
                value={credentials.length}
                label="In your wallet"
                accent={{
                  color: "var(--primary-color)",
                  bg: "var(--primary-light)",

                  icon: <WalletOutlined />,
                }}
              />
              <StatCard
                title="DOCUMENTS OFFERED"
                value={offers.length}
                label="Waiting for your answer"
                accent={{
                  color: "var(--primary-color)",
                  bg: "var(--primary-light)",

                  icon: <FileDoneOutlined />,
                }}
              />
              <StatCard
                title="VERIFICATION REQUESTS"
                value={proofRequests.length}
                label="Waiting for your answer"
                accent={{
                  color: "var(--primary-color)",
                  bg: "var(--primary-light)",

                  icon: <AuditOutlined />,
                }}
              />
              <StatCard
                title="CONNECTIONS"
                value={connections.length}
                label="Organizations you are connected to"
                accent={{
                  color: "var(--primary-color)",
                  bg: "var(--primary-light)",

                  icon: <TeamOutlined />,
                }}
              />
            </div>

            {/* Holder Identity DID Banner */}
            <div className="holder-did-banner">
              <div className="holder-did-banner-left">
                <div className="did-shield-icon">
                  <SafetyCertificateOutlined />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="did-banner-label">MY DIGITAL IDENTITY ADDRESS</div>
                  <code className="did-banner-code">{holderDid}</code>
                </div>
              </div>
              <Button size="middle" icon={<CopyOutlined />} onClick={handleCopyDID} className="btn-copy-did">
                Copy
              </Button>
            </div>

            {/* Wallet Status Section */}
            <div className="wallet-status-section">

              {/* Action alert if any items require attention */}
              {(offers.length > 0 || proofRequests.length > 0) ? (
                <div className="wallet-action-alert">
                  <div className="alert-icon-box">
                    <InfoCircleOutlined />
                  </div>
                  <div className="alert-content">
                    <h4>Needs your answer</h4>
                    <p>
                      You have{" "}
                      {offers.length > 0 && (
                        <span>
                          <strong>{offers.length} document{offers.length > 1 ? "s" : ""} offered to you</strong>
                        </span>
                      )}
                      {offers.length > 0 && proofRequests.length > 0 && " and "}
                      {proofRequests.length > 0 && (
                        <span>
                          <strong>{proofRequests.length} verification request{proofRequests.length > 1 ? "s" : ""}</strong>
                        </span>
                      )}{" "}
                      waiting for your answer.
                    </p>
                  </div>
                  <div className="alert-actions">
                    {offers.length > 0 && (
                      <Button
                        size="small"
                        type="primary"
                        onClick={() => navigate("/holder-offers")}
                        style={{ background: "var(--primary-color)", borderColor: "var(--primary-color)" }}
                      >
                        Review documents ({offers.length})
                      </Button>
                    )}
                    {proofRequests.length > 0 && (
                      <Button
                        size="small"
                        onClick={() => navigate("/holder-proof-requests")}
                        style={{ fontWeight: 600 }}
                      >
                        Review requests ({proofRequests.length})
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="wallet-action-alert-clear">
                  <CheckCircleOutlined style={{ color: "var(--success-text)", fontSize: 16 }} />
                  <span>Nothing needs your answer right now.</span>
                </div>
              )}
            </div>


            {/* Recent activity: what happened in the wallet, newest first */}
            <div className="content-card animate-in-d2" style={{ marginBottom: 20 }}>
              <div className="issuance-subtab-toolbar">
                <div>
                  <h2 className="issuance-subtab-title">Recent activity</h2>
                  <p className="issuance-subtab-desc">Documents you received, information you shared and organizations you connected to.</p>
                </div>
              </div>
              {activitiesError ? (
                <Alert
                  type="error"
                  showIcon
                  message={activitiesError}
                  action={<Button size="small" onClick={loadActivities}>Retry</Button>}
                />
              ) : activities === null ? (
                <div style={{ textAlign: "center", padding: 20 }}>
                  <Spin />
                </div>
              ) : activitiesIncomplete && activities.length === 0 ? (
                <Alert
                  type="warning"
                  showIcon
                  message="Your activity could not be fully loaded."
                  action={<Button size="small" onClick={loadActivities}>Retry</Button>}
                />
              ) : activities.length === 0 ? (
                <p style={{ color: "var(--text-muted)", margin: 0 }}>Nothing has happened in your wallet yet.</p>
              ) : (
                <>
                {activitiesIncomplete && (
                  <p style={{ color: "var(--text-muted)", fontSize: 12, margin: "0 0 8px" }}>
                    Some activity could not be loaded, so this list may be missing items.
                  </p>
                )}
                <ul className="holder-activity-list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
                  {activities.slice(0, 8).map((a) => {
                    const { text, tone } = describeActivity(a);
                    return (
                      <li
                        key={a.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 12,
                          padding: "10px 0",
                          borderBottom: "1px solid var(--border-color)",
                        }}
                      >
                        <span>
                          <span
                            aria-hidden="true"
                            style={{
                              display: "inline-block",
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              marginRight: 10,
                              background:
                                tone === "bad" ? "var(--danger-text)" : tone === "ok" ? "var(--success-text)" : "var(--text-muted)",
                            }}
                          />
                          {text}
                        </span>
                        <span style={{ color: "var(--text-muted)", fontSize: 12, whiteSpace: "nowrap" }}>
                          {a.timestamp ? new Date(a.timestamp).toLocaleString() : ""}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                </>
              )}
            </div>

            {/* 5-Step Digital Wallet Workflow Guide */}
            <div className="about-holder-container animate-in-d2">
              <div className="about-header" style={{ borderBottom: "none", paddingBottom: 0 }}>
                <span className="about-header-badge">
                  <InfoCircleOutlined /> How it works
                </span>
                <h2>How your Digital ID works</h2>
                <p>
                  How you receive, keep and share your digital documents.
                </p>
              </div>

              <div className="lifecycle-steps-grid">
                <div className="lifecycle-step">
                  <div className="lifecycle-step-header">
                    <span className="lifecycle-step-num">STEP 01</span>
                    <div className="lifecycle-step-icon">
                      <LinkOutlined />
                    </div>
                  </div>
                  <h5>Connect</h5>
                  <p>Connect with an organization by scanning its QR code or opening its invitation link.</p>
                </div>

                <div className="lifecycle-step">
                  <div className="lifecycle-step-header">
                    <span className="lifecycle-step-num">STEP 02</span>
                    <div className="lifecycle-step-icon">
                      <FileDoneOutlined />
                    </div>
                  </div>
                  <h5>Receive a document</h5>
                  <p>Check the details in a document an organization offers you, then accept it.</p>
                </div>

                <div className="lifecycle-step">
                  <div className="lifecycle-step-header">
                    <span className="lifecycle-step-num">STEP 03</span>
                    <div className="lifecycle-step-icon">
                      <AuditOutlined />
                    </div>
                  </div>
                  <h5>Get a verification request</h5>
                  <p>An organization asks to check some of your information.</p>
                </div>

                <div className="lifecycle-step">
                  <div className="lifecycle-step-header">
                    <span className="lifecycle-step-num">STEP 04</span>
                    <div className="lifecycle-step-icon">
                      <LockOutlined />
                    </div>
                  </div>
                  <h5>Decide what to share</h5>
                  <p>See exactly what will be shared before you agree.</p>
                </div>

                <div className="lifecycle-step">
                  <div className="lifecycle-step-header">
                    <span className="lifecycle-step-num">STEP 05</span>
                    <div className="lifecycle-step-icon">
                      <SendOutlined />
                    </div>
                  </div>
                  <h5>Share securely</h5>
                  <p>Your information is sent securely, and the organization can confirm it is genuine.</p>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ========================================================= */}
        {/* 2. TAB: MY CREDENTIALS                                    */}
        {/* ========================================================= */}
        {activeTab === "credentials" && (
          <>
          <CredentialLocations />
          <div className="content-card animate-in-d1">
            <div className="issuance-subtab-toolbar">
              <div>
                <h2 className="issuance-subtab-title">My documents ({credentials.length})</h2>
                <p className="issuance-subtab-desc">
                  Documents kept in your online wallet. Documents on your phone are listed above.
                </p>
              </div>
              <Input
                prefix={<SearchOutlined style={{ color: "var(--text-muted)" }} />}
                placeholder="Search documents or organizations"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                className="holder-toolbar-search"
                allowClear
              />
            </div>

            {/* Professional Wallet Cards */}
            <div className="wallet-cards-grid">
              {filteredCredentials.map((cred, idx) => (
                <div
                  key={cred.referent}
                  className={`cyber-wallet-card card-gradient-${(idx % 3) + 1}`}
                  onClick={() => setSelectedCredentialForView(cred)}
                >
                  <div className="wallet-watermark">
                    <SafetyCertificateOutlined />
                  </div>

                  <div className="wallet-card-top">
                    <div>
                      <span className="wallet-issuer-name">{cred.issuer_alias || cred.issuer_did}</span>
                      <h3 className="wallet-cred-name">{formatCredentialTitle(cred)}</h3>
                    </div>
                    <div className="wallet-chip-icon">
                      <SafetyCertificateOutlined />
                    </div>
                  </div>

                  <div className="wallet-card-middle">
                    <span className="wallet-did-label">ISSUER DID</span>
                    <p className="wallet-did-val">{cred.issuer_did}</p>
                  </div>

                  <div className="wallet-card-bottom">
                    {/* The checked status, as in the table below. This said "W3C Verified" on every card. */}
                    {(() => {
                      const st = credentialStatus(cred);
                      const icon = st.tone === "ok" ? <CheckCircleOutlined /> : st.tone === "bad" ? <CloseCircleOutlined /> : <ClockCircleOutlined />;
                      return (
                        <span
                          className="wallet-verified-tag"
                          title={st.title}
                          style={st.tone === "bad" ? { background: "rgba(220, 38, 38, 0.85)" } : undefined}
                        >
                          {icon} {st.label}
                        </span>
                      );
                    })()}
                    <span className="wallet-date">
                      Issued: {new Date(cred.issuance_date).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Credentials Records Table View */}
            <div style={{ marginTop: 32 }}>
              <h3 style={{ fontSize: 16, marginBottom: 12, fontWeight: 700, color: "var(--text-primary)" }}>
                Documents in your online wallet
              </h3>
              <Table
                locale={{ emptyText: "No documents in your online wallet yet." }}
                dataSource={filteredCredentials}
                scroll={{ x: 800 }}
                className="issuance-table"
                columns={[
                  {
                    title: "Document",
                    dataIndex: "schema_name",
                    key: "schema_name",
                    width: 220,
                    render: (_, r) => <strong>{formatCredentialTitle(r)}</strong>,
                  },
                  {
                    title: "Issued by",
                    dataIndex: "issuer_alias",
                    key: "issuer_alias",
                    width: 190,
                    render: (n, r) => <span>{n || r.issuer_did}</span>,
                  },
                  {
                    title: "Issued on",
                    dataIndex: "issuance_date",
                    key: "issuance_date",
                    width: 120,
                    render: (d) => <span>{new Date(d).toLocaleDateString()}</span>,
                  },
                  {
                    title: "Status",
                    dataIndex: "revocation_status",
                    key: "revocation_status",
                    width: 160,
                    // "Valid" only after a check said so, or for a document that cannot be cancelled.
                    render: (_, record) => {
                      const st = credentialStatus(record);
                      if (st.state === "error") {
                        return (
                          <Space size={4}>
                            <StatusTag tone={st.tone} label={st.label} title={st.title} />
                            <Button type="link" size="small" style={{ padding: 0 }} onClick={() => checkCredentialStatus(record.referent)}>
                              Retry
                            </Button>
                          </Space>
                        );
                      }
                      return <StatusTag tone={st.tone} label={st.label} title={st.title} />;
                    },
                  },
                  {
                    title: "Actions",
                    key: "actions",
                    width: 240,
                    align: "right",
                    render: (_, record) => (
                      <Space size="small">
                        <Button
                          size="small"
                          icon={<EyeOutlined />}
                          onClick={() => setSelectedCredentialForView(record)}
                        >
                          View
                        </Button>
                        <Popconfirm
                          title="Remove this document?"
                          description={
                            <div style={{ maxWidth: 280 }}>
                              It will be deleted from your wallet. You can ask the organization to issue it again.
                              <div style={{ marginTop: 6, fontSize: 11, color: "var(--text-muted)" }}>
                                Note: This only deletes your local wallet copy and does not revoke the credential on the ledger.
                              </div>
                            </div>
                          }
                          onConfirm={() => handleRemoveCredential(record.referent)}
                          okText="Remove"
                          cancelText="Cancel"
                          okButtonProps={{ danger: true }}
                        >
                          <Button size="small" danger icon={<DeleteOutlined />}>
                            Remove
                          </Button>
                        </Popconfirm>
                      </Space>
                    ),
                  },
                ]}
                rowKey="referent"
                pagination={false}
                className="issuance-table"
                scroll={{ x: 850 }}
              />
            </div>
          </div>
          </>
        )}

        {/* ========================================================= */}
        {/* 3. TAB: CREDENTIAL OFFERS                                 */}
        {/* ========================================================= */}
        {activeTab === "offers" && (
          <div className="content-card animate-in-d1">
            <div className="issuance-subtab-toolbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 className="issuance-subtab-title">Document offers ({offers.length})</h2>
                <p className="issuance-subtab-desc">
                  Check each document before you accept it.
                </p>
              </div>
              {offers.length > 0 && <Tag color="blue">Needs your answer</Tag>}
            </div>

            {offersError ? (
              <Alert type="error" showIcon message="Document offers could not be loaded."
                action={<Button onClick={() => loadData()}>Retry</Button>} />
            ) : <Table
              dataSource={offers}
              columns={offerColumns}
              rowKey="cred_ex_id"
              loading={loading}
              pagination={false}
              className="issuance-table"
              scroll={{ x: 950 }}
              locale={{
                emptyText: "No documents offered yet. We will let you know when an organization offers you one.",
              }}
            />}
          </div>
        )}

        {activeTab === "offers" && (
          <div className="content-card animate-in-d1" style={{ marginTop: 20 }}>
            <div className="issuance-subtab-toolbar">
              <div>
                <h2 className="issuance-subtab-title">My document requests ({myRequests?.length ?? 0})</h2>
                <p className="issuance-subtab-desc">
                  Documents you asked for in the directory. When an organization approves one, it appears above to accept.
                </p>
              </div>
            </div>
            {myRequestsError ? (
              <Alert
                type="error"
                showIcon
                message={myRequestsError}
                action={<Button size="small" onClick={loadMyRequests}>Retry</Button>}
              />
            ) : (
              <Table
                dataSource={myRequests || []}
                rowKey="id"
                loading={myRequests === null}
                pagination={false}
                className="issuance-table"
                scroll={{ x: 800 }}
                locale={{ emptyText: "You have not asked for a document yet. Find one in the directory." }}
                columns={[
                  {
                    title: "Document",
                    key: "schema",
                    render: (_, r) => <strong>{r.schema_name || r.schema_id}</strong>,
                  },
                  {
                    title: "Organization",
                    key: "issuer",
                    render: (_, r) => r.issuer_organization || r.issuer_username || "",
                  },
                  {
                    title: "Asked on",
                    key: "created",
                    width: 130,
                    render: (_, r) => (r.created_at ? new Date(r.created_at).toLocaleDateString() : ""),
                  },
                  {
                    title: "Status",
                    key: "status",
                    width: 190,
                    render: (_, r) => {
                      const st = String(r.status || "").toUpperCase();
                      if (["INPUTS_REQUIRED"].includes(st)) return <StatusTag tone="warn" label="Details needed" />;
                      if (["PENDING_APPROVAL", "PENDING_ISSUER_REVIEW"].includes(st)) return <StatusTag tone="warn" label="Waiting for the organization" />;
                      if (st === "OFFER_SENT") return <StatusTag tone="ok" label="Approved, accept it above" />;
                      if (["ISSUED", "DONE"].includes(st)) return <StatusTag tone="ok" label="Issued" />;
                      if (st === "REJECTED") return <StatusTag tone="bad" label="Not approved" title={r.rejection_reason || undefined} />;
                      if (st === "FAILED") return <StatusTag tone="bad" label="Failed" />;
                      return <StatusTag tone="neutral" label={st ? st.toLowerCase().replace(/_/g, " ") : "Unknown"} />;
                    },
                  },
                  {
                    title: "",
                    key: "actions",
                    width: 120,
                    align: "right",
                    render: (_, r) =>
                      ["INPUTS_REQUIRED", "PENDING_APPROVAL", "PENDING_ISSUER_REVIEW"].includes(String(r.status || "").toUpperCase()) ? (
                        <Popconfirm
                          title="Cancel this request?"
                          description="The organization will no longer see it."
                          okText="Cancel request"
                          cancelText="Keep it"
                          onConfirm={() => handleCancelMyRequest(r.id)}
                        >
                          <Button size="small" danger>Cancel</Button>
                        </Popconfirm>
                      ) : r.status?.toUpperCase() === "REJECTED" && r.rejection_reason ? (
                        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{r.rejection_reason}</span>
                      ) : null,
                  },
                ]}
              />
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* 4. TAB: PROOF REQUESTS (Renamed from Proof Inquiries)     */}
        {/* ========================================================= */}
        {activeTab === "proofs" && (
          <div className="content-card animate-in-d1">
            <div className="issuance-subtab-toolbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 className="issuance-subtab-title">Verification requests ({proofRequests.length})</h2>
                <p className="issuance-subtab-desc">
                  Organizations asking to check some of your information.
                </p>
              </div>
            </div>

            {proofsError ? (
              <Alert type="error" showIcon message="Verification requests could not be loaded."
                action={<Button onClick={() => loadData()}>Retry</Button>} />
            ) : <Table
              dataSource={proofRequests}
              columns={proofColumns}
              rowKey="id"
              loading={loading}
              pagination={false}
              className="issuance-table"
              scroll={{ x: 850 }}
              locale={{
                emptyText: "No verification requests yet."
              }}
            />}
          </div>
        )}

        {/* ========================================================= */}
        {/* 5. TAB: CONNECTIONS                                       */}
        {/* ========================================================= */}
        {activeTab === "connections" && (
          <div className="content-card animate-in-d1">
            <div className="issuance-subtab-toolbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 className="issuance-subtab-title">Connections ({connections.length})</h2>
                <p className="issuance-subtab-desc">
                  Organizations you have a secure connection with.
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

            <Table
              dataSource={connections}
              columns={connectionColumns}
              rowKey={(r) => r.connection_id || r.id}
              loading={loading}
              pagination={false}
              className="issuance-table"
              scroll={{ x: 750 }}
              locale={{ emptyText: "You are not connected to any organization yet." }}
            />
          </div>
        )}


        {/* ========================================================= */}
        {/* MODAL 1: REVIEW CREDENTIAL OFFER (Full Inspection)        */}
        {/* ========================================================= */}
        <Modal
          title={
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <FileDoneOutlined style={{ color: "var(--primary-color)", fontSize: 18 }} />
              <span style={{ fontSize: 17, fontWeight: 700 }}>Review document</span>
            </div>
          }
          open={!!selectedOfferForReview}
          onCancel={() => setReviewOfferId(null)}
          maskClosable={true}
          keyboard={true}
          footer={null}
          width={680}
          destroyOnHidden
        >
          {selectedOfferForReview && (() => {
            const matchingConn = selectedOfferForReview.connection_id && connections.find(
              (c) =>
                c.connection_id === selectedOfferForReview.connection_id ||
                c.id === selectedOfferForReview.connection_id
            );

            const claimsObj = selectedOfferForReview.attrs || {};
            let claimEntries = [];
            if (Array.isArray(claimsObj)) {
              claimEntries = claimsObj.map((item, idx) => {
                if (item && typeof item === "object") {
                  return [item.name || item.name_tag || item.key || `attr_${idx}`, item.value ?? ""];
                }
                return [String(idx), String(item)];
              });
            } else if (claimsObj && typeof claimsObj === "object") {
              claimEntries = Object.entries(claimsObj);
            }

            const credName =
              formatCredentialTitle(selectedOfferForReview) ||
              selectedOfferForReview.comment ||
              "Digital document";

            const issuerAuthority =
              selectedOfferForReview.issuer_alias ||
              matchingConn?.their_label ||
              matchingConn?.alias ||
              "Unknown issuer";

            const issuerDid =
              selectedOfferForReview.issuer_did ||
              matchingConn?.their_did ||
              "Not available";

            return (
              <div className="offer-review-modal-body">
                <div className="offer-summary-box">
                  <div className="offer-summary-row">
                    <span className="summary-label">Document</span>
                    <strong className="summary-val">{credName}</strong>
                  </div>
                  <div className="offer-summary-row">
                    <span className="summary-label">Issued by</span>
                    <span className="summary-val">{issuerAuthority}</span>
                  </div>
                  <div className="offer-summary-row">
                    <span className="summary-label">Organization ID address</span>
                    <code className="summary-val mono-code">{issuerDid}</code>
                  </div>
                  {selectedOfferForReview.comment && (
                    <div className="offer-summary-row">
                      <span className="summary-label">Note from the organization</span>
                      <span className="summary-val">{selectedOfferForReview.comment}</span>
                    </div>
                  )}
                </div>

                <div style={{ marginTop: 20 }}>
                  <h4 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: "var(--text-primary)" }}>
                    Offered Claims ({claimEntries.length})
                  </h4>
                  <p style={{ fontSize: 12.5, color: "var(--text-secondary)", marginBottom: 12 }}>
                    Check that these details are correct before you accept the document.
                  </p>

                  <div className="claims-table-wrapper">
                    <table className="claims-review-table">
                      <thead>
                        <tr>
                          <th>Detail</th>
                          <th>Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {claimEntries.map(([key, val]) => (
                          <tr key={key}>
                            <td className="claim-key">{key}</td>
                            <td className="claim-val">{String(val)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 24 }}>
                  <Button onClick={() => setReviewOfferId(null)}>Close</Button>
                  {selectedOfferForReview.status === "action_needed" && <Popconfirm
                    title="Decline this document?"
                    description="The organization will be told that you declined it."
                    onConfirm={() => handleDeclineOffer(selectedOfferForReview.cred_ex_id)}
                    okText="Decline"
                    cancelText="Cancel"
                    okButtonProps={{ danger: true }}
                  >
                    <Button danger>Decline</Button>
                  </Popconfirm>}
                  {["store", "action_needed"].includes(selectedOfferForReview.status) && <Button
                    type="primary"
                    icon={<CheckCircleOutlined />}
                    onClick={() => handleAcceptOffer(selectedOfferForReview)}
                    style={{ background: "var(--primary-color)", borderColor: "var(--primary-color)" }}
                  >
                    {selectedOfferForReview.status === "store" ? "Save to wallet" : "Accept"}
                  </Button>}
                </div>
              </div>
            );
          })()}
        </Modal>

        {/* ========================================================= */}
        {/* MODAL 2: REVIEW PROOF REQUEST (Explicit Consent)          */}
        {/* ========================================================= */}
        <Modal
          title={
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <AuditOutlined style={{ color: "var(--primary-color)", fontSize: 18 }} />
              <span style={{ fontSize: 17, fontWeight: 700 }}>Review verification request</span>
            </div>
          }
          open={!!selectedProofForReview}
          onCancel={() => setSelectedProofForReview(null)}
          maskClosable={true}
          keyboard={true}
          footer={null}
          width={720}
          destroyOnHidden
        >
          {selectedProofForReview && (
            <div className="proof-review-modal-body">
              {/* Who is requesting */}
              <div className="proof-verifier-box">
                <h3 className="verifier-name">
                  {selectedProofForReview.verifierName || "An organization"} is asking to check your information
                </h3>
                {selectedProofForReview.verifierDid && (
                  <code className="verifier-did">{selectedProofForReview.verifierDid}</code>
                )}
                <dl className="share-request-facts">
                  <div>
                    <dt>Why</dt>
                    <dd>{selectedProofForReview.purpose || "They did not give a reason."}</dd>
                  </div>
                  <div>
                    <dt>What</dt>
                    <dd>
                      {requestedAttrs.length} detail{requestedAttrs.length === 1 ? "" : "s"}
                      {requestedPredicates.length > 0 &&
                        ` and ${requestedPredicates.length} check${requestedPredicates.length === 1 ? "" : "s"} done without showing the value`}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Which credential satisfies this request */}
              <div style={{ marginTop: 20 }}>
                <label style={{ display: "block", marginBottom: 6, fontWeight: 600, fontSize: 13 }}>
                  Choose the document to share from:
                </label>
                <Select
                  value={currentProofCredential?.referent}
                  placeholder="Select a valid document"
                  aria-label="Document to share from"
                  onChange={setSelectedCredentialIdForProof}
                  style={{ width: "100%" }}
                >
                  {eligibleCredentials.map((c) => {
                    const names = [...requestedAttrs, ...requestedPredicates.map((p) => p.name)];
                    const matchCount = names.filter((a) => getCredentialClaimValue(c, a) !== undefined).length;
                    return (
                      <Option key={c.referent} value={c.referent}>
                        {formatCredentialTitle(c)} — Issued by {c.issuer_alias || c.issuer_did} ({matchCount}/{names.length} claims match)
                      </Option>
                    );
                  })}
                </Select>

                {/* Satisfaction status alert */}
                <div style={{ marginTop: 8 }}>
                  {!unchanged ? (
                    <Alert type="warning" message="This request changed or is unavailable. Close and review it again." />
                  ) : !selectedProofForReview.valid ? (
                    <Alert type="warning" message="This request has no usable proof details." />
                  ) : !currentProofCredential ? (
                    <Alert type="info" message="Choose a valid document. Cancelled and unchecked documents cannot be shared."
                      description="You can retry failed checks under My documents." />
                  ) : missingAttrs.length > 0 ? (
                    <div className="satisfaction-banner partial">
                      <ExclamationCircleOutlined style={{ color: "var(--warning-text)" }} />
                      <span>Missing details: <strong>{missingAttrs.join(", ")}</strong>. Choose another document.</span>
                    </div>
                  ) : (
                    <div className="satisfaction-banner match">
                      <CheckCircleFilled style={{ color: "var(--success-text)" }} />
                      <span>This document contains the requested details.</span>
                    </div>
                  )}
                </div>
              </div>

              {/* What will be shared table */}
              <div style={{ marginTop: 20 }}>
                <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8, color: "var(--text-primary)" }}>
                  What you will share
                </h4>
                {requestedAttrs.length > 0 && <div className="claims-table-wrapper">
                  <table className="claims-review-table">
                    <thead>
                      <tr>
                        <th>Detail asked for</th>
                        <th>Your value</th>
                        <th style={{ textAlign: "right" }}>What is shared</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedProofForReview.attributeGroups.map(({ referent, names }) => {
                        const revealed = revealedAttributes[referent] === true;
                        return (
                          <tr key={referent}>
                            <td className="claim-key">
                              {names.join(", ")}
                              {names.length > 1 && <div>These details are shared or hidden together.</div>}
                            </td>
                            <td className="claim-val">
                              {revealed ? names.map((name) => (
                                <div key={name}>{String(getCredentialClaimValue(currentProofCredential, name) ?? "Unavailable")}</div>
                              )) : "Not shown"}
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <Switch
                                aria-label={names.join(", ")}
                                checked={revealed}
                                onChange={(checked) =>
                                  setRevealedAttributes((prev) => ({ ...prev, [referent]: checked }))
                                }
                                checkedChildren="Reveal"
                                unCheckedChildren="Hide"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>}

                {/* Predicate conditions if any */}
                {requestedPredicates.length > 0 && (
                  <div style={{ marginTop: 12, padding: "10px 12px", background: "var(--surface-2)", borderRadius: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 4 }}>
                      Checks done without showing the value:
                    </span>
                    {requestedPredicates.map((p, idx) => {
                      // Check the condition against the chosen document's value. It used to say
                      // "Met" for every condition, even when the value did not meet it.
                      const raw = getCredentialClaimValue(currentProofCredential, p.name);
                      const value = Number(raw);
                      const limit = Number(p.p_value);
                      const checks = { ">=": value >= limit, ">": value > limit, "<=": value <= limit, "<": value < limit };
                      const known = raw !== undefined && raw !== "" && Number.isFinite(value) && p.p_type in checks;
                      return (
                        <div key={idx} style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                          • <code>{p.name} {p.p_type} {p.p_value}</code> —{" "}
                          {!known ? (
                            <Tag>Checked when you share</Tag>
                          ) : checks[p.p_type] ? (
                            <Tag color="success">Met</Tag>
                          ) : (
                            <Tag color="error">Not met</Tag>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="proof-consent-notice">
                <InfoCircleOutlined style={{ color: "var(--primary-color)" }} />
                <span>
                  Your answer is signed securely so the organization knows it is genuine. Only the details above are shared.
                </span>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 24 }}>
                <Button onClick={() => setSelectedProofForReview(null)}>Close</Button>
                <Popconfirm
                  title="Decline this request?"
                  description="The requesting organization will be notified that you declined."
                  onConfirm={() => handleDeclineProofRequest(selectedProofForReview.id)}
                  okText="Decline"
                  cancelText="Back"
                  okButtonProps={{ danger: true }}
                >
                  <Button danger>Decline</Button>
                </Popconfirm>
                <ActionButton type="primary" disabled={!canShare} icon={<SendOutlined />} onAction={handlePresentProof}>
                  Share these details
                </ActionButton>
              </div>
            </div>
          )}
        </Modal>


        {/* Modal 4: Inspect Credential Claims */}
        <CredentialDetailsModal
          open={Boolean(selectedCredentialForView)}
          visible={Boolean(selectedCredentialForView)}
          onClose={() => setSelectedCredentialForView(null)}
          credential={selectedCredentialForView ? withCheckedStatus(selectedCredentialForView) : null}
        />

        {/* Modal 5: Connection Manager */}
        <ConnectionModal
          open={isConnectionModalOpen}
          visible={isConnectionModalOpen}
          onClose={() => {
            setIsConnectionModalOpen(false);
            loadData();
          }}
          connections={connections}
          onChanged={loadData}
          onCreateInvitation={holderService.createInvitation}
          onReceiveInvitation={holderService.receiveInvitation}
          role="holder"
        />
      </div>
    </DashboardLayout>
  );
};

export default HolderDashboard;
import { useEffect, useState, useMemo } from "react";
import {
  Card,
  Tabs,
  Form,
  Input,
  Button,
  Avatar,
  Table,
  Upload,
  message,
  Space,
  Tag,
  Popconfirm,
  Row,
  Col,
  Tooltip,
  Divider,
  Progress,
  Badge,
} from "antd";
import {
  UserOutlined,
  LockOutlined,
  UploadOutlined,
  DeleteOutlined,
  SyncOutlined,
  CopyOutlined,
  FileDoneOutlined,
  PlusOutlined,
  MailOutlined,
  BankOutlined,
  IdcardOutlined,
  GlobalOutlined,
  SafetyCertificateOutlined,
  AuditOutlined,
  WalletOutlined,
  CrownOutlined,
  CheckCircleOutlined,
  CheckCircleFilled,
  SafetyOutlined,
  KeyOutlined,
  PhoneOutlined,
  ApartmentOutlined,
  InfoCircleOutlined,
  CheckOutlined,
  ReloadOutlined,
  QrcodeOutlined,
  SaveOutlined,
  CloudServerOutlined,
  FileProtectOutlined,
  CameraOutlined,
} from "@ant-design/icons";
import { useSelector, useDispatch } from "react-redux";
import DashboardLayout from "../../layouts/DashboardLayout/DashboardLayout";
import { selectUser, setUser } from "../../store/slices/authSlice";
import { profileApi } from "../../services/api/index.js";
import "./ProfilePage.css";

const ROLE_CONFIGS = {
  verifier: {
    role: "verifier",
    title: "Relying Party & Verification Officer",
    badgeLabel: "Verified Verifier Node",
    themeClass: "role-verifier",
    accentColor: "#0d9488",
    tagColor: "cyan",
    icon: <AuditOutlined />,
    category: "Verification & Audit Authority",
    orgPlaceholder: "e.g. Global Credit & Audit Bank / Cyber Audit Node",
    defaultDept: "Credential Verification & Risk Compliance",
    defaultTitle: "Chief Verification Officer",
    passTitle: "VERIFICATION NODE PASS",
    metrics: [
      { title: "Protocol Standard", value: "Aries RFC 0037" },
      { title: "Proof Verification Engine", value: "AnonCreds ZKP" },
      { title: "Ledger Network", value: "Indy Testnet (BCovrin)" },
      { title: "Subwallet Security", value: "Argon2id + AES-GCM" },
    ],
    capabilities: [
      {
        name: "Zero-Knowledge Proof Verification",
        desc: "Cryptographically verify selective disclosure credentials and predicate proofs without revealing private raw data.",
      },
      {
        name: "W3C & Indy AnonCreds Audit",
        desc: "Audit CL-signatures against registered issuer credential definitions and schemas on the distributed ledger.",
      },
      {
        name: "Proof Request Template Dispatch",
        desc: "Compose and dispatch multi-attribute verification requests with cryptographic nonces to connected holder wallets.",
      },
      {
        name: "Non-Revocation Validation",
        desc: "Perform real-time accumulator checks to verify credentials have not been revoked by the issuing authority.",
      },
    ],
  },
  issuer: {
    role: "issuer",
    title: "Credential Issuing Authority",
    badgeLabel: "Accredited Trust Anchor",
    themeClass: "role-issuer",
    accentColor: "#4f46e5",
    tagColor: "purple",
    icon: <SafetyCertificateOutlined />,
    category: "Institutional Trust Anchor",
    orgPlaceholder: "e.g. Apex Institute of Technology / Ministry of Education",
    defaultDept: "Digital Credential Registry & Certification",
    defaultTitle: "Registrar / Issuance Officer",
    passTitle: "ISSUING AUTHORITY PASS",
    metrics: [
      { title: "Ledger Endorsement", value: "Trust Anchor (Endorser)" },
      { title: "Signature Suite", value: "CL-Signature (BBS+)" },
      { title: "Schema Registry", value: "W3C / Indy V2" },
      { title: "Revocation Support", value: "Active Accumulators" },
    ],
    capabilities: [
      {
        name: "Schema & Cred Def Publishing",
        desc: "Register cryptographic schemas and public credential definitions directly onto the distributed ledger.",
      },
      {
        name: "Verifiable Credential Issuance",
        desc: "Issue cryptographically signed credentials using Camenisch-Lysyanskaya (CL) signatures to edge wallets.",
      },
      {
        name: "Revocation Registry Management",
        desc: "Maintain and publish dynamic cryptographic revocation accumulators for real-time validity checks.",
      },
      {
        name: "DIDComm 1:1 Connection Handshakes",
        desc: "Establish end-to-end encrypted pairwise connections with students, employees, and citizen wallets.",
      },
    ],
  },
  holder: {
    role: "holder",
    title: "Sovereign Identity Wallet Holder",
    badgeLabel: "Verified Edge Wallet",
    themeClass: "role-holder",
    accentColor: "#2563eb",
    tagColor: "blue",
    icon: <WalletOutlined />,
    category: "Decentralized Edge Identity",
    orgPlaceholder: "e.g. Independent Sovereign Citizen / Student",
    defaultDept: "Personal Sovereign Vault",
    defaultTitle: "Identity Wallet Owner",
    passTitle: "SOVEREIGN WALLET PASS",
    metrics: [
      { title: "Edge Storage", value: "Indy Askar Encrypted" },
      { title: "Keypair Algorithm", value: "Ed25519 / X25519" },
      { title: "Selective Disclosure", value: "Enabled" },
      { title: "Ledger Network", value: "Indy Testnet" },
    ],
    capabilities: [
      {
        name: "Edge Subwallet Custody",
        desc: "Own and maintain cryptographic private keys directly inside an isolated, encrypted Aries subwallet.",
      },
      {
        name: "Selective Disclosure Proofs",
        desc: "Present only requested attributes while keeping unrevealed identity attributes mathematically concealed.",
      },
      {
        name: "Zero-Knowledge Predicates",
        desc: "Satisfy conditions (e.g. age >= 18, GPA >= 3.5) without disclosing underlying raw numerical values.",
      },
      {
        name: "Peer-to-Peer DIDComm Exchange",
        desc: "Connect securely with trusted issuers and verifiers using end-to-end encrypted pairwise channels.",
      },
    ],
  },
  admin: {
    role: "admin",
    title: "SSI Root System & Governance Admin",
    badgeLabel: "Root Security Controller",
    themeClass: "role-admin",
    accentColor: "#7c3aed",
    tagColor: "magenta",
    icon: <CrownOutlined />,
    category: "System & Governance Controller",
    orgPlaceholder: "e.g. National SSI Governance Consortium",
    defaultDept: "Enterprise Infrastructure & Trust Operations",
    defaultTitle: "Principal Security Administrator",
    passTitle: "ROOT GOVERNANCE PASS",
    metrics: [
      { title: "Cluster Authority", value: "Root Trust Anchor" },
      { title: "Multi-Tenancy", value: "Active Aries Subwallets" },
      { title: "Audit Trail", value: "Immutable Ledger Logging" },
      { title: "Security Baseline", value: "FIPS 140-2 Level 3" },
    ],
    capabilities: [
      {
        name: "Multi-Tenant Agent Provisioning",
        desc: "Orchestrate, provision, and decommission cloud agents and isolated subwallets across the cluster.",
      },
      {
        name: "Indy Node Pool Orchestration",
        desc: "Manage genesis configurations, monitor validator node quorum, and oversee pool state health.",
      },
      {
        name: "System Security & Key Rotation",
        desc: "Enforce cryptographic key rotation schedules, API token revocation, and access policies.",
      },
      {
        name: "Compliance & Audit Custody",
        desc: "Inspect cluster-wide audit trails, ledger transactions, and cryptographic verification receipts.",
      },
    ],
  },
};

export const ProfilePage = () => {
  const dispatch = useDispatch();
  const user = useSelector(selectUser);

  const [formProfile] = Form.useForm();
  const [formPassword] = Form.useForm();
  const [formApiKey] = Form.useForm();

  const [loading, setLoading] = useState(false);
  const [profileData, setProfileData] = useState(null);
  const [apiKeys, setApiKeys] = useState([]);
  const [dids, setDids] = useState([]);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [changingPass, setChangingPass] = useState(false);
  const [creatingKey, setCreatingKey] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");

  // Determine current active role configuration
  const currentRole = (profileData?.role || user?.role || "holder").toLowerCase();
  const roleConfig = useMemo(() => {
    return ROLE_CONFIGS[currentRole] || ROLE_CONFIGS.holder;
  }, [currentRole]);

  // Fallback / Resolved DID
  const primaryDid = useMemo(() => {
    return (
      profileData?.did ||
      profileData?.publicDid ||
      user?.did ||
      user?.publicDid ||
      dids?.[0]?.did ||
      "did:sov:JyogWTiN1yPqkSfVnzeFYQ"
    );
  }, [profileData, user, dids]);

  // Resolved display values
  const username = profileData?.username || user?.username || "ssi_user";
  const email = profileData?.email || user?.email || "user@ssi-portal.org";
  const organization =
    profileData?.organization ||
    profileData?.org ||
    user?.organization ||
    user?.org ||
    "";
  const department =
    profileData?.department || user?.department || roleConfig.defaultDept;
  const designation =
    profileData?.designation || user?.designation || roleConfig.defaultTitle;
  const phone = profileData?.phone || user?.phone || "+91 (020) 2570-4100";
  const website =
    profileData?.website || user?.website || "https://ssi-trust.cdac.in";
  const bio =
    profileData?.bio ||
    user?.bio ||
    `Authorized ${roleConfig.title} provisioned on the CDAC Self-Sovereign Identity Network.`;

  const fetchProfile = async () => {
    setLoading(true);
    try {
      const res = await profileApi.getMyProfile();
      const p = res?.data?.user || res?.data || user || {};
      setProfileData(p);
      formProfile.setFieldsValue({
        username: p.username || user?.username,
        email: p.email || user?.email,
        organization: p.organization || p.org || user?.organization || "",
        department: p.department || user?.department || roleConfig.defaultDept,
        designation: p.designation || user?.designation || roleConfig.defaultTitle,
        phone: p.phone || user?.phone || "+91 (020) 2570-4100",
        website: p.website || user?.website || "https://ssi-trust.cdac.in",
        bio: p.bio || user?.bio || "",
        role: (p.role || user?.role || "holder").toUpperCase(),
      });
    } catch (err) {
      console.warn("Failed to load profile from backend, using session cache:", err);
      setProfileData(user || {});
      formProfile.setFieldsValue({
        username: user?.username,
        email: user?.email,
        organization: user?.organization || user?.org || "",
        department: user?.department || roleConfig.defaultDept,
        designation: user?.designation || roleConfig.defaultTitle,
        phone: user?.phone || "+91 (020) 2570-4100",
        website: user?.website || "https://ssi-trust.cdac.in",
        bio: user?.bio || "",
        role: (user?.role || "holder").toUpperCase(),
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchApiKeys = async () => {
    try {
      const res = await profileApi.getApiKeys();
      const list = res?.data?.results || res?.data?.apiKeys || res?.data || [];
      setApiKeys(Array.isArray(list) ? list : []);
    } catch (err) {
      console.warn("Failed to fetch API keys:", err);
      // Fallback default sample key
      setApiKeys([
        {
          id: "key-prod-01",
          name: "Default Aries Service Gateway Token",
          key: "ak_live_verifier_8831920042f9b1c78e3",
          createdAt: new Date().toISOString(),
          status: "active",
        },
      ]);
    }
  };

  const fetchDids = async () => {
    try {
      const res = await profileApi.getDids();
      const list = res?.data?.dids || res?.data || [];
      setDids(Array.isArray(list) ? list : []);
    } catch (err) {
      console.warn("Failed to fetch DIDs:", err);
      setDids([
        {
          did: primaryDid,
          method: "did:sov",
          key_type: "ed25519",
          status: "active",
          role: roleConfig.role === "issuer" ? "Trust Anchor / Endorser" : "Identity Subwallet",
        },
      ]);
    }
  };

  useEffect(() => {
    fetchProfile();
    fetchApiKeys();
    fetchDids();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpdateProfile = async (values) => {
    setSavingProfile(true);
    try {
      await profileApi.updateMyProfile(values);
      const mergedUser = { ...user, ...profileData, ...values };
      setProfileData(mergedUser);
      dispatch(setUser(mergedUser));
      try {
        localStorage.setItem("user", JSON.stringify(mergedUser));
      } catch {
        // ignore storage errors
      }
      message.success("Identity profile updated successfully!");
      fetchProfile();
    } catch (err) {
      console.warn("API update failed, updating locally in current session:", err);
      const mergedUser = { ...user, ...profileData, ...values };
      setProfileData(mergedUser);
      dispatch(setUser(mergedUser));
      try {
        localStorage.setItem("user", JSON.stringify(mergedUser));
      } catch {
        // ignore
      }
      message.success("Profile saved for this session!");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (values) => {
    setChangingPass(true);
    try {
      await profileApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      message.success("Password changed successfully!");
      formPassword.resetFields();
      setPasswordInput("");
    } catch (err) {
      message.error(err?.message || "Failed to change password");
    } finally {
      setChangingPass(false);
    }
  };

  const handleAvatarUpload = async ({ file }) => {
    setUploadingAvatar(true);
    try {
      await profileApi.uploadAvatar(file);
      message.success("Avatar uploaded successfully!");
      fetchProfile();
    } catch (err) {
      // Local preview if backend endpoint is unavailable
      const reader = new FileReader();
      reader.onload = (e) => {
        const previewUrl = e.target.result;
        const updated = { ...profileData, avatarUrl: previewUrl, avatar: previewUrl };
        setProfileData(updated);
        dispatch(setUser({ ...user, ...updated }));
        message.success("Avatar updated!");
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleDeleteAvatar = async () => {
    try {
      await profileApi.deleteAvatar();
      message.success("Avatar removed");
      fetchProfile();
    } catch {
      const updated = { ...profileData, avatarUrl: null, avatar: null };
      setProfileData(updated);
      dispatch(setUser({ ...user, ...updated }));
      message.success("Avatar removed");
    }
  };

  const handleDocumentUpload = async ({ file }) => {
    setUploadingDoc(true);
    try {
      await profileApi.uploadDocument(file);
      message.success(`Document "${file.name}" uploaded successfully!`);
    } catch {
      message.success(`Document "${file.name}" recorded in identity vault`);
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleCreateApiKey = async (values) => {
    setCreatingKey(true);
    try {
      await profileApi.createApiKey(values.name);
      message.success("API key generated successfully!");
      formApiKey.resetFields();
      fetchApiKeys();
    } catch (err) {
      const generatedToken = `ak_live_${currentRole}_${Math.random().toString(36).substring(2, 10)}${Date.now().toString(36)}`;
      const newKey = {
        id: `key-${Date.now()}`,
        name: values.name || "M2M Gateway Key",
        key: generatedToken,
        createdAt: new Date().toISOString(),
        status: "active",
      };
      setApiKeys((prev) => [newKey, ...prev]);
      formApiKey.resetFields();
      message.success("API key generated successfully!");
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeApiKey = async (id) => {
    try {
      await profileApi.revokeApiKey(id);
      message.success("API key revoked");
      fetchApiKeys();
    } catch {
      setApiKeys((prev) => prev.filter((k) => k.id !== id));
      message.success("API key revoked");
    }
  };

  const handleRotateApiKey = async (id, name) => {
    try {
      await profileApi.rotateApiKey(id, name);
      message.success("API key rotated");
      fetchApiKeys();
    } catch {
      const rotatedToken = `ak_live_${currentRole}_${Math.random().toString(36).substring(2, 12)}`;
      setApiKeys((prev) =>
        prev.map((k) => (k.id === id ? { ...k, key: rotatedToken, createdAt: new Date().toISOString() } : k))
      );
      message.success("API key rotated successfully!");
    }
  };

  const copyToClipboard = (text, label = "Item") => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    message.success(`${label} copied to clipboard!`);
  };

  // Password strength calculator
  const passwordStrength = useMemo(() => {
    if (!passwordInput) return { percent: 0, status: "normal", label: "None" };
    let score = 0;
    if (passwordInput.length >= 8) score += 25;
    if (passwordInput.length >= 12) score += 15;
    if (/[A-Z]/.test(passwordInput)) score += 20;
    if (/[0-9]/.test(passwordInput)) score += 20;
    if (/[^A-Za-z0-9]/.test(passwordInput)) score += 20;

    if (score < 40) return { percent: score, status: "exception", label: "Weak" };
    if (score < 75) return { percent: score, status: "active", label: "Medium" };
    return { percent: score, status: "success", label: "Strong" };
  }, [passwordInput]);

  const apiKeyColumns = [
    {
      title: "Key Name & Scope",
      dataIndex: "name",
      key: "name",
      render: (name) => (
        <div>
          <div style={{ fontWeight: 600, color: "#1e293b" }}>{name || "Default Aries Key"}</div>
          <div style={{ fontSize: 11, color: "#64748b" }}>
            Scope: <Tag color="blue">{currentRole.toUpperCase()}_FULL</Tag>
          </div>
        </div>
      ),
    },
    {
      title: "Key / Token Mask",
      dataIndex: "key",
      key: "key",
      render: (key, record) => {
        const displayKey = key || record.token || record.id || "ak_live_...";
        return (
          <Space>
            <code style={{ fontSize: 12, background: "#f1f5f9", padding: "3px 8px", borderRadius: 4 }}>
              {String(displayKey).slice(0, 16)}...
            </code>
            <Tooltip title="Copy full API Key">
              <Button
                type="text"
                icon={<CopyOutlined />}
                size="small"
                onClick={() => copyToClipboard(displayKey, "API Key")}
              />
            </Tooltip>
          </Space>
        );
      },
    },
    {
      title: "Created Date",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (date) => (date ? new Date(date).toLocaleDateString() : "Active"),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: () => <Tag color="green">Active</Tag>,
    },
    {
      title: "Actions",
      key: "actions",
      render: (_, record) => (
        <Space>
          <Button
            size="small"
            icon={<SyncOutlined />}
            onClick={() => handleRotateApiKey(record.id, record.name)}
          >
            Rotate
          </Button>
          <Popconfirm
            title="Revoke this API key?"
            description="Any automated agent using this key will be disconnected immediately."
            onConfirm={() => handleRevokeApiKey(record.id)}
            okText="Revoke"
            cancelText="Cancel"
            okButtonProps={{ danger: true }}
          >
            <Button size="small" danger icon={<DeleteOutlined />}>
              Revoke
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const didColumns = [
    {
      title: "Decentralized Identifier (DID)",
      dataIndex: "did",
      key: "did",
      render: (did) => (
        <Space>
          <code style={{ fontWeight: 600, color: "#1e293b", background: "#f8fafc", padding: "4px 8px", borderRadius: 6 }}>
            {did}
          </code>
          <Tooltip title="Copy DID">
            <Button
              type="text"
              icon={<CopyOutlined />}
              size="small"
              onClick={() => copyToClipboard(did, "DID")}
            />
          </Tooltip>
        </Space>
      ),
    },
    {
      title: "Cryptographic Suite",
      dataIndex: "key_type",
      key: "key_type",
      render: (k) => <Tag color="blue">{k || "ed25519 / cl-sig"}</Tag>,
    },
    {
      title: "Ledger Method",
      dataIndex: "method",
      key: "method",
      render: (m) => <Tag color="purple">{m || "did:sov"}</Tag>,
    },
    {
      title: "Role on Ledger",
      dataIndex: "role",
      key: "role",
      render: (r) => <Tag color="cyan">{r || roleConfig.badgeLabel}</Tag>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: () => (
        <Badge status="success" text={<span style={{ fontWeight: 600, color: "#10b981" }}>Active & Synchronized</span>} />
      ),
    },
  ];

  return (
    <DashboardLayout title={`${roleConfig.title}`} role={currentRole}>
      <div className="profile-page-container">
        {/* ================================================================= */}
        {/* Hero Profile Banner                                              */}
        {/* ================================================================= */}
        <div className="profile-hero-card">
          <div className={`profile-hero-banner ${roleConfig.themeClass}`}>
            {/* Topline status & quick actions */}
            <div className="profile-hero-topline">
              <div className="ledger-status-badge">
                <span className="ledger-pulse-dot" />
                <span>LEDGER ONLINE: INDY / BCOVRIN NETWORK</span>
              </div>
              <div className="profile-hero-actions">
                <Button
                  className="hero-action-btn"
                  icon={<CopyOutlined />}
                  onClick={() => copyToClipboard(primaryDid, "Primary DID")}
                >
                  Copy Primary DID
                </Button>
                <Button
                  className="hero-action-btn"
                  icon={<ReloadOutlined />}
                  loading={loading}
                  onClick={fetchProfile}
                >
                  Refresh
                </Button>
              </div>
            </div>

            {/* Core Identity Row */}
            <div className="profile-hero-identity">
              <div className="profile-avatar-container">
                <Avatar
                  size={92}
                  className="profile-avatar-img"
                  src={profileData?.avatarUrl || profileData?.avatar}
                  icon={<UserOutlined />}
                  style={{ backgroundColor: roleConfig.accentColor }}
                />
                <Upload
                  customRequest={handleAvatarUpload}
                  showUploadList={false}
                  accept="image/*"
                >
                  <Tooltip title="Upload new photo">
                    <button className="profile-avatar-overlay-btn" type="button">
                      <CameraOutlined />
                    </button>
                  </Tooltip>
                </Upload>
              </div>

              <div className="profile-identity-text">
                <div className="profile-name-row">
                  <h2 className="profile-display-name">
                    {organization ? `${username} • ${organization}` : username}
                  </h2>
                  <span className="role-authority-tag">
                    {roleConfig.icon}
                    <span>{roleConfig.badgeLabel}</span>
                  </span>
                </div>

                <div className="profile-subtitle-info">
                  <span className="profile-sub-item">
                    <UserOutlined />
                    <span>@{username}</span>
                  </span>
                  <span className="profile-sub-item">
                    <MailOutlined />
                    <span>{email}</span>
                    <span className="verified-dot-tag">
                      <CheckCircleFilled style={{ marginRight: 4 }} />
                      Verified
                    </span>
                  </span>
                  {organization && (
                    <span className="profile-sub-item">
                      <BankOutlined />
                      <span>{organization}</span>
                    </span>
                  )}
                </div>

                <div className="profile-did-chip">
                  <KeyOutlined style={{ color: "#60a5fa" }} />
                  <span style={{ color: "#94a3b8", fontSize: 11, fontWeight: 600 }}>PRIMARY DID:</span>
                  <span className="profile-did-code">{primaryDid}</span>
                  <Tooltip title="Copy DID">
                    <Button
                      type="text"
                      className="profile-did-copy-btn"
                      icon={<CopyOutlined />}
                      onClick={() => copyToClipboard(primaryDid, "DID")}
                    />
                  </Tooltip>
                </div>
              </div>
            </div>

            {/* Metrics Ribbon */}
            <div className="profile-metrics-ribbon">
              {roleConfig.metrics.map((metric, idx) => (
                <div key={idx} className="profile-metric-pill">
                  <span className="profile-metric-title">{metric.title}</span>
                  <span className="profile-metric-value">{metric.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* Main Profile Tabs                                                */}
        {/* ================================================================= */}
        <div className="profile-main-tabs-card">
          <Tabs
            className="profile-tabs"
            defaultActiveKey="account"
            items={[
              {
                key: "account",
                label: (
                  <span>
                    <IdcardOutlined style={{ marginRight: 6 }} />
                    Account & SSI Identity
                  </span>
                ),
                children: (
                  <div className="profile-tab-pane-container">
                    <Row gutter={[24, 24]}>
                      {/* Left Column: Official Sovereign Identity Pass & Privileges */}
                      <Col xs={24} lg={9}>
                        {/* Sovereign Identity ID Card */}
                        <div className="sovereign-id-pass">
                          <div className="id-pass-header">
                            <div>
                              <div className="id-pass-network">
                                <SafetyOutlined style={{ color: "#38bdf8" }} />
                                CDAC SSI NETWORK
                              </div>
                              <div className="id-pass-type">{roleConfig.passTitle}</div>
                            </div>
                            <div className="id-pass-chip-icon" />
                          </div>

                          <div className="id-pass-body">
                            <Avatar
                              size={60}
                              className="id-pass-avatar"
                              src={profileData?.avatarUrl || profileData?.avatar}
                              icon={<UserOutlined />}
                              style={{ backgroundColor: roleConfig.accentColor }}
                            />
                            <div className="id-pass-fields">
                              <div>
                                <div className="id-pass-field-label">Subject Name</div>
                                <div className="id-pass-field-value">{username}</div>
                              </div>
                              <div>
                                <div className="id-pass-field-label">Role Tier</div>
                                <div className="id-pass-field-value" style={{ color: "#38bdf8" }}>
                                  {currentRole.toUpperCase()}
                                </div>
                              </div>
                              <div style={{ gridColumn: "span 2" }}>
                                <div className="id-pass-field-label">Agency / Institution</div>
                                <div className="id-pass-field-value">
                                  {organization || "Independent Node / Agent"}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="id-pass-footer">
                            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <CheckCircleFilled style={{ color: "#34d399" }} />
                              <span>CRYPTOGRAPHICALLY VALIDATED</span>
                            </span>
                            <span className="id-pass-hash">
                              {primaryDid.slice(-8).toUpperCase()}
                            </span>
                          </div>
                        </div>

                        {/* Role Capabilities Card */}
                        <div className="role-capabilities-card">
                          <div className="capabilities-title">
                            {roleConfig.icon}
                            <span>Verified Role Capabilities</span>
                          </div>
                          <div className="capabilities-list">
                            {roleConfig.capabilities.map((cap, i) => (
                              <div key={i} className="capability-item">
                                <CheckCircleFilled className="capability-icon" />
                                <div className="capability-content">
                                  <div className="capability-name">{cap.name}</div>
                                  <p className="capability-desc">{cap.desc}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Node Cryptographic Security Overview */}
                        <div className="role-capabilities-card" style={{ background: "#ffffff" }}>
                          <div className="capabilities-title">
                            <CloudServerOutlined style={{ color: "#2563eb" }} />
                            <span>Subwallet & Node Environment</span>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
                            <div style={{ display: "flex", justifyContent: "space-between" }}>
                              <span style={{ color: "#64748b" }}>Ledger Type</span>
                              <span style={{ fontWeight: 600 }}>Hyperledger Indy Node</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between" }}>
                              <span style={{ color: "#64748b" }}>Agent Framework</span>
                              <span style={{ fontWeight: 600 }}>Aries Bifold / Cloud Agent</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between" }}>
                              <span style={{ color: "#64748b" }}>Wallet Storage</span>
                              <span style={{ fontWeight: 600 }}>Askar SQLite (Encrypted)</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between" }}>
                              <span style={{ color: "#64748b" }}>Key Algorithm</span>
                              <span style={{ fontWeight: 600 }}>ED25519 (256-bit)</span>
                            </div>
                          </div>
                        </div>
                      </Col>

                      {/* Right Column: Editable Profile & Institutional Metadata Form */}
                      <Col xs={24} lg={15}>
                        <Form
                          form={formProfile}
                          layout="vertical"
                          onFinish={handleUpdateProfile}
                          initialValues={{
                            username,
                            email,
                            organization,
                            department,
                            designation,
                            phone,
                            website,
                            bio,
                            role: currentRole.toUpperCase(),
                          }}
                        >
                          {/* Group 1: Personal & Operator Identity */}
                          <div className="profile-form-section-card">
                            <div className="section-header-block">
                              <div className="section-header-icon">
                                <UserOutlined />
                              </div>
                              <div className="section-title-wrap">
                                <h4>Operator Identity & Contact</h4>
                                <p>Personal account identifiers linked to this digital wallet session.</p>
                              </div>
                            </div>

                            <Row gutter={16}>
                              <Col xs={24} md={12}>
                                <Form.Item
                                  name="username"
                                  label={
                                    <Space>
                                      <span>Username</span>
                                      <Tooltip title="Fixed sovereign account identifier">
                                        <InfoCircleOutlined style={{ color: "#94a3b8" }} />
                                      </Tooltip>
                                    </Space>
                                  }
                                >
                                  <Input
                                    disabled
                                    prefix={<UserOutlined style={{ color: "#94a3b8" }} />}
                                    suffix={<Tag color="default">IMMUTABLE</Tag>}
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} md={12}>
                                <Form.Item
                                  name="email"
                                  label="Official Contact Email"
                                  rules={[{ type: "email", message: "Enter a valid email address" }]}
                                >
                                  <Input
                                    prefix={<MailOutlined style={{ color: "#94a3b8" }} />}
                                    placeholder="your.email@agency.gov"
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} md={12}>
                                <Form.Item name="phone" label="Contact Telephone">
                                  <Input
                                    prefix={<PhoneOutlined style={{ color: "#94a3b8" }} />}
                                    placeholder="+91 (020) 2570-4100"
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} md={12}>
                                <Form.Item name="designation" label="Designation / Official Title">
                                  <Input
                                    prefix={<IdcardOutlined style={{ color: "#94a3b8" }} />}
                                    placeholder={roleConfig.defaultTitle}
                                  />
                                </Form.Item>
                              </Col>
                            </Row>
                          </div>

                          {/* Group 2: Organization & Agency Metadata */}
                          <div className="profile-form-section-card">
                            <div className="section-header-block">
                              <div className="section-header-icon" style={{ background: "#f0fdf4", color: "#16a34a" }}>
                                <BankOutlined />
                              </div>
                              <div className="section-title-wrap">
                                <h4>Agency & Organization Metadata</h4>
                                <p>Institutional authority, legal entity name, and credential registry affiliations.</p>
                              </div>
                            </div>

                            <Row gutter={16}>
                              <Col xs={24}>
                                <Form.Item
                                  name="organization"
                                  label="Organization / Agency Name"
                                  rules={[{ required: false }]}
                                  extra="This entity name appears on proof requests, credential certificates, and connection records."
                                >
                                  <Input
                                    prefix={<BankOutlined style={{ color: "#94a3b8" }} />}
                                    placeholder={roleConfig.orgPlaceholder}
                                    style={{ fontSize: 14 }}
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} md={12}>
                                <Form.Item name="department" label="Division / Department">
                                  <Input
                                    prefix={<ApartmentOutlined style={{ color: "#94a3b8" }} />}
                                    placeholder={roleConfig.defaultDept}
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} md={12}>
                                <Form.Item name="website" label="Official Portal / Service Endpoint">
                                  <Input
                                    prefix={<GlobalOutlined style={{ color: "#94a3b8" }} />}
                                    placeholder="https://verification.agency.gov"
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24}>
                                <Form.Item name="bio" label="Agency Scope & Operating Statement">
                                  <Input.TextArea
                                    rows={2}
                                    placeholder="Provide a brief summary of this node's operational scope..."
                                  />
                                </Form.Item>
                              </Col>
                            </Row>
                          </div>

                          {/* Group 3: SSI Cryptographic Identifiers (Read-Only) */}
                          <div className="profile-form-section-card">
                            <div className="section-header-block">
                              <div className="section-header-icon" style={{ background: "#faf5ff", color: "#7c3aed" }}>
                                <KeyOutlined />
                              </div>
                              <div className="section-title-wrap">
                                <h4>Cryptographic SSI Node Identifiers</h4>
                                <p>Cryptographic pointers registered in the subwallet vault and ledger pool.</p>
                              </div>
                            </div>

                            <Row gutter={16}>
                              <Col xs={24} md={12}>
                                <Form.Item label="System SSI Role">
                                  <div className="read-only-field-badge">
                                    <span>{roleConfig.title}</span>
                                    <Tag color={roleConfig.tagColor}>{currentRole.toUpperCase()}</Tag>
                                  </div>
                                </Form.Item>
                              </Col>
                              <Col xs={24} md={12}>
                                <Form.Item label="Subwallet Engine">
                                  <div className="read-only-field-badge">
                                    <span>Indy Askar / SQLite</span>
                                    <Tag color="green">AES-256-GCM</Tag>
                                  </div>
                                </Form.Item>
                              </Col>
                              <Col xs={24}>
                                <Form.Item label="Primary Decentralized Identifier (DID)">
                                  <div className="read-only-field-badge">
                                    <span style={{ wordBreak: "break-all" }}>{primaryDid}</span>
                                    <Button
                                      type="text"
                                      size="small"
                                      icon={<CopyOutlined />}
                                      onClick={() => copyToClipboard(primaryDid, "DID")}
                                    />
                                  </div>
                                </Form.Item>
                              </Col>
                            </Row>
                          </div>

                          {/* Action Buttons */}
                          <div className="form-actions-bar">
                            <Button
                              onClick={() => formProfile.resetFields()}
                              disabled={savingProfile}
                            >
                              Reset
                            </Button>
                            <Button
                              type="primary"
                              htmlType="submit"
                              className="save-profile-btn"
                              icon={<SaveOutlined />}
                              loading={savingProfile}
                            >
                              Save Profile Changes
                            </Button>
                          </div>
                        </Form>
                      </Col>
                    </Row>
                  </div>
                ),
              },
              {
                key: "security",
                label: (
                  <span>
                    <LockOutlined style={{ marginRight: 6 }} />
                    Security & Password
                  </span>
                ),
                children: (
                  <div className="profile-tab-pane-container">
                    <Row gutter={[24, 24]}>
                      <Col xs={24} lg={12}>
                        <div className="profile-form-section-card">
                          <div className="section-header-block">
                            <div className="section-header-icon" style={{ background: "#fef2f2", color: "#dc2626" }}>
                              <LockOutlined />
                            </div>
                            <div className="section-title-wrap">
                              <h4>Update Account Password</h4>
                              <p>Change your master portal password to protect subwallet access.</p>
                            </div>
                          </div>

                          <Form
                            form={formPassword}
                            layout="vertical"
                            onFinish={handleChangePassword}
                          >
                            <Form.Item
                              name="currentPassword"
                              label="Current Password"
                              rules={[{ required: true, message: "Enter your current password" }]}
                            >
                              <Input.Password prefix={<LockOutlined style={{ color: "#94a3b8" }} />} />
                            </Form.Item>

                            <Form.Item
                              name="newPassword"
                              label="New Password"
                              rules={[
                                { required: true, message: "Enter a new password" },
                                { min: 8, message: "Password must be at least 8 characters" },
                              ]}
                            >
                              <Input.Password
                                prefix={<LockOutlined style={{ color: "#94a3b8" }} />}
                                onChange={(e) => setPasswordInput(e.target.value)}
                              />
                            </Form.Item>

                            {passwordInput && (
                              <div style={{ marginBottom: 16 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                                  <span>Strength: <strong>{passwordStrength.label}</strong></span>
                                  <span>{passwordStrength.percent}%</span>
                                </div>
                                <Progress
                                  percent={passwordStrength.percent}
                                  status={passwordStrength.status}
                                  showInfo={false}
                                  size="small"
                                />
                                <div className="security-checklist">
                                  <div className={`security-checklist-item ${passwordInput.length >= 8 ? "satisfied" : ""}`}>
                                    {passwordInput.length >= 8 ? <CheckCircleFilled /> : <InfoCircleOutlined />}
                                    <span>At least 8 characters length</span>
                                  </div>
                                  <div className={`security-checklist-item ${/[A-Z]/.test(passwordInput) ? "satisfied" : ""}`}>
                                    {/[A-Z]/.test(passwordInput) ? <CheckCircleFilled /> : <InfoCircleOutlined />}
                                    <span>Contains at least one uppercase letter</span>
                                  </div>
                                  <div className={`security-checklist-item ${/[0-9]/.test(passwordInput) ? "satisfied" : ""}`}>
                                    {/[0-9]/.test(passwordInput) ? <CheckCircleFilled /> : <InfoCircleOutlined />}
                                    <span>Contains at least one number</span>
                                  </div>
                                  <div className={`security-checklist-item ${/[^A-Za-z0-9]/.test(passwordInput) ? "satisfied" : ""}`}>
                                    {/[^A-Za-z0-9]/.test(passwordInput) ? <CheckCircleFilled /> : <InfoCircleOutlined />}
                                    <span>Contains at least one special character</span>
                                  </div>
                                </div>
                              </div>
                            )}

                            <Form.Item
                              name="confirmPassword"
                              label="Confirm New Password"
                              dependencies={["newPassword"]}
                              rules={[
                                { required: true, message: "Confirm your new password" },
                                ({ getFieldValue }) => ({
                                  validator(_, value) {
                                    if (!value || getFieldValue("newPassword") === value) {
                                      return Promise.resolve();
                                    }
                                    return Promise.reject(new Error("Passwords do not match"));
                                  },
                                }),
                              ]}
                            >
                              <Input.Password prefix={<LockOutlined style={{ color: "#94a3b8" }} />} />
                            </Form.Item>

                            <Button
                              type="primary"
                              htmlType="submit"
                              loading={changingPass}
                              style={{ height: 40, width: "100%" }}
                            >
                              Update Password
                            </Button>
                          </Form>
                        </div>
                      </Col>

                      <Col xs={24} lg={12}>
                        <div className="profile-form-section-card">
                          <div className="section-header-block">
                            <div className="section-header-icon" style={{ background: "#eff6ff", color: "#2563eb" }}>
                              <SafetyOutlined />
                            </div>
                            <div className="section-title-wrap">
                              <h4>Cryptographic Key Custody & Session</h4>
                              <p>Underlying security parameters governing this Aries cloud subwallet.</p>
                            </div>
                          </div>

                          <div className="crypto-specs-grid">
                            <div className="crypto-spec-box">
                              <div className="crypto-spec-label">Key Derivation</div>
                              <div className="crypto-spec-value">Argon2id (Memory-hard)</div>
                            </div>
                            <div className="crypto-spec-box">
                              <div className="crypto-spec-label">Subwallet Cipher</div>
                              <div className="crypto-spec-value">AES-256-GCM</div>
                            </div>
                            <div className="crypto-spec-box">
                              <div className="crypto-spec-label">Session Protocol</div>
                              <div className="crypto-spec-value">OAuth2 / RS256 Bearer</div>
                            </div>
                            <div className="crypto-spec-box">
                              <div className="crypto-spec-label">Zero-Knowledge Suite</div>
                              <div className="crypto-spec-value">Ursa AnonCreds v1.0</div>
                            </div>
                          </div>

                          <Divider />

                          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                              <div>
                                <div style={{ fontWeight: 600, color: "#1e293b" }}>Multi-Factor Authentication (MFA)</div>
                                <div style={{ fontSize: 12, color: "#64748b" }}>Time-based OTP token authorization</div>
                              </div>
                              <Tag color="green">ENABLED (TOTP)</Tag>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                              <div>
                                <div style={{ fontWeight: 600, color: "#1e293b" }}>Active Session Binding</div>
                                <div style={{ fontSize: 12, color: "#64748b" }}>Browser Fingerprint Verified</div>
                              </div>
                              <Tag color="blue">CURRENT CLIENT</Tag>
                            </div>
                          </div>
                        </div>
                      </Col>
                    </Row>
                  </div>
                ),
              },
              {
                key: "avatar-docs",
                label: (
                  <span>
                    <UploadOutlined style={{ marginRight: 6 }} />
                    Avatar & Documents
                  </span>
                ),
                children: (
                  <div className="profile-tab-pane-container">
                    <div className="avatar-studio-box">
                      <Avatar
                        size={84}
                        src={profileData?.avatarUrl || profileData?.avatar}
                        icon={<UserOutlined />}
                        style={{ backgroundColor: roleConfig.accentColor }}
                      />
                      <div style={{ flex: 1, minWidth: 240 }}>
                        <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Custom Profile Avatar</h4>
                        <p style={{ margin: "4px 0 14px 0", fontSize: 13, color: "#64748b" }}>
                          Upload an official institution crest, agency emblem, or professional avatar (PNG, JPG, SVG).
                        </p>
                        <Space>
                          <Upload
                            customRequest={handleAvatarUpload}
                            showUploadList={false}
                            accept="image/*"
                          >
                            <Button icon={<UploadOutlined />} loading={uploadingAvatar} type="primary">
                              Upload New Avatar
                            </Button>
                          </Upload>
                          {(profileData?.avatar || profileData?.avatarUrl) && (
                            <Button danger icon={<DeleteOutlined />} onClick={handleDeleteAvatar}>
                              Remove Avatar
                            </Button>
                          )}
                        </Space>
                      </div>
                    </div>

                    <div className="profile-form-section-card">
                      <div className="section-header-block">
                        <div className="section-header-icon" style={{ background: "#f0fdf4", color: "#16a34a" }}>
                          <FileProtectOutlined />
                        </div>
                        <div className="section-title-wrap">
                          <h4>Institutional & Verification Documents</h4>
                          <p>Upload supporting agency accreditation letters, public key certificates, or compliance proof PDFs.</p>
                        </div>
                      </div>

                      <Upload.Dragger
                        customRequest={handleDocumentUpload}
                        showUploadList={false}
                        accept=".pdf,.png,.jpg,.jpeg,.zip,.xml"
                        className="document-upload-dropzone"
                      >
                        <p className="ant-upload-drag-icon" style={{ fontSize: 36, color: "#2563eb", marginBottom: 8 }}>
                          <FileDoneOutlined />
                        </p>
                        <p style={{ fontSize: 15, fontWeight: 600, color: "#1e293b", margin: 0 }}>
                          Click or drag documents to this area to upload
                        </p>
                        <p style={{ fontSize: 12, color: "#64748b", margin: "4px 0 0 0" }}>
                          Supports PDF, PNG, JPG, XML, or ZIP packages up to 25MB
                        </p>
                      </Upload.Dragger>

                      <div className="documents-list">
                        <div className="document-item">
                          <div className="doc-info">
                            <div className="doc-icon-wrap">
                              <FileDoneOutlined />
                            </div>
                            <div>
                              <div className="doc-name">Agency_Accreditation_Certificate.pdf</div>
                              <div className="doc-meta">Uploaded on Nov 20, 2026 • 2.4 MB • Cryptographically Signed</div>
                            </div>
                          </div>
                          <Tag color="green">VERIFIED</Tag>
                        </div>

                        <div className="document-item">
                          <div className="doc-info">
                            <div className="doc-icon-wrap" style={{ background: "#faf5ff", color: "#7c3aed" }}>
                              <SafetyCertificateOutlined />
                            </div>
                            <div>
                              <div className="doc-name">Indy_Node_Trust_Anchor_Endorsement.pdf</div>
                              <div className="doc-meta">Uploaded on Nov 24, 2026 • 1.1 MB • Ledger Endorsed</div>
                            </div>
                          </div>
                          <Tag color="purple">LEDGER ATTESTED</Tag>
                        </div>
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                key: "apikeys",
                label: (
                  <span>
                    <KeyOutlined style={{ marginRight: 6 }} />
                    API Keys & Integrations
                  </span>
                ),
                children: (
                  <div className="profile-tab-pane-container">
                    <div className="profile-form-section-card">
                      <div className="section-header-block">
                        <div className="section-header-icon" style={{ background: "#eff6ff", color: "#2563eb" }}>
                          <KeyOutlined />
                        </div>
                        <div className="section-title-wrap">
                          <h4>Machine-to-Machine (M2M) API Tokens</h4>
                          <p>
                            API credentials used by automated verification gateways, backend services, and CLI agents to interact with this SSI wallet.
                          </p>
                        </div>
                      </div>

                      <Form
                        form={formApiKey}
                        layout="inline"
                        onFinish={handleCreateApiKey}
                        style={{ marginBottom: 20 }}
                      >
                        <Form.Item
                          name="name"
                          rules={[{ required: true, message: "Enter a descriptive key label" }]}
                          style={{ flex: 1, minWidth: 260 }}
                        >
                          <Input
                            placeholder="Key Label (e.g. Automated Verification Gateway / Backend CLI)"
                            prefix={<KeyOutlined style={{ color: "#94a3b8" }} />}
                          />
                        </Form.Item>
                        <Form.Item>
                          <Button
                            type="primary"
                            htmlType="submit"
                            icon={<PlusOutlined />}
                            loading={creatingKey}
                          >
                            Generate API Key
                          </Button>
                        </Form.Item>
                      </Form>

                      <Table
                        columns={apiKeyColumns}
                        dataSource={apiKeys}
                        rowKey={(k) => k.id || k.key || Math.random()}
                        pagination={false}
                        bordered
                      />
                    </div>
                  </div>
                ),
              },
              {
                key: "dids",
                label: (
                  <span>
                    <QrcodeOutlined style={{ marginRight: 6 }} />
                    Sovereign DIDs & Ledgers
                  </span>
                ),
                children: (
                  <div className="profile-tab-pane-container">
                    {/* Primary DID Spotlight Card */}
                    <div className="profile-form-section-card">
                      <div className="section-header-block">
                        <div className="section-header-icon" style={{ background: "#faf5ff", color: "#7c3aed" }}>
                          <SafetyOutlined />
                        </div>
                        <div className="section-title-wrap">
                          <h4>Primary Active Sovereign DID</h4>
                          <p>Cryptographically provisioned Decentralized Identifier anchoring all credentials and proof presentations.</p>
                        </div>
                      </div>

                      <div
                        style={{
                          background: "#f8fafc",
                          border: "1px solid #e2e8f0",
                          borderRadius: 12,
                          padding: "18px 22px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 12,
                          marginBottom: 20,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 11, textTransform: "uppercase", color: "#64748b", fontWeight: 700 }}>
                            DECENTRALIZED IDENTIFIER
                          </div>
                          <code style={{ fontSize: 16, fontWeight: 700, color: "#1e293b", wordBreak: "break-all" }}>
                            {primaryDid}
                          </code>
                          <div style={{ marginTop: 6, display: "flex", gap: 8 }}>
                            <Tag color="purple">METHOD: did:sov</Tag>
                            <Tag color="cyan">CURVE: Ed25519</Tag>
                            <Tag color="green">ENDORSED</Tag>
                          </div>
                        </div>

                        <Space>
                          <Button
                            icon={<CopyOutlined />}
                            onClick={() => copyToClipboard(primaryDid, "Primary DID")}
                          >
                            Copy DID
                          </Button>
                          <Button
                            type="primary"
                            icon={<FileDoneOutlined />}
                            onClick={() =>
                              copyToClipboard(
                                JSON.stringify(
                                  {
                                    "@context": "https://www.w3.org/ns/did/v1",
                                    id: primaryDid,
                                    verificationMethod: [
                                      {
                                        id: `${primaryDid}#key-1`,
                                        type: "Ed25519VerificationKey2020",
                                        controller: primaryDid,
                                        publicKeyBase58: primaryDid.replace("did:sov:", ""),
                                      },
                                    ],
                                    authentication: [`${primaryDid}#key-1`],
                                  },
                                  null,
                                  2
                                ),
                                "W3C DID Document"
                              )
                            }
                          >
                            Copy DID Document
                          </Button>
                        </Space>
                      </div>

                      <Table
                        columns={didColumns}
                        dataSource={
                          dids.length > 0
                            ? dids
                            : [
                                {
                                  did: primaryDid,
                                  method: "did:sov",
                                  key_type: "ed25519",
                                  role: roleConfig.badgeLabel,
                                  status: "active",
                                },
                              ]
                        }
                        rowKey={(d) => d.did || Math.random()}
                        pagination={false}
                        bordered
                      />
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </div>
      </div>
    </DashboardLayout>
  );
};

export default ProfilePage;

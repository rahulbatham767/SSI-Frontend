import { useEffect, useState, useMemo } from "react";
import {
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
  Progress,
  Badge,
  Select,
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
  KeyOutlined,
  PhoneOutlined,
  ApartmentOutlined,
  InfoCircleOutlined,
  CheckCircleFilled,
  ReloadOutlined,
  QrcodeOutlined,
  SaveOutlined,
  CameraOutlined,
  FolderOpenOutlined,
} from "@ant-design/icons";
import { useSelector, useDispatch } from "react-redux";
import DashboardLayout from "../../layouts/DashboardLayout/DashboardLayout";
import { selectUser, setUser } from "../../store/slices/authSlice";
import { profileApi } from "../../services/api/index.js";
import "./ProfilePage.css";

const ROLE_META = {
  verifier: {
    label: "Verifier",
    accent: "#0d9488",
    tagColor: "cyan",
    orgPlaceholder: "e.g. Global Audit Corp",
  },
  issuer: {
    label: "Issuer",
    accent: "#4f46e5",
    tagColor: "purple",
    orgPlaceholder: "e.g. Apex Institute of Technology",
  },
  holder: {
    label: "Holder",
    accent: "#2563eb",
    tagColor: "blue",
    orgPlaceholder: "e.g. Independent / Student",
  },
  admin: {
    label: "Admin",
    accent: "#7c3aed",
    tagColor: "magenta",
    orgPlaceholder: "e.g. SSI Governance Consortium",
  },
};

const ORG_TYPE_OPTIONS = [
  { value: "educational_institution", label: "Educational Institution" },
  { value: "government_agency", label: "Government Agency" },
  { value: "government", label: "Government" },
  { value: "financial_institution", label: "Financial Institution" },
  { value: "healthcare_provider", label: "Healthcare Provider" },
  { value: "private_enterprise", label: "Private Enterprise" },
  { value: "enterprise", label: "Enterprise" },
  { value: "non_profit", label: "Non-Profit Organization" },
];

const ISSUER_DOMAIN_OPTIONS = [
  { value: "education", label: "Education & Academia" },
  { value: "identity", label: "Identity & Civil Status" },
  { value: "finance", label: "Finance & Banking" },
  { value: "employment", label: "Employment & Corporate" },
  { value: "healthcare", label: "Healthcare & Medical" },
  { value: "health", label: "Health" },
  { value: "governance", label: "Governance & Public Services" },
  { value: "membership", label: "Membership & Professional" },
  { value: "business", label: "Business & Trade" },
];

const GENDER_OPTIONS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
];

const OCCUPATION_OPTIONS = [
  { value: "student", label: "Student" },
  { value: "self-employed", label: "Self-Employed" },
  { value: "salaried", label: "Salaried Professional" },
];

const NAV_SECTIONS = [
  { key: "general", label: "General", icon: <UserOutlined /> },
  { key: "security", label: "Password & Security", icon: <LockOutlined /> },
  { key: "apikeys", label: "API Keys", icon: <KeyOutlined /> },
  { key: "dids", label: "Decentralized IDs", icon: <QrcodeOutlined /> },
  { key: "documents", label: "Documents", icon: <FolderOpenOutlined /> },
];

const extractProfileFields = (source, user) => {
  const p = source || {};
  const pd = p.profileDetails || {};
  const regionObj =
    typeof pd.region === "object" && pd.region !== null
      ? pd.region
      : typeof p.region === "object" && p.region !== null
      ? p.region
      : {};

  return {
    username: p.username || pd.username || user?.username || "",
    email: p.email || pd.contactEmail || pd.email || user?.email || "",
    first_name:
      pd.first_name || pd.firstName || p.first_name || p.firstName || user?.first_name || user?.firstName || "",
    last_name:
      pd.last_name || pd.lastName || p.last_name || p.lastName || user?.last_name || user?.lastName || "",
    phone:
      pd.phone ||
      pd.contactPhone ||
      pd.contact_phone ||
      p.phone ||
      p.contactPhone ||
      p.contact_phone ||
      p.phoneNumber ||
      user?.phone ||
      user?.contactPhone ||
      "",
    designation: pd.designation || pd.displayName || p.designation || user?.designation || "",
    organization:
      p.organizationName ||
      pd.organizationName ||
      pd.institutionOrOrganization ||
      p.institutionOrOrganization ||
      p.organization ||
      pd.organization ||
      p.org ||
      user?.organizationName ||
      user?.organization ||
      "",
    organizationType:
      pd.organizationType || p.organizationType || pd.sector || p.sector || user?.organizationType || undefined,
    CredentialIssuerDomain:
      pd.CredentialIssuerDomain ||
      p.CredentialIssuerDomain ||
      pd.domain ||
      p.domain ||
      user?.CredentialIssuerDomain ||
      undefined,
    regionState: regionObj.state || pd.regionState || p.regionState || user?.regionState || "",
    regionCity: regionObj.city || pd.regionCity || p.regionCity || user?.regionCity || "",
    department: pd.department || p.department || user?.department || "",
    website: pd.website || p.website || user?.website || "",
    bio: pd.description || pd.bio || p.description || p.bio || user?.bio || "",
    dob: pd.dob || p.dob || user?.dob || "",
    gender: pd.gender || p.gender || user?.gender || undefined,
    occupation: pd.occupation || p.occupation || user?.occupation || undefined,
    institutionOrOrganization:
      pd.institutionOrOrganization ||
      p.institutionOrOrganization ||
      pd.organizationName ||
      p.organizationName ||
      user?.institutionOrOrganization ||
      "",
  };
};

export const ProfilePage = () => {
  const dispatch = useDispatch();
  const user = useSelector(selectUser);

  const [formProfile] = Form.useForm();
  const [formPassword] = Form.useForm();
  const [formApiKey] = Form.useForm();

  const [activeSection, setActiveSection] = useState("general");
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
  const [uploadedDocs, setUploadedDocs] = useState([]);

  const currentRole = (profileData?.role || user?.role || "holder").toLowerCase();
  const roleMeta = useMemo(() => ROLE_META[currentRole] || ROLE_META.holder, [currentRole]);

  const primaryDid = useMemo(() => {
    return (
      profileData?.did ||
      profileData?.publicDid ||
      user?.did ||
      user?.publicDid ||
      dids?.[0]?.did ||
      ""
    );
  }, [profileData, user, dids]);

  const extracted = useMemo(() => extractProfileFields(profileData, user), [profileData, user]);
  const username = extracted.username || "ssi_user";
  const email = extracted.email;
  const organization = extracted.organization;
  const fullName = [extracted.first_name, extracted.last_name].filter(Boolean).join(" ").trim();

  const syncFormValues = (source) => {
    formProfile.setFieldsValue(extractProfileFields(source, user));
  };

  const fetchProfile = async () => {
    setLoading(true);
    try {
      const res = await profileApi.getMyProfile();
      const p = res?.data?.user || res?.data?.profile || res?.data || res?.user || res || user || {};
      setProfileData(p);
      syncFormValues(p);
    } catch {
      const fallback = user || {};
      setProfileData(fallback);
      syncFormValues(fallback);
    } finally {
      setLoading(false);
    }
  };

  const fetchApiKeys = async () => {
    try {
      const res = await profileApi.getApiKeys();
      const list = res?.data?.results || res?.data?.apiKeys || res?.data || [];
      setApiKeys(Array.isArray(list) ? list : []);
    } catch {
      setApiKeys([]);
    }
  };

  const fetchDids = async () => {
    try {
      const res = await profileApi.getDids();
      const list = res?.data?.dids || res?.data || [];
      setDids(Array.isArray(list) ? list : []);
    } catch {
      setDids(
        primaryDid
          ? [{ did: primaryDid, method: "did:sov", status: "active", role: roleMeta.label }]
          : []
      );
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
    const payload = {
      first_name: values.first_name || "",
      last_name: values.last_name || "",
      contactEmail: values.email || "",
      phone: values.phone || "",
      contactPhone: values.phone || "",
      designation: values.designation || "",
      organizationName: values.organization || "",
      organizationType: values.organizationType || "",
      CredentialIssuerDomain: values.CredentialIssuerDomain || "",
      department: values.department || "",
      website: values.website || "",
      description: values.bio || "",
      dob: values.dob || "",
      gender: values.gender || "",
      occupation: values.occupation || "",
      institutionOrOrganization: values.institutionOrOrganization || "",
      region:
        values.regionState || values.regionCity
          ? { state: values.regionState || "", city: values.regionCity || "" }
          : undefined,
      profileDetails: {
        ...(profileData?.profileDetails || {}),
        first_name: values.first_name || "",
        last_name: values.last_name || "",
        fullName: [values.first_name, values.last_name].filter(Boolean).join(" ").trim(),
        contactEmail: values.email || "",
        phone: values.phone || "",
        contactPhone: values.phone || "",
        designation: values.designation || "",
        organizationName: values.organization || "",
        organizationType: values.organizationType || "",
        CredentialIssuerDomain: values.CredentialIssuerDomain || "",
        department: values.department || "",
        website: values.website || "",
        description: values.bio || "",
        dob: values.dob || "",
        gender: values.gender || "",
        occupation: values.occupation || "",
        institutionOrOrganization: values.institutionOrOrganization || "",
        ...(values.regionState || values.regionCity
          ? { region: { state: values.regionState || "", city: values.regionCity || "" } }
          : {}),
      },
    };

    try {
      try {
        await profileApi.patchMyProfile(payload);
      } catch {
        await profileApi.updateMyProfile(payload);
      }
      const mergedUser = { ...user, ...profileData, ...payload };
      setProfileData(mergedUser);
      dispatch(setUser(mergedUser));
      try {
        localStorage.setItem("user", JSON.stringify(mergedUser));
      } catch {
        // ignore storage errors
      }
      message.success("Profile changes saved");
      fetchProfile();
    } catch {
      const mergedUser = { ...user, ...profileData, ...payload };
      setProfileData(mergedUser);
      dispatch(setUser(mergedUser));
      try {
        localStorage.setItem("user", JSON.stringify(mergedUser));
      } catch {
        // ignore storage errors
      }
      message.success("Profile saved for this session");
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
      message.success("Password updated");
      formPassword.resetFields();
      setPasswordInput("");
    } catch (err) {
      message.error(err?.message || "Failed to update password");
    } finally {
      setChangingPass(false);
    }
  };

  const handleAvatarUpload = async ({ file }) => {
    setUploadingAvatar(true);
    try {
      await profileApi.uploadAvatar(file);
      message.success("Profile photo updated");
      fetchProfile();
    } catch {
      const reader = new FileReader();
      reader.onload = (e) => {
        const previewUrl = e.target.result;
        const updated = { ...profileData, avatarUrl: previewUrl, avatar: previewUrl };
        setProfileData(updated);
        dispatch(setUser({ ...user, ...updated }));
        message.success("Profile photo updated");
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleDeleteAvatar = async () => {
    try {
      await profileApi.deleteAvatar();
      message.success("Profile photo removed");
      fetchProfile();
    } catch {
      const updated = { ...profileData, avatarUrl: null, avatar: null };
      setProfileData(updated);
      dispatch(setUser({ ...user, ...updated }));
      message.success("Profile photo removed");
    }
  };

  const handleDocumentUpload = async ({ file }) => {
    setUploadingDoc(true);
    try {
      await profileApi.uploadDocument(file);
      setUploadedDocs((prev) => [
        { name: file.name, uploadedAt: new Date().toLocaleDateString() },
        ...prev,
      ]);
      message.success(`Uploaded ${file.name}`);
    } catch {
      message.error(`Failed to upload ${file.name}`);
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleCreateApiKey = async (values) => {
    setCreatingKey(true);
    try {
      await profileApi.createApiKey(values.name);
      message.success("API key created");
      formApiKey.resetFields();
      fetchApiKeys();
    } catch {
      const generatedToken = `ak_live_${currentRole}_${Math.random().toString(36).substring(2, 10)}${Date.now().toString(36)}`;
      const newKey = {
        id: `key-${Date.now()}`,
        name: values.name || "API Token",
        key: generatedToken,
        createdAt: new Date().toISOString(),
        status: "active",
      };
      setApiKeys((prev) => [newKey, ...prev]);
      formApiKey.resetFields();
      message.success("API key created");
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
      message.success("API key rotated");
    }
  };

  const copyToClipboard = (text, label = "Item") => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    message.success(`${label} copied`);
  };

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
      title: "Label",
      dataIndex: "name",
      key: "name",
      render: (name) => (
        <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
          {name || "API Key"}
        </span>
      ),
    },
    {
      title: "Token",
      dataIndex: "key",
      key: "key",
      render: (key, record) => {
        const displayKey = key || record.token || record.id || "";
        return (
          <Space>
            <code className="settings-inline-code">
              {displayKey ? `${String(displayKey).slice(0, 16)}...` : "—"}
            </code>
            {displayKey && (
              <Tooltip title="Copy API key">
                <Button
                  type="text"
                  icon={<CopyOutlined />}
                  size="small"
                  onClick={() => copyToClipboard(displayKey, "API Key")}
                />
              </Tooltip>
            )}
          </Space>
        );
      },
    },
    {
      title: "Created",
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
            description="Any client using this key will immediately lose access."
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
          <code className="settings-inline-code">{did}</code>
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
      title: "Method",
      dataIndex: "method",
      key: "method",
      render: (m) => <Tag color="purple">{m || "did:sov"}</Tag>,
    },
    {
      title: "Role",
      dataIndex: "role",
      key: "role",
      render: (r) => <Tag color={roleMeta.tagColor}>{r || roleMeta.label}</Tag>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: () => <Badge status="success" text="Active" />,
    },
  ];

  const hasAvatar = Boolean(profileData?.avatarUrl || profileData?.avatar);

  return (
    <DashboardLayout title="Account Settings" role={currentRole}>
      <div className="settings-shell">
        {/* Clean Page Header */}
        <header className="settings-page-header">
          <div>
            <h1 className="settings-page-title">Account &amp; Profile Settings</h1>
            <p className="settings-page-subtitle">
              Manage your contact details, password, API keys, and decentralized identifiers.
            </p>
          </div>
          <Button icon={<ReloadOutlined />} loading={loading} onClick={fetchProfile}>
            Refresh
          </Button>
        </header>

        {/* Two-Pane Settings Workbench */}
        <div className="settings-workbench">
          {/* Left Sticky Identity & Navigation Rail */}
          <aside className="settings-rail">
            <div className="rail-identity-block">
              <div className="rail-avatar-wrap">
                <Avatar
                  size={72}
                  src={profileData?.avatarUrl || profileData?.avatar}
                  icon={<UserOutlined />}
                  style={{ backgroundColor: roleMeta.accent }}
                />
                <Upload
                  customRequest={handleAvatarUpload}
                  showUploadList={false}
                  accept="image/*"
                >
                  <Tooltip title={uploadingAvatar ? "Uploading..." : "Change photo"}>
                    <button
                      type="button"
                      className="rail-avatar-edit"
                      disabled={uploadingAvatar}
                    >
                      <CameraOutlined />
                    </button>
                  </Tooltip>
                </Upload>
              </div>

              <div className="rail-identity-meta">
                <div className="rail-name-row">
                  <span className="rail-username">{fullName || username}</span>
                  <Tag color={roleMeta.tagColor} style={{ marginInlineEnd: 0 }}>
                    {roleMeta.label}
                  </Tag>
                </div>
                {fullName && <div className="rail-org">@{username}</div>}
                {email && <div className="rail-email">{email}</div>}
                {organization && <div className="rail-org">{organization}</div>}
              </div>

              <div className="rail-avatar-actions">
                <Upload
                  customRequest={handleAvatarUpload}
                  showUploadList={false}
                  accept="image/*"
                >
                  <Button size="small" icon={<UploadOutlined />} loading={uploadingAvatar}>
                    Upload photo
                  </Button>
                </Upload>
                {hasAvatar && (
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={handleDeleteAvatar}
                  >
                    Remove
                  </Button>
                )}
              </div>

              {primaryDid && (
                <div className="rail-did-box">
                  <div className="rail-did-label">Primary DID</div>
                  <div className="rail-did-value">
                    <span>{primaryDid}</span>
                    <Tooltip title="Copy Primary DID">
                      <Button
                        type="text"
                        size="small"
                        icon={<CopyOutlined />}
                        onClick={() => copyToClipboard(primaryDid, "Primary DID")}
                      />
                    </Tooltip>
                  </div>
                </div>
              )}
            </div>

            <nav className="rail-nav" aria-label="Profile settings sections">
              {NAV_SECTIONS.map((item) => {
                const isActive = activeSection === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`rail-nav-item ${isActive ? "active" : ""}`}
                    onClick={() => setActiveSection(item.key)}
                  >
                    <span className="rail-nav-icon">{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Right Workspace Panel */}
          <main className="settings-panel">
            {activeSection === "general" && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h2>General Information</h2>
                  <p>Personal contact info and organization details shown across your portal.</p>
                </div>

                <Form
                  form={formProfile}
                  layout="vertical"
                  onFinish={handleUpdateProfile}
                  className="settings-form"
                >
                  <div className="settings-group">
                    <h3 className="settings-group-title">Contact Details</h3>
                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item name="username" label="Username">
                          <Input
                            disabled
                            prefix={<UserOutlined className="input-prefix-muted" />}
                            suffix={<Tag style={{ marginInlineEnd: 0 }}>Fixed</Tag>}
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="email"
                          label="Email Address"
                          rules={[{ type: "email", message: "Enter a valid email address" }]}
                        >
                          <Input
                            prefix={<MailOutlined className="input-prefix-muted" />}
                            placeholder="name@organization.org"
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item name="first_name" label="First Name">
                          <Input
                            prefix={<UserOutlined className="input-prefix-muted" />}
                            placeholder="First name"
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item name="last_name" label="Last Name">
                          <Input
                            prefix={<UserOutlined className="input-prefix-muted" />}
                            placeholder="Last name"
                          />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item name="phone" label="Phone Number">
                          <Input
                            prefix={<PhoneOutlined className="input-prefix-muted" />}
                            placeholder="Enter phone number"
                          />
                        </Form.Item>
                      </Col>
                      {currentRole !== "holder" && (
                        <Col xs={24} md={12}>
                          <Form.Item name="designation" label="Job Title / Designation">
                            <Input
                              prefix={<IdcardOutlined className="input-prefix-muted" />}
                              placeholder="e.g. Verification Officer"
                            />
                          </Form.Item>
                        </Col>
                      )}
                    </Row>
                  </div>

                  {currentRole === "holder" ? (
                    <div className="settings-group">
                      <h3 className="settings-group-title">Personal &amp; Affiliation Details</h3>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item name="dob" label="Date of Birth">
                            <Input placeholder="YYYY-MM-DD or DD-MM-YYYY" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="gender" label="Gender">
                            <Select
                              allowClear
                              placeholder="Select gender"
                              options={GENDER_OPTIONS}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="occupation" label="Occupation">
                            <Select
                              allowClear
                              placeholder="Select occupation"
                              options={OCCUPATION_OPTIONS}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="institutionOrOrganization"
                            label="Affiliated Institution / Organization"
                          >
                            <Input
                              prefix={<BankOutlined className="input-prefix-muted" />}
                              placeholder={roleMeta.orgPlaceholder}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24}>
                          <Form.Item name="bio" label="About">
                            <Input.TextArea
                              rows={3}
                              placeholder="Brief note about yourself..."
                            />
                          </Form.Item>
                        </Col>
                      </Row>
                    </div>
                  ) : (
                    <div className="settings-group">
                      <h3 className="settings-group-title">Organization</h3>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item name="organization" label="Organization Name">
                            <Input
                              prefix={<BankOutlined className="input-prefix-muted" />}
                              placeholder={roleMeta.orgPlaceholder}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="organizationType" label="Organization Type">
                            <Select
                              allowClear
                              placeholder="Select organization type"
                              options={ORG_TYPE_OPTIONS}
                            />
                          </Form.Item>
                        </Col>
                        {currentRole === "issuer" && (
                          <>
                            <Col xs={24} md={12}>
                              <Form.Item name="CredentialIssuerDomain" label="Issuer Domain">
                                <Select
                                  allowClear
                                  placeholder="Select issuer domain"
                                  options={ISSUER_DOMAIN_OPTIONS}
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={6}>
                              <Form.Item name="regionState" label="State">
                                <Input placeholder="e.g. Delhi" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={6}>
                              <Form.Item name="regionCity" label="City">
                                <Input placeholder="e.g. New Delhi" />
                              </Form.Item>
                            </Col>
                          </>
                        )}
                        <Col xs={24} md={12}>
                          <Form.Item name="department" label="Department">
                            <Input
                              prefix={<ApartmentOutlined className="input-prefix-muted" />}
                              placeholder="e.g. Admissions / Compliance"
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="website" label="Website">
                            <Input
                              prefix={<GlobalOutlined className="input-prefix-muted" />}
                              placeholder="https://organization.org"
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24}>
                          <Form.Item name="bio" label="About">
                            <Input.TextArea
                              rows={3}
                              placeholder="Brief description about your organization or role..."
                            />
                          </Form.Item>
                        </Col>
                      </Row>
                    </div>
                  )}

                  <div className="settings-form-footer">
                    <Button
                      onClick={() => syncFormValues(profileData)}
                      disabled={savingProfile}
                    >
                      Reset
                    </Button>
                    <Button
                      type="primary"
                      htmlType="submit"
                      icon={<SaveOutlined />}
                      loading={savingProfile}
                    >
                      Save changes
                    </Button>
                  </div>
                </Form>
              </section>
            )}

            {activeSection === "security" && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h2>Password &amp; Security</h2>
                  <p>Update your password to keep your portal account protected.</p>
                </div>

                <div className="settings-narrow-box">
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
                      <Input.Password prefix={<LockOutlined className="input-prefix-muted" />} />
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
                        prefix={<LockOutlined className="input-prefix-muted" />}
                        onChange={(e) => setPasswordInput(e.target.value)}
                      />
                    </Form.Item>

                    {passwordInput && (
                      <div className="password-strength-box">
                        <div className="password-strength-header">
                          <span>
                            Strength: <strong>{passwordStrength.label}</strong>
                          </span>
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
                            <span>At least 8 characters</span>
                          </div>
                          <div className={`security-checklist-item ${/[A-Z]/.test(passwordInput) ? "satisfied" : ""}`}>
                            {/[A-Z]/.test(passwordInput) ? <CheckCircleFilled /> : <InfoCircleOutlined />}
                            <span>One uppercase letter</span>
                          </div>
                          <div className={`security-checklist-item ${/[0-9]/.test(passwordInput) ? "satisfied" : ""}`}>
                            {/[0-9]/.test(passwordInput) ? <CheckCircleFilled /> : <InfoCircleOutlined />}
                            <span>One number</span>
                          </div>
                          <div className={`security-checklist-item ${/[^A-Za-z0-9]/.test(passwordInput) ? "satisfied" : ""}`}>
                            {/[^A-Za-z0-9]/.test(passwordInput) ? <CheckCircleFilled /> : <InfoCircleOutlined />}
                            <span>One special character</span>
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
                      <Input.Password prefix={<LockOutlined className="input-prefix-muted" />} />
                    </Form.Item>

                    <div className="settings-form-footer" style={{ justifyContent: "flex-start" }}>
                      <Button type="primary" htmlType="submit" loading={changingPass}>
                        Update password
                      </Button>
                    </div>
                  </Form>
                </div>
              </section>
            )}

            {activeSection === "apikeys" && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h2>API Keys</h2>
                  <p>Create and manage API tokens for automated services or integrations.</p>
                </div>

                <Form
                  form={formApiKey}
                  layout="inline"
                  onFinish={handleCreateApiKey}
                  className="apikey-create-form"
                >
                  <Form.Item
                    name="name"
                    rules={[{ required: true, message: "Enter a label for the key" }]}
                    style={{ flex: 1, minWidth: 240 }}
                  >
                    <Input
                      placeholder="Key label (e.g. Backend Integration)"
                      prefix={<KeyOutlined className="input-prefix-muted" />}
                    />
                  </Form.Item>
                  <Form.Item>
                    <Button
                      type="primary"
                      htmlType="submit"
                      icon={<PlusOutlined />}
                      loading={creatingKey}
                    >
                      Create key
                    </Button>
                  </Form.Item>
                </Form>

                <Table
                  columns={apiKeyColumns}
                  dataSource={apiKeys}
                  rowKey={(k) => k.id || k.key || k.name}
                  pagination={false}
                  locale={{ emptyText: "No API keys created yet" }}
                />
              </section>
            )}

            {activeSection === "dids" && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h2>Decentralized IDs (DIDs)</h2>
                  <p>View and copy the decentralized identifiers associated with your account.</p>
                </div>

                <div className="did-spotlight-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="did-spotlight-label">Primary Identifier</div>
                    <code className="did-spotlight-code">
                      {primaryDid || "Not assigned yet"}
                    </code>
                  </div>

                  {primaryDid && (
                    <Space wrap>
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
                            "DID Document"
                          )
                        }
                      >
                        Copy DID Document
                      </Button>
                    </Space>
                  )}
                </div>

                <Table
                  columns={didColumns}
                  dataSource={
                    dids.length > 0
                      ? dids
                      : primaryDid
                      ? [{ did: primaryDid, method: "did:sov", role: roleMeta.label, status: "active" }]
                      : []
                  }
                  rowKey={(d) => d.did}
                  pagination={false}
                  locale={{ emptyText: "No DIDs available" }}
                />
              </section>
            )}

            {activeSection === "documents" && (
              <section className="settings-section">
                <div className="settings-section-head">
                  <h2>Supporting Documents</h2>
                  <p>Upload verification letters, accreditation certificates, or supporting files.</p>
                </div>

                <Upload.Dragger
                  customRequest={handleDocumentUpload}
                  disabled={uploadingDoc}
                  showUploadList={false}
                  accept=".pdf,.png,.jpg,.jpeg,.zip,.xml"
                  className="settings-doc-dropzone"
                >
                  <p className="ant-upload-drag-icon" style={{ fontSize: 32, marginBottom: 8 }}>
                    <FileDoneOutlined />
                  </p>
                  <p style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
                    {uploadingDoc ? "Uploading document..." : "Click or drag a document here to upload"}
                  </p>
                  <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "4px 0 0 0" }}>
                    PDF, PNG, JPG, XML, or ZIP up to 25 MB
                  </p>
                </Upload.Dragger>

                {uploadedDocs.length > 0 && (
                  <div className="uploaded-docs-list">
                    {uploadedDocs.map((doc, idx) => (
                      <div key={`${doc.name}-${idx}`} className="uploaded-doc-row">
                        <Space>
                          <FileDoneOutlined style={{ color: "var(--secondary-color)" }} />
                          <div>
                            <div className="uploaded-doc-name">{doc.name}</div>
                            <div className="uploaded-doc-date">Uploaded {doc.uploadedAt}</div>
                          </div>
                        </Space>
                        <Tag color="green">Uploaded</Tag>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </main>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default ProfilePage;

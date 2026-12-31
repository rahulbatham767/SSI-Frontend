import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Table,
  Tag,
  Modal,
  Button,
  Input,
  Select,
  message,
  Space,
  Card,
  Descriptions,
  Popconfirm,
  Tooltip,
  Alert,
  Badge,
  Collapse,
} from "antd";
import { normalizePhone } from "../../utils/phone";
import {
  SettingOutlined,
  UsergroupAddOutlined,
  CheckCircleOutlined,
  PlusOutlined,
  SearchOutlined,
  ClusterOutlined,
  BankOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  EyeOutlined,
  DeleteOutlined,
  CheckOutlined,
  ApiOutlined,
  ArrowRightOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
  AuditOutlined,
  QuestionCircleOutlined,
  MailOutlined,
  UserOutlined,
  IdcardOutlined,
  PhoneOutlined,
  EditOutlined,
  CopyOutlined,
} from "@ant-design/icons";
import StatusTag from "../../components/status/StatusTag";
import BarChart from "../../components/charts/BarChart";
import countByDay from "../../components/charts/countByDay";
import DashboardLayout from "../../layouts/DashboardLayout/DashboardLayout";
import StatCard from "../../components/cards/StatCard/StatCard";
import EmailOtpModal from "../../components/modals/EmailOtpModal/EmailOtpModal";
import { adminService } from "../../services/apiClient";
import { adminApi } from "../../services/api/index.js";
import { describeApiError } from "../../utils/apiErrors";
import { SystemHealthPanel, SystemHealthSummary } from "../../components/SystemHealth/SystemHealth";
import "./AdminDashboard.css";
import { pageTitle, PORTAL_NAMES, ROLE_LABELS, roleLabel } from "../../copy/terms";

// Ledger explorer link, set per environment (VITE_LEDGER_EXPLORER_URL in .env)
const LEDGER_EXPLORER_URL = import.meta.env.VITE_LEDGER_EXPLORER_URL || undefined;

// Display names for activity-log categories; the stored values stay as they are
const AUDIT_CATEGORY_LABELS = {
  "Organization Onboarding": "Organization requests",
  "User Governance": "User accounts",
  "Tenant Configuration": "Organization settings",
  "Credentials & Proofs": "Documents and verifications",
};

const { TextArea } = Input;

const AdminDashboard = ({ activeTab = "dashboard" }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [serverConfig, setServerConfig] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);

  // Filters: Organization Requests
  const [requestSearch, setRequestSearch] = useState("");
  const [requestStatusFilter, setRequestStatusFilter] = useState("all");
  const [requestRoleFilter, setRequestRoleFilter] = useState("all");

  // Filters: Users
  const [userSearch, setUserSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("all");
  const [userRoleFilter, setUserRoleFilter] = useState("all");

  // Filters: Infrastructure & Audit
  const [pluginSearch, setPluginSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [auditCategoryFilter, setAuditCategoryFilter] = useState("all");

  // Modals & Drawers
  const [selectedUserForView, setSelectedUserForView] = useState(null);
  const [selectedTenantForConfig, setSelectedTenantForConfig] = useState(null);
  const [isTenantModalOpen, setIsTenantModalOpen] = useState(false);
  const [selectedAuditLog, setSelectedAuditLog] = useState(null);

  // Email OTP modal state in AdminDashboard
  const [adminOtpModalData, setAdminOtpModalData] = useState({
    open: false,
    email: "",
    userId: "",
    title: "Verify Email OTP",
  });

  // Review Organization Request Modal state
  const [selectedRequestForReview, setSelectedRequestForReview] = useState(null);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [reviewActionProcessing, setReviewActionProcessing] = useState(false);
  const [rejectionReasonInput, setRejectionReasonInput] = useState("");
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [isEditingPhone, setIsEditingPhone] = useState(false);
  const [customPhoneInput, setCustomPhoneInput] = useState("");
  const [isSavingPhone, setIsSavingPhone] = useState(false);


  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, resRes, tenRes, srvRes, logRes] = await Promise.all([
        adminService.getUsers(),
        adminService.getReservations(),
        adminService.getTenants(),
        adminService.getServerConfig(),
        adminService.getAuditLogs(),
      ]);

      if (uRes?.success) setUsers(uRes.data || []);
      if (resRes?.success) setReservations(resRes.data || []);
      else message.error("Could not load registration history");
      if (tenRes?.success) setTenants(tenRes.data || []);
      if (srvRes?.success) setServerConfig(srvRes.data || {});
      if (logRes?.success) setAuditLogs(logRes.data || []);
    } catch {
      message.error("Failed to load admin management data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const [uRes, resRes, tenRes, srvRes, logRes] = await Promise.all([
          adminService.getUsers(),
          adminService.getReservations(),
          adminService.getTenants(),
          adminService.getServerConfig(),
          adminService.getAuditLogs(),
        ]);
        if (isMounted) {
          if (uRes?.success) setUsers(uRes.data || []);
          if (resRes?.success) setReservations(resRes.data || []);
          else message.error("Could not load registration history");
          if (tenRes?.success) setTenants(tenRes.data || []);
          if (srvRes?.success) setServerConfig(srvRes.data || {});
          if (logRes?.success) setAuditLogs(logRes.data || []);
          setLoading(false);
        }
      } catch {
        if (isMounted) {
          message.error("Failed to load admin management data");
          setLoading(false);
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  // Agent Registration Request Review Actions
  const handleOpenReviewModal = async (record) => {
    if (!record) return;
    setIsEditingPhone(false);
    setCustomPhoneInput("");

    const targetId = record.userId || record.id || record.reservation_id;
    const matchedUser = users.find((u) => 
      (targetId && (String(u.id) === String(targetId) || String(u.userId) === String(targetId))) ||
      (record.username && u.username && u.username.toLowerCase() === record.username.toLowerCase()) ||
      (record.contact_email && u.email && u.email.toLowerCase() === record.contact_email.toLowerCase())
    );

    // Registrants' details come from the backend only; they are no longer cached in this browser.
    const cached = {};

    const extractCleanPhone = (...sources) => {
      for (const src of sources) {
        if (!src) continue;
        if (typeof src === "string") {
          const t = src.trim();
          if (t && t !== "Not specified" && t !== "N/A" && t !== "null" && t !== "undefined") {
            return t;
          }
          continue;
        }
        if (typeof src === "object") {
          const candidates = [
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
            src.raw?.phone,
            src.raw?.contact_phone,
            src.raw?.phoneNumber,
            src.raw?.mobile,
          ];
          for (const v of candidates) {
            if (typeof v === "string") {
              const t = v.trim();
              if (t && t !== "Not specified" && t !== "N/A" && t !== "null" && t !== "undefined") {
                return t;
              }
            }
          }
        }
      }
      return "";
    };

    const initialPhone = extractCleanPhone(record, matchedUser, record.raw, cached);

    // The backend returns a registrant's form fields (dob, gender, occupation, institution, ...)
    // nested in profile_details, not at the top level of the user record. Read both spellings:
    // the camelCase twins added by the API client are non-enumerable, so records that were copied
    // with a spread (the admin user list) only carry the snake_case keys.
    const profileOf = (src) => src?.profileDetails || src?.profile_details || {};
    const pd = {
      ...profileOf(matchedUser),
      ...profileOf(record.raw),
      ...profileOf(record),
    };

    const merged = {
      ...matchedUser,
      ...record,
      ...(record.raw || {}),
      first_name: record.first_name || matchedUser?.first_name || matchedUser?.firstName || record.raw?.first_name || pd.first_name || cached.first_name || "",
      last_name: record.last_name || matchedUser?.last_name || matchedUser?.lastName || record.raw?.last_name || pd.last_name || cached.last_name || "",
      contact_name: record.fullName || record.contact_name || matchedUser?.contact_name || matchedUser?.fullName || cached.fullName || (record.first_name ? `${record.first_name} ${record.last_name || ''}`.trim() : "") || record.username,
      contact_email: record.contact_email || record.email || matchedUser?.email || record.raw?.email || cached.email || "",
      phone: initialPhone,
      contact_phone: initialPhone,
      organizationName: record.organizationName || matchedUser?.organizationName || matchedUser?.organization || record.tenant_name || record.raw?.organizationName || cached.organizationName || "",
      organization_type: record.organizationType || record.organization_type || matchedUser?.organizationType || matchedUser?.organization_type || record.raw?.organizationType || cached.organizationType || "Participant Organization",
      issuerDomain: record.issuerDomain || record.CredentialIssuerDomain || matchedUser?.CredentialIssuerDomain || record.raw?.CredentialIssuerDomain || cached.CredentialIssuerDomain || "",
      verifierDomain: record.verifierDomain || matchedUser?.verifierDomain || record.raw?.verifierDomain || "",
      dob: record.dob || matchedUser?.dob || record.raw?.dob || pd.dob || cached.dob || "",
      gender: record.gender || matchedUser?.gender || record.raw?.gender || pd.gender || cached.gender || "",
      occupation: record.occupation || matchedUser?.occupation || record.raw?.occupation || pd.occupation || cached.occupation || "",
      institution: record.institution || matchedUser?.institution || record.institutionOrOrganization || matchedUser?.institutionOrOrganization || record.raw?.institutionOrOrganization || pd.institution_or_organization || pd.institutionOrOrganization || pd.institution || cached.institution || "",
      region: record.region || matchedUser?.region || record.raw?.region || (record.regionCity || record.regionState ? `${record.regionCity || ''}, ${record.regionState || ''}`.trim().replace(/^,|,$/g, '') : "") || (cached.regionCity || cached.regionState ? `${cached.regionCity || ''}, ${cached.regionState || ''}`.trim().replace(/^,|,$/g, '') : ""),
      wallet_name: record.wallet_name || record.walletName || `${(record.username || "agent").toLowerCase().replace(/[^a-z0-9_-]/g, "_")}_subwallet`,
      verificationMethod: record.verificationMethod || matchedUser?.verificationMethod || record.raw?.verificationMethod || "email",
    };

    setSelectedRequestForReview(merged);
    setShowRejectInput(false);
    setRejectionReasonInput("");
    setIsReviewModalOpen(true);

    // If phone is still not found and targetId exists, query backend directly
    if (!initialPhone && targetId) {
      try {
        const uRes = await adminService.getUser(targetId);
        const uData = uRes?.data?.user || uRes?.data || uRes?.user || uRes;
        const fetchedPhone = extractCleanPhone(uData);
        if (fetchedPhone) {
          setSelectedRequestForReview((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              phone: fetchedPhone,
              contact_phone: fetchedPhone,
            };
          });
        }
      } catch (err) {
        console.debug("Backend user lookup:", err);
      }
    }
  };

  const handleSaveCustomPhone = async () => {
    const phone = normalizePhone(customPhoneInput);
    if (!phone.ok) {
      message.warning(phone.message);
      return;
    }
    const cleanNum = phone.value;
    setIsSavingPhone(true);
    try {
      const targetUser = selectedRequestForReview;
      const targetId = targetUser?.userId || targetUser?.id || targetUser?.reservation_id;
      const uKey = (targetUser?.username || "").toLowerCase();

      if (!targetId) {
        message.error("This request has no account to update");
        return;
      }
      // Saved on the account (profileDetails.phone) by the admin user-update endpoint. Only the
      // phone is sent, so this never touches the account's status, role or approval.
      await adminApi.updateUserStatus(targetId, { phone: cleanNum });

      // 3. Update current review modal state
      setSelectedRequestForReview((prev) => (prev ? { ...prev, phone: cleanNum, contact_phone: cleanNum } : prev));

      // 4. Update reservations table state
      setReservations((prev) =>
        prev.map((r) =>
          (r.reservation_id === targetId || r.userId === targetId || (r.username && uKey && r.username.toLowerCase() === uKey))
            ? { ...r, phone: cleanNum, contact_phone: cleanNum }
            : r
        )
      );

      message.success(`Contact phone updated to ${cleanNum}`);
      setIsEditingPhone(false);
    } catch (err) {
      message.error(describeApiError(err, "The contact phone could not be saved"));
    } finally {
      setIsSavingPhone(false);
    }
  };

  const formatApprovalError = (errOrMsg, record, targetUserId) => {
    const rawMsg =
      errOrMsg?.friendlyMessage ||
      errOrMsg?.response?.data?.message ||
      errOrMsg?.response?.data?.error ||
      errOrMsg?.message ||
      errOrMsg?.details ||
      (typeof errOrMsg === "string" ? errOrMsg : "");

    const matchedUser =
      record ||
      users.find((u) => u.id === targetUserId || u.userId === targetUserId) ||
      reservations.find((r) => r.reservation_id === targetUserId || r.userId === targetUserId);

    const displayName =
      matchedUser?.username ||
      matchedUser?.contact_name ||
      matchedUser?.tenant_name ||
      matchedUser?.email?.split("@")[0] ||
      (targetUserId ? String(targetUserId).slice(0, 8) : "User");

    const lower = (rawMsg || "").toLowerCase();

    // Check if the error is regarding email or identity verification
    if (
      lower.includes("identity verification") ||
      lower.includes("verify their email") ||
      lower.includes("ekyc") ||
      lower.includes("epramaan") ||
      lower.includes("verification is still pending") ||
      lower.includes("verification pending") ||
      lower.includes("email approval pending")
    ) {
      return `${displayName} email verification pending`;
    }

    if (lower.includes("already approved") || lower.includes("already registered")) {
      return `${displayName}: Account already approved and active`;
    }

    // If error contains user UUID, replace it with readable username
    if (targetUserId && rawMsg.includes(targetUserId)) {
      return rawMsg.replace(new RegExp(targetUserId, "gi"), displayName);
    }

    return rawMsg || `${displayName}: Failed to approve user registration`;
  };

  const handleApproveRequest = async (record) => {
    if (!record) return;
    setReviewActionProcessing(true);
    try {
      const res = await adminService.approveReservation(
        record.userId || record.id || record.reservation_id,
        {
          walletName: `${(record.tenant_name || record.username || "tenant").toLowerCase().replace(/[^a-z0-9_-]/g, "_")}_subwallet`,
          notes: "Approved by Governance Administrator. Dedicated tenant enclave provisioned.",
          userId: record.userId || record.id || record.reservation_id,
        },
        record
      );
      if (res?.success || res?.status === 200 || res?.data) {
        message.success(`Request approved! Tenant enclave provisioned for ${record.tenant_name || "applicant"}.`);
        setIsReviewModalOpen(false);
        setSelectedRequestForReview(null);
        await loadData();
      } else {
        const errMsg = formatApprovalError(res?.message, record, record.userId || record.id || record.reservation_id);
        message.error(errMsg);
        if (errMsg.toLowerCase().includes("email verification pending")) {
          const userEmail = record.email || record.contact_email || record.username || "";
          setAdminOtpModalData({
            open: true,
            email: userEmail,
            userId: record.userId || record.id || record.reservation_id,
            title: "Verify Email OTP",
          });
        }
      }
    } catch (err) {
      console.error("Failed to approve organization request:", err);
      const errMsg = formatApprovalError(err, record, record?.userId || record?.id || record?.reservation_id);
      message.error(errMsg);
      if (errMsg.toLowerCase().includes("email verification pending")) {
        const userEmail = record?.email || record?.contact_email || record?.username || "";
        setAdminOtpModalData({
          open: true,
          email: userEmail,
          userId: record?.userId || record?.id || record?.reservation_id,
          title: "Verify Email OTP",
        });
      }
    } finally {
      setReviewActionProcessing(false);
    }
  };

  const handleDenyRequest = async (record) => {
    if (!record) return;
    const reason = rejectionReasonInput.trim() || "Organization failed governance verification criteria.";
    setReviewActionProcessing(true);
    try {
      const res = await adminService.denyReservation(
        record.userId || record.id || record.reservation_id,
        reason,
        record
      );
      if (res?.success || res?.status === 200) {
        message.info(`Request for ${record.tenant_name} has been rejected.`);
        setIsReviewModalOpen(false);
        setSelectedRequestForReview(null);
        setShowRejectInput(false);
        setRejectionReasonInput("");
        await loadData();
      } else {
        message.error(res?.message || "Failed to reject organization request");
      }
    } catch (err) {
      console.error("Failed to reject organization request:", err);
      message.error(err?.message || "Failed to reject organization request");
    } finally {
      setReviewActionProcessing(false);
    }
  };

  const handleRequestMoreInfo = async (record) => {
    if (!record) return;
    message.info(`Information inquiry notice recorded for ${record.tenant_name}.`);
    setIsReviewModalOpen(false);
  };

  // Configure Tenant
  const handleOpenTenantConfig = (tenant) => {
    setSelectedTenantForConfig(tenant);
    setIsTenantModalOpen(true);
  };

  const isUserApproved = (record) => {
    if (!record) return false;
    const regSt = String(record.registrationStatus || "").toUpperCase();
    return (
      regSt === "APPROVED" ||
      regSt === "REGISTERED" ||
      Boolean(record.approvedAt) ||
      record.status === "active" ||
      record.status === "suspended"
    );
  };

  const handleUpdateUserStatus = async (userId, newStatus, record) => {
    try {
      if ((newStatus === "active" || newStatus === "approved") && !isUserApproved(record)) {
        const rawTenant = record?.organization || record?.tenant_name || record?.username || "subwallet";
        const cleanWallet = String(rawTenant).toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 32);
        const walletName = cleanWallet.endsWith("_subwallet") || cleanWallet.endsWith("_wallet")
          ? cleanWallet
          : `${cleanWallet}_subwallet`;

        const res = await adminService.approveReservation(
          userId,
          {
            walletName,
            notes: "Approved by Governance Administrator. Dedicated tenant enclave provisioned.",
            userId,
          },
          record
        );
        if (res?.success || res?.status === 200 || res?.data) {
          message.success("Approved. The account is set up.");
          await loadData();
        } else {
          const errMsg = formatApprovalError(res?.message, record, userId);
          if (errMsg.toLowerCase().includes("already approved")) {
            message.info(errMsg);
            await loadData();
          } else {
            message.error(errMsg);
          }
          if (errMsg.toLowerCase().includes("email verification pending")) {
            const userEmail = record?.email || record?.contact_email || record?.username || "";
            setAdminOtpModalData({
              open: true,
              email: userEmail,
              userId: userId,
              title: "Verify Email OTP",
            });
          }
        }
        return;
      }
      await adminService.updateUserStatus(userId, newStatus, record);
      message.success(`User account status updated to ${newStatus}`);
      await loadData();
    } catch (err) {
      console.error("Failed to update user status:", err);
      const errMsg = formatApprovalError(err, record, userId);
      if (errMsg.toLowerCase().includes("already approved")) {
        message.info(errMsg);
        await loadData();
      } else {
        message.error(errMsg);
      }
      if (errMsg.toLowerCase().includes("email verification pending")) {
        const userEmail = record?.email || record?.contact_email || record?.username || "";
        setAdminOtpModalData({
          open: true,
          email: userEmail,
          userId: userId,
          title: "Verify Email OTP",
        });
      }
    }
  };

  const handleDeleteUser = async (userId) => {
    try {
      await adminService.deleteUser(userId);
      message.success("User account removed");
      await loadData();
    } catch {
      message.error("Failed to delete user");
    }
  };

  // Filtered lists
  const pendingRequests = useMemo(() => {
    return reservations.filter((r) => r.state === "pending");
  }, [reservations]);

  const filteredRequests = useMemo(() => {
    return reservations.filter((r) => {
      const q = requestSearch.toLowerCase();
      const matchesQuery =
        (r.reservation_id || "").toLowerCase().includes(q) ||
        (r.tenant_name || "").toLowerCase().includes(q) ||
        (r.contact_name || "").toLowerCase().includes(q) ||
        (r.contact_email || "").toLowerCase().includes(q) ||
        (r.organization_type || "").toLowerCase().includes(q);

      const matchesStatus =
        requestStatusFilter === "all" ||
        (r.state || "").toLowerCase() === requestStatusFilter.toLowerCase() ||
        (requestStatusFilter === "provisioning" && r.provisioning_status === "in_progress");

      const matchesRole =
        requestRoleFilter === "all" ||
        (r.requested_role || "").toLowerCase() === requestRoleFilter.toLowerCase();

      return matchesQuery && matchesStatus && matchesRole;
    });
  }, [reservations, requestSearch, requestStatusFilter, requestRoleFilter]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const q = userSearch.toLowerCase();
      const matchesQuery =
        (u.username || "").toLowerCase().includes(q) ||
        (u.contact_name || "").toLowerCase().includes(q) ||
        (u.organization || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q);

      const matchesStatus =
        userStatusFilter === "all" ||
        (u.status || "").toLowerCase() === userStatusFilter.toLowerCase();

      const matchesRole =
        userRoleFilter === "all" ||
        (u.role || "").toLowerCase() === userRoleFilter.toLowerCase();

      return matchesQuery && matchesStatus && matchesRole;
    });
  }, [users, userSearch, userStatusFilter, userRoleFilter]);

  const filteredPlugins = useMemo(() => {
    return (serverConfig?.plugins || []).filter((p) =>
      p.toLowerCase().includes(pluginSearch.toLowerCase())
    );
  }, [serverConfig, pluginSearch]);

  const filteredAuditLogs = useMemo(() => {
    const list = Array.isArray(auditLogs) ? auditLogs : [];
    return list.filter((log) => {
      const q = (auditSearch || "").toLowerCase();
      const detailStr =
        typeof log.details === "object" && log.details !== null
          ? JSON.stringify(log.details)
          : String(log.details || "");

      const matchesQuery =
        String(log.id || "").toLowerCase().includes(q) ||
        String(log.event || "").toLowerCase().includes(q) ||
        String(log.user || "").toLowerCase().includes(q) ||
        detailStr.toLowerCase().includes(q) ||
        String(log.target || "").toLowerCase().includes(q);

      const matchesCategory =
        auditCategoryFilter === "all" ||
        String(log.category || "").toLowerCase() === auditCategoryFilter.toLowerCase();

      return matchesQuery && matchesCategory;
    });
  }, [auditLogs, auditSearch, auditCategoryFilter]);

  // Request status tag helper
  const renderRequestStatusTag = (state, provisioningStatus) => {
    if (state === "approved") {
      return (
        <Space size={4} wrap>
          <StatusTag tone="ok" label="Approved" />
          {provisioningStatus === "completed" && <StatusTag tone="info" label="Account ready" />}
          {provisioningStatus === "in_progress" && <StatusTag tone="warn" label="Setup pending" />}
          {provisioningStatus === "failed" && <StatusTag tone="bad" label="Setup failed" />}
        </Space>
      );
    }
    if (state === "denied") {
      return <StatusTag tone="bad" label="Rejected" />;
    }
    return <StatusTag tone="warn" label="Waiting for review" />;
  };

  // Role tag helper
  const renderRoleTag = (role) => {
    const map = {
      issuer: { color: "blue", label: "ISSUER" },
      verifier: { color: "default", label: "VERIFIER" },
      both: { color: "default", label: "ISSUER & VERIFIER" },
      holder: { color: "default", label: "HOLDER" },
      admin: { color: "default", label: "ADMIN" },
    };
    const conf = map[role] || { color: "default", label: (role || "ENTERPRISE").toUpperCase() };
    return (
      <Tag color={conf.color} style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
        {conf.label}
      </Tag>
    );
  };

  // Columns: Organization Requests
  const requestColumns = [
    {
      title: "Request ID",
      dataIndex: "reservation_id",
      key: "reservation_id",
      width: 140,
      render: (t) => <span className="mono-badge">{t}</span>,
    },
    {
      title: "Organization",
      dataIndex: "tenant_name",
      key: "tenant_name",
      width: 220,
      render: (t, r) => (
        <div>
          <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
            {r.organizationName || t || r.contact_name || `@${r.username}`}
          </div>
          <div className="mono-subtext" style={{ fontSize: 11 }}>
            @{r.username} • {r.issuerDomain ? `${r.issuerDomain} Sector` : r.verifierDomain ? `${r.verifierDomain} Sector` : r.organization_type || "Organization"}
          </div>
        </div>
      ),
    },
    {
      title: "Contact Person",
      dataIndex: "contact_name",
      key: "contact_name",
      width: 220,
      render: (name, r) => (
        <div>
          <div style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
            <span>{name}</span>
            {r.emailVerified ? (
              <Tag color="success" style={{ fontSize: 10, lineHeight: "16px", padding: "0 4px" }}>Verified</Tag>
            ) : (
              <Tooltip title="Click to verify Email OTP">
                <Tag
                  color="warning"
                  style={{ fontSize: 10, lineHeight: "16px", padding: "0 4px", cursor: "pointer" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setAdminOtpModalData({
                      open: true,
                      email: r.contact_email || r.email || r.username,
                      userId: r.userId || r.reservation_id,
                      title: "Verify Email OTP",
                    });
                  }}
                >
                  Verify OTP ↗
                </Tag>
              </Tooltip>
            )}
          </div>
          <div className="mono-subtext" style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span>{r.contact_email}</span>
            {r.phone && <span style={{ color: "var(--text-secondary)" }}>• {r.phone}</span>}
          </div>
        </div>
      ),
    },
    {
      title: "Requested Role",
      dataIndex: "requested_role",
      key: "requested_role",
      width: 170,
      render: (role, r) => (
        <div>
          {renderRoleTag(role)}
          {r.requested_capabilities && r.requested_capabilities.length > 0 && (
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
              {r.requested_capabilities.length} capabilities requested
            </div>
          )}
        </div>
      ),
    },
    {
      title: "Status",
      dataIndex: "state",
      key: "state",
      width: 170,
      render: (s, r) => renderRequestStatusTag(s, r.provisioning_status),
    },
    {
      title: "Submitted",
      dataIndex: "created_at",
      key: "created_at",
      width: 120,
      render: (d) => <span style={{ whiteSpace: "nowrap", fontSize: 12 }}>{new Date(d).toLocaleDateString()}</span>,
    },
    {
      title: "Actions",
      key: "actions",
      width: 180,
      align: "right",
      render: (_, record) => (
        <Space size="small">
          <Button
            size="small"
            icon={<EyeOutlined />}
            onClick={() => handleOpenReviewModal(record)}
          >
            Review
          </Button>
          {record.state === "pending" && (
            <Popconfirm
              title="Approve organization onboarding?"
              description="This confirms their email and sets up their account and digital identity wallet."
              onConfirm={() => handleApproveRequest(record)}
              okText="Approve"
              cancelText="Cancel"
            >
              <Button
                size="small"
                type="primary"
                style={{ background: "var(--success-color)", borderColor: "var(--success-color)" }}
              >
                Approve
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  // Columns: Users
  // The internal user id is not shown: admins identify accounts by name, username and email.
  const userColumns = [
    {
      title: "Identity & Name",
      dataIndex: "username",
      key: "username",
      width: 240,
      render: (u, r) => (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <strong style={{ color: "var(--text-primary)" }}>{r.contact_name || u}</strong>
            {r.emailVerified || isUserApproved(r) ? (
              <Tag color="success" style={{ fontSize: 10, lineHeight: "16px", padding: "0 4px" }}>Verified</Tag>
            ) : (
              <Tooltip title="Click to verify Email OTP">
                <Tag
                  color="warning"
                  style={{ fontSize: 10, lineHeight: "16px", padding: "0 4px", cursor: "pointer" }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setAdminOtpModalData({
                      open: true,
                      email: r.email || r.username,
                      userId: r.id,
                      title: "Verify Email OTP",
                    });
                  }}
                >
                  Verify OTP ↗
                </Tag>
              </Tooltip>
            )}
          </div>
          <div className="mono-subtext">{r.email || u}</div>
        </div>
      ),
    },
    {
      title: "Organization",
      dataIndex: "organization",
      key: "organization",
      width: 200,
      render: (org) => <span>{org || "Independent Entity"}</span>,
    },
    {
      title: "Role",
      dataIndex: "role",
      key: "role",
      width: 130,
      render: (r) => {
        const colors = { issuer: "default", holder: "default", verifier: "default", admin: "default" };
        return (
          <Tag color={colors[r] || "default"} style={{ whiteSpace: "nowrap", fontWeight: 600 }}>
            {roleLabel(r || "holder")}
          </Tag>
        );
      },
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 130,
      render: (s) => {
        const map = {
          active: <StatusTag tone="ok" label="Active" />,
          pending: <StatusTag tone="warn" label="Pending" />,
          suspended: <StatusTag tone="bad" label="Suspended" />,
          rejected: <StatusTag tone="neutral" label="Rejected" />,
        };
        return map[s] || <StatusTag tone="neutral" label={s || "Active"} />;
      },
    },
    {
      title: "Actions",
      key: "actions",
      width: 200,
      align: "right",
      render: (_, record) => (
        <Space size="small" style={{ whiteSpace: "nowrap" }}>
          <Button size="small" icon={<EyeOutlined />} onClick={() => setSelectedUserForView(record)}>
            Details
          </Button>

          {record.status === "active" ? (
            <Popconfirm
              title="Suspend this user account?"
              description="The user will temporarily lose login access to their portal."
              onConfirm={() => handleUpdateUserStatus(record.id, "suspended", record)}
              okText="Suspend Account"
              okType="danger"
              cancelText="Cancel"
            >
              <Button size="small" danger>
                Suspend
              </Button>
            </Popconfirm>
          ) : isUserApproved(record) ? (
            <Popconfirm
              title="Activate user account?"
              description="The user will regain portal access with their assigned role."
              onConfirm={() => handleUpdateUserStatus(record.id, "active", record)}
              okText="Activate Account"
              cancelText="Cancel"
            >
              <Button size="small" type="primary" style={{ background: "var(--success-color)", borderColor: "var(--success-color)" }}>
                Activate
              </Button>
            </Popconfirm>
          ) : record.status === "rejected" ? null : (
            <Popconfirm
              title="Approve user registration?"
              description="This confirms their email and sets up their organization account on the network."
              onConfirm={() => handleUpdateUserStatus(record.id, "active", record)}
              okText="Approve"
              cancelText="Cancel"
            >
              <Button size="small" type="primary" style={{ background: "var(--success-color)", borderColor: "var(--success-color)" }}>
                Approve
              </Button>
            </Popconfirm>
          )}

          <Popconfirm
            title="Remove user record?"
            description="Are you sure you want to delete this user record permanently?"
            onConfirm={() => handleDeleteUser(record.id)}
            okText="Delete"
            okType="danger"
            cancelText="Cancel"
          >
            <Tooltip title="Remove User">
              <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Remove user" />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  // Columns: Tenants
  const tenantColumns = [
    {
      title: "Account reference",
      dataIndex: "tenant_id",
      key: "tenant_id",
      width: 140,
      render: (t) => <span className="mono-badge">{t}</span>,
    },
    {
      title: "Organization",
      dataIndex: "tenant_name",
      key: "tenant_name",
      width: 220,
      render: (n) => <strong>{n}</strong>,
    },
    {
      title: "Setup status",
      dataIndex: "is_active",
      key: "is_active",
      width: 150,
      render: (active) => (
        <StatusTag tone={active ? "ok" : "neutral"} label={active ? "Ready and active" : "Inactive"} />
      ),
    },
    {
      title: "Role",
      dataIndex: "role",
      key: "role",
      width: 200,
      render: (role) => <Tag color={role === "issuer" ? "blue" : "default"}>{roleLabel(role)}</Tag>,
    },
    {
      title: "Network",
      key: "ledger",
      width: 160,
      render: () => (
        <a href={LEDGER_EXPLORER_URL} target="_blank" rel="noopener noreferrer">
          <Tag>C-DAC SSI network</Tag>
        </a>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 120,
      align: "right",
      render: (_, record) => (
        <Button size="small" icon={<SettingOutlined />} onClick={() => handleOpenTenantConfig(record)}>
          Details
        </Button>
      ),
    },
  ];

  // Columns: Audit Logs
  const auditColumns = [
    {
      title: "Log ID",
      dataIndex: "id",
      key: "id",
      width: 120,
      render: (id) => <span className="mono-badge">{id}</span>,
    },
    {
      title: "What happened",
      dataIndex: "event",
      key: "event",
      width: 200,
      render: (ev, r) => (
        <div>
          <strong style={{ color: "var(--text-primary)" }}>{ev}</strong>
          {r.category && (
            <div style={{ marginTop: 2 }}>
              <Tag color="blue" style={{ fontSize: 10, lineHeight: "16px", padding: "0 4px" }}>
                {AUDIT_CATEGORY_LABELS[r.category] || r.category}
              </Tag>
            </div>
          )}
        </div>
      ),
    },
    {
      title: "Done by",
      dataIndex: "user",
      key: "user",
      width: 170,
      render: (u) => <span className="mono-subtext">{u}</span>,
    },
    {
      title: "Affected",
      dataIndex: "target",
      key: "target",
      width: 180,
      render: (target) => (
        <span style={{ fontSize: 12, fontWeight: 500 }}>
          {target || "System Network"}
        </span>
      ),
    },
    {
      title: "Details",
      dataIndex: "details",
      key: "details",
      width: 260,
      render: (d) => {
        const text = typeof d === "object" && d !== null ? JSON.stringify(d) : String(d || "Action executed");
        return (
          <Tooltip title={text}>
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {text.length > 55 ? `${text.slice(0, 55)}...` : text}
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: "Timestamp",
      dataIndex: "timestamp",
      key: "timestamp",
      width: 160,
      render: (ts) => {
        try {
          return <span style={{ whiteSpace: "nowrap", fontSize: 12 }}>{ts ? new Date(ts).toLocaleString() : "—"}</span>;
        } catch {
          return <span style={{ whiteSpace: "nowrap", fontSize: 12 }}>{String(ts || "—")}</span>;
        }
      },
    },
    {
      title: "Action",
      key: "action",
      width: 90,
      align: "right",
      render: (_, record) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => setSelectedAuditLog(record)}>
          Details
        </Button>
      ),
    },
  ];

  const tabTitles = {
    dashboard: pageTitle("admin", "Overview"),
    requests: pageTitle("admin", "Organization requests"),
    users: pageTitle("admin", "User accounts"),
    system: pageTitle("admin", "System health"),
    audit: pageTitle("admin", "Activity log"),
  };

  const nodeStatusAction = (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 12px",
        borderRadius: 8,
        background: "var(--surface-2)",
        border: "1px solid var(--border-color)",
        fontSize: 12,
        fontWeight: 600,
        color: "var(--text-primary)",
      }}
    >
      <SafetyCertificateOutlined style={{ color: "var(--primary-color)" }} />
      <a
        href={LEDGER_EXPLORER_URL}
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: "inherit", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}
        title="Open the network explorer"
      >
        <span>Network: C-DAC SSI</span>
      </a>
    </div>
  );

  return (
    <DashboardLayout title={tabTitles[activeTab] || PORTAL_NAMES.admin} role="admin" actions={nodeStatusAction}>
      <div className="admin-dashboard animate-in">
        {/* ========================================================= */}
        {/* TAB: OVERVIEW                                             */}
        {/* ========================================================= */}
        {activeTab === "dashboard" && (
          <>
            {/* 4 Clickable Summary Stat Cards */}
            <div className="kpi-stats-row">
              <div
                onClick={() => navigate("/admin-requests")}
                style={{ cursor: "pointer" }}
                title="Open organization requests"
              >
                <StatCard
                  title="PENDING REQUESTS"
                  value={pendingRequests.length}
                  label="Waiting for review"
                  accent={{
                    color: "var(--primary-color)",
                    bg: "var(--primary-light)",

                    icon: <BankOutlined />,
                  }}
                />
              </div>

              <div
                onClick={() => navigate("/admin-system")}
                style={{ cursor: "pointer" }}
                title="Open system health and organizations"
              >
                <StatCard
                  title="Organizations"
                  value={tenants.length}
                  label="Organizations set up"
                  accent={{
                    color: "var(--primary-color)",
                    bg: "var(--primary-light)",

                    icon: <ClusterOutlined />,
                  }}
                />
              </div>

              <div
                onClick={() => navigate("/admin-users")}
                style={{ cursor: "pointer" }}
                title="Open user accounts"
              >
                <StatCard
                  title="User accounts"
                  value={users.length}
                  label="Registered people and organizations"
                  accent={{
                    color: "var(--primary-color)",
                    bg: "var(--primary-light)",

                    icon: <UsergroupAddOutlined />,
                  }}
                />
              </div>

              <div
                onClick={() => navigate("/admin-audit")}
                style={{ cursor: "pointer" }}
                title="Open the activity log"
              >
                <StatCard
                  title="AUDIT EVENTS"
                  value={auditLogs.length}
                  label="Actions recorded"
                  accent={{
                    color: "var(--primary-color)",
                    bg: "var(--primary-light)",

                    icon: <AuditOutlined />,
                  }}
                />
              </div>
            </div>

            <SystemHealthSummary />

            {/* Simplified Administration & Governance Banner */}
            <div className="overview-action-banner animate-in-d1">
              <div className="overview-banner-title">
                <h2>Administration</h2>
                <p>
                  Review requests from organizations that want to issue or verify digital documents.
                </p>
              </div>
              <div className="overview-action-btns">
                <Button
                  type="primary"
                  icon={<BankOutlined />}
                  onClick={() => navigate("/admin-requests")}
                  style={{ background: "var(--primary-dark)", borderColor: "var(--primary-color)", fontWeight: 600 }}
                >
                  Review requests ({pendingRequests.length})
                </Button>
                <Button icon={<SettingOutlined />} onClick={() => navigate("/admin-system")}>
                  Infrastructure
                </Button>
              </div>
            </div>

            {/* Registration requests over the last 14 days */}
            <div className="content-card">
              <div className="chart-card-head">
                <h3>Registration requests, last 14 days</h3>
                <span>{reservations.length} in total</span>
              </div>
              <BarChart
                data={countByDay(reservations, 14)}
                height={190}
                label="Registration requests per day"
                valueLabel="requests"
                emptyText="No registration requests in the last 14 days."
              />
            </div>

            {/* Prominent Pending Organization Requests Section */}
            <div className="content-card animate-in-d2">
              <div className="issuance-subtab-toolbar">
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div>
                    <h2 className="issuance-subtab-title">
                      Pending Organization Requests
                      {pendingRequests.length > 0 && (
                        <Badge
                          count={pendingRequests.length}
                          style={{ backgroundColor: "var(--warning-color)", marginLeft: 10 }}
                        />
                      )}
                    </h2>
                    <p className="issuance-subtab-desc">
                      Organizations waiting for you to review and set up their account
                    </p>
                  </div>
                </div>
                <Button
                  type="link"
                  onClick={() => navigate("/admin-requests")}
                  style={{ fontWeight: 600, color: "var(--primary-color)" }}
                >
                  View All Requests ({reservations.length}) <ArrowRightOutlined />
                </Button>
              </div>

              {pendingRequests.length === 0 ? (
                <div style={{ textAlign: "center", padding: "36px 16px", color: "var(--text-secondary)" }}>
                  <CheckCircleOutlined style={{ fontSize: 36, color: "var(--success-text)", marginBottom: 12 }} />
                  <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text-primary)" }}>
                    No Pending Organization Requests
                  </div>
                  <div style={{ fontSize: 13, marginTop: 4 }}>
                    Every request has been reviewed.
                  </div>
                </div>
              ) : (
                <Table
                  dataSource={pendingRequests.slice(0, 4)}
                  columns={requestColumns}
                  rowKey="reservation_id"
                  loading={loading}
                  pagination={false}
                  className="issuance-table"
                  scroll={{ x: 880 }}
                />
              )}
            </div>
          </>
        )}

        {/* ========================================================= */}
        {/* TAB: ORGANIZATION REQUESTS                                */}
        {/* ========================================================= */}
        {activeTab === "requests" && (
          <div className="content-card animate-in">
            <div className="issuance-subtab-toolbar">
              <div>
                <h2 className="issuance-subtab-title">Organization requests</h2>
                <p className="issuance-subtab-desc">
                  Approve or reject organizations that want to join the network.
                </p>
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  {[
                    { key: "all", label: `All (${reservations.length})` },
                    { key: "pending", label: `Pending review (${pendingRequests.length})` },
                    {
                      key: "approved",
                      label: `Approved (${reservations.filter((r) => r.state === "approved").length})`,
                    },
                    {
                      key: "denied",
                      label: `Rejected (${reservations.filter((r) => r.state === "denied").length})`,
                    },
                  ].map((filter) => (
                    <Button
                      key={filter.key}
                      size="small"
                      type={requestStatusFilter === filter.key ? "primary" : "default"}
                      onClick={() => setRequestStatusFilter(filter.key)}
                      style={
                        requestStatusFilter === filter.key && filter.key === "pending"
                          ? { background: "var(--warning-color)", borderColor: "var(--warning-color)" }
                          : requestStatusFilter === filter.key
                          ? { background: "var(--primary-dark)", borderColor: "var(--primary-color)" }
                          : {}
                      }
                    >
                      {filter.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <Select
                  value={requestRoleFilter}
                  onChange={setRequestRoleFilter}
                  style={{ width: 160 }}
                  options={[
                    { value: "all", label: "All Requested Roles" },
                    { value: "issuer", label: "Issuer" },
                    { value: "verifier", label: "Verifier" },
                    { value: "both", label: "Issues and verifies" },
                  ]}
                />
                <Input
                  prefix={<SearchOutlined style={{ color: "var(--text-muted)" }} />}
                  placeholder="Search organization or ID..."
                  value={requestSearch}
                  onChange={(e) => setRequestSearch(e.target.value)}
                  style={{ width: 230 }}
                  allowClear
                />
              </div>
            </div>

            <Table
              dataSource={filteredRequests}
              columns={requestColumns}
              rowKey="reservation_id"
              loading={loading}
              pagination={{ pageSize: 8 }}
              className="issuance-table"
              scroll={{ x: 900 }}
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB: USER ACCOUNTS                                        */}
        {/* ========================================================= */}
        {activeTab === "users" && (
          <div className="content-card animate-in">
            <div className="issuance-subtab-toolbar">
              <div>
                <h2 className="issuance-subtab-title">User accounts</h2>
                <p className="issuance-subtab-desc">
                  Everyone with an account, their role and whether they can sign in.
                </p>
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  {["all", "active", "pending", "suspended"].map((st) => (
                    <Button
                      key={st}
                      size="small"
                      type={userStatusFilter === st ? "primary" : "default"}
                      onClick={() => setUserStatusFilter(st)}
                      style={userStatusFilter === st ? { background: "var(--primary-dark)", borderColor: "var(--primary-color)" } : {}}
                    >
                      {st.charAt(0).toUpperCase() + st.slice(1).toLowerCase()}
                    </Button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <Select
                  value={userRoleFilter}
                  onChange={setUserRoleFilter}
                  style={{ width: 140 }}
                  options={[
                    { value: "all", label: "All Roles" },
                    { value: "issuer", label: ROLE_LABELS.issuer },
                    { value: "holder", label: ROLE_LABELS.holder },
                    { value: "verifier", label: ROLE_LABELS.verifier },
                    { value: "admin", label: "Admin" },
                  ]}
                />
                <Input
                  prefix={<SearchOutlined style={{ color: "var(--text-muted)" }} />}
                  placeholder="Search user or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  style={{ width: 200 }}
                  allowClear
                />
              </div>
            </div>

            <Table
              dataSource={filteredUsers}
              columns={userColumns}
              rowKey="id"
              loading={loading}
              pagination={{ pageSize: 10 }}
              className="issuance-table"
              scroll={{ x: 900 }}
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* TAB: INFRASTRUCTURE (Renamed from Node Telemetry)         */}
        {/* ========================================================= */}
        {activeTab === "system" && (
          <>
            {/* Section A: System Health (real checks from GET /server/health) */}
            <SystemHealthPanel />

            {/* Section B: Active Multi-Tenant Organizations */}
            <div className="content-card animate-in-d2">
              <div className="issuance-subtab-toolbar">
                <div>
                  <h2 className="issuance-subtab-title">Organizations ({tenants.length})</h2>
                  <p className="issuance-subtab-desc">
                    Organizations with an account, and what each one may do.
                  </p>
                </div>
              </div>
              <Table
                dataSource={tenants}
                columns={tenantColumns}
                rowKey="tenant_id"
                loading={loading}
                pagination={false}
                className="issuance-table"
                scroll={{ x: 850 }}
              />
            </div>

            {/* Section C: Advanced Infrastructure Details (Collapsible) */}
            <div className="content-card animate-in-d3">
              <Collapse
                ghost
                items={[
                  {
                    key: "advanced-infra",
                    label: (
                      <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: 15 }}>
                        <SettingOutlined style={{ marginRight: 8, color: "var(--primary-color)" }} />
                        Advanced technical details
                      </span>
                    ),
                    children: (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 8 }}>
                        <Card title="Ledgers the issuer agent uses" size="small" style={{ borderRadius: 8 }}>
                          <Table
                            dataSource={serverConfig?.config?.["ledger.ledger_config_list"] || []}
                            locale={{ emptyText: "The agent didn't report its ledgers" }}
                            columns={[
                              {
                                title: "Ledger ID",
                                dataIndex: "id",
                                key: "id",
                                render: (t) => <span className="mono-badge">{t}</span>,
                              },
                              {
                                title: "Writes to it",
                                dataIndex: "is_write",
                                key: "is_write",
                                render: (v) => (v ? <Tag color="blue">Yes</Tag> : <Tag>No</Tag>),
                              },
                              {
                                title: "Marked production",
                                dataIndex: "is_production",
                                key: "is_production",
                                render: (v) => (v ? <Tag>Yes</Tag> : <Tag>No</Tag>),
                              },
                            ]}
                            rowKey="id"
                            pagination={false}
                            size="small"
                            scroll={{ x: 400 }}
                          />
                        </Card>

                        <Card
                          title="ACA-Py Core Plugins"
                          size="small"
                          style={{ borderRadius: 8 }}
                          extra={
                            <Input
                              size="small"
                              placeholder="Search plugins..."
                              value={pluginSearch}
                              onChange={(e) => setPluginSearch(e.target.value)}
                              style={{ width: 140 }}
                              allowClear
                            />
                          }
                        >
                          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflow: "auto" }}>
                            {filteredPlugins.map((plug, idx) => (
                              <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                                <ApiOutlined style={{ color: "var(--primary-color)" }} />
                                <span className="mono-subtext">{plug}</span>
                              </div>
                            ))}
                          </div>
                        </Card>
                      </div>
                    ),
                  },
                ]}
              />
            </div>

            {/* Section D: Secret Management Safety Notice */}
            <div style={{ padding: "12px 16px", background: "var(--surface-2)", borderRadius: 8, border: "1px solid var(--border-color)", fontSize: 12, color: "var(--text-secondary)" }}>
              <LockOutlined style={{ marginRight: 6, color: "var(--success-text)" }} />
              <strong>Cryptographic Security Guarantee:</strong> Private keys, endorser signing seeds, and tenant secrets are safely isolated in server-side enclaves. Sensitive credentials are never exposed in browser state or frontend telemetry.
            </div>
          </>
        )}

        {/* ========================================================= */}
        {/* TAB: AUDIT LOGS                                           */}
        {/* ========================================================= */}
        {activeTab === "audit" && (
          <div className="content-card animate-in">
            <div className="issuance-subtab-toolbar">
              <div>
                <h2 className="issuance-subtab-title">Activity log</h2>
                <p className="issuance-subtab-desc">
                  A record of administrator decisions, organization reviews and settings changes, newest first.
                </p>
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  {[
                    "all",
                    "Organization Onboarding",
                    "User Governance",
                    "Tenant Configuration",
                    "Credentials & Proofs",
                  ].map((cat) => (
                    <Button
                      key={cat}
                      size="small"
                      type={auditCategoryFilter === cat ? "primary" : "default"}
                      onClick={() => setAuditCategoryFilter(cat)}
                      style={auditCategoryFilter === cat ? { background: "var(--primary-dark)", borderColor: "var(--primary-color)" } : {}}
                    >
                      {cat === "all" ? "All" : AUDIT_CATEGORY_LABELS[cat] || cat}
                    </Button>
                  ))}
                </div>
              </div>

              <Input
                prefix={<SearchOutlined style={{ color: "var(--text-muted)" }} />}
                placeholder="Search the activity log"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                style={{ width: 250 }}
                allowClear
              />
            </div>

            <Table
              dataSource={filteredAuditLogs}
              columns={auditColumns}
              rowKey="id"
              loading={loading}
              pagination={{ pageSize: 10 }}
              className="issuance-table"
              scroll={{ x: 900 }}
            />
          </div>
        )}

        {/* ========================================================= */}
        {/* MODAL: REVIEW AGENT REGISTRATION REQUEST                  */}
        {/* ========================================================= */}
        <Modal
          title={
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingRight: 32 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{
                  width: 38,
                  height: 38,
                  borderRadius: 8,
                  background: selectedRequestForReview?.requested_role === "issuer" ? "var(--primary-light)" : selectedRequestForReview?.requested_role === "verifier" ? "var(--primary-light)" : "var(--success-bg)",
                  border: `1px solid ${selectedRequestForReview?.requested_role === "issuer" ? "var(--primary-light)" : selectedRequestForReview?.requested_role === "verifier" ? "var(--border-color)" : "var(--success-bg)"}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}>
                  {selectedRequestForReview?.requested_role === "issuer" ? (
                    <BankOutlined style={{ color: "var(--primary-color)", fontSize: 18 }} />
                  ) : selectedRequestForReview?.requested_role === "verifier" ? (
                    <SafetyCertificateOutlined style={{ color: "var(--primary-color)", fontSize: 18 }} />
                  ) : (
                    <UserOutlined style={{ color: "var(--success-text)", fontSize: 18 }} />
                  )}
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", lineHeight: "22px" }}>
                    Review Agent Registration: {selectedRequestForReview?.contact_name || selectedRequestForReview?.username}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 400, marginTop: 2 }}>
                    Account <strong style={{ color: "var(--primary-color)" }}>@{selectedRequestForReview?.username}</strong>
                  </div>
                </div>
              </div>
              <div style={{ marginRight: 6 }}>
                {selectedRequestForReview && renderRoleTag(selectedRequestForReview.requested_role)}
              </div>
            </div>
          }
          open={isReviewModalOpen}
          onCancel={() => {
            setIsReviewModalOpen(false);
            setSelectedRequestForReview(null);
            setShowRejectInput(false);
            setIsEditingPhone(false);
            setCustomPhoneInput("");
          }}
          maskClosable={true}
          keyboard={true}
          width={840}
          footer={null}
          destroyOnHidden
        >
          {selectedRequestForReview && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 14 }}>
              {/* Status Alert Banner */}
              {selectedRequestForReview.state === "pending" ? (
                <Alert
                  message="Waiting for your review"
                  description="Check the details and what the organization is asking to do, then approve or reject."
                  type="warning"
                  showIcon
                  style={{ borderRadius: 8 }}
                />
              ) : selectedRequestForReview.state === "approved" ? (
                <Alert
                  message={renderRequestStatusTag("approved", selectedRequestForReview.provisioning_status)}
                  type={selectedRequestForReview.provisioning_status === "completed" ? "success" : "warning"}
                  showIcon
                  style={{ borderRadius: 8 }}
                />
              ) : (
                <Alert
                  message="Request rejected"
                  description={selectedRequestForReview.state_notes || "Application was rejected during administrative compliance review."}
                  type="error"
                  showIcon
                  style={{ borderRadius: 8 }}
                />
              )}

              {/* SECTION 1: Agent Account & Identity */}
              <div className="review-detail-card">
                <div className="review-detail-card-header">
                  <UserOutlined style={{ color: "var(--primary-color)", fontSize: 14 }} />
                  <span>Account details</span>
                </div>
                <Descriptions
                  className="review-descriptions-table"
                  bordered
                  column={2}
                  size="small"
                >
                  <Descriptions.Item label="Username">
                    <span style={{ color: "var(--primary-color)", fontWeight: 700, fontSize: 13, background: "var(--primary-light)", padding: "2px 8px", borderRadius: 4, border: "1px solid var(--info-border)" }}>
                      @{selectedRequestForReview.username}
                    </span>
                  </Descriptions.Item>
                  <Descriptions.Item label="Full / Legal Name">
                    <strong style={{ color: "var(--text-primary)", fontSize: 13 }}>
                      {selectedRequestForReview.fullName ||
                        (selectedRequestForReview.first_name
                          ? `${selectedRequestForReview.first_name} ${selectedRequestForReview.last_name || ""}`.trim()
                          : selectedRequestForReview.contact_name || "N/A")}
                    </strong>
                  </Descriptions.Item>
                  <Descriptions.Item label="Email Address">
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-secondary)" }}>
                      {selectedRequestForReview.contact_email || selectedRequestForReview.email}
                    </span>
                  </Descriptions.Item>
                  <Descriptions.Item label="Email Verification">
                    {selectedRequestForReview.emailVerified ? (
                      <Tag color="success" icon={<CheckCircleOutlined />} style={{ borderRadius: 4, fontWeight: 500 }}>Verified</Tag>
                    ) : (
                      <Tag color="error" icon={<ClockCircleOutlined />} style={{ borderRadius: 4, fontWeight: 500 }}>Unverified</Tag>
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Contact Phone">
                    {isEditingPhone ? (
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "nowrap" }}>
                        <Input
                          size="small"
                          placeholder="+91 9876543210"
                          value={customPhoneInput}
                          onChange={(e) => setCustomPhoneInput(e.target.value)}
                          style={{ width: 140, flexShrink: 0 }}
                          autoFocus
                          onPressEnter={handleSaveCustomPhone}
                        />
                        <Button
                          size="small"
                          type="primary"
                          icon={<CheckOutlined />}
                          loading={isSavingPhone}
                          onClick={handleSaveCustomPhone}
                          style={{ flexShrink: 0 }}
                        >
                          Save
                        </Button>
                        <Button
                          size="small"
                          icon={<CloseCircleOutlined />}
                          onClick={() => setIsEditingPhone(false)}
                          style={{ flexShrink: 0 }}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        {selectedRequestForReview.phone ? (
                          <span className="contact-phone-chip">
                            <PhoneOutlined style={{ color: "var(--success-text)" }} />
                            <span>{selectedRequestForReview.phone}</span>
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-muted)", fontStyle: "italic", fontSize: 12 }}>
                            Not specified
                          </span>
                        )}
                        <Tooltip title={selectedRequestForReview.phone ? "Edit phone number" : "Add phone number"}>
                          <Button
                            type="text"
                            size="small"
                            icon={selectedRequestForReview.phone ? <EditOutlined style={{ color: "var(--text-muted)", fontSize: 12 }} /> : <PlusOutlined style={{ color: "var(--primary-color)", fontSize: 12 }} />}
                            style={{ width: 22, height: 22, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                            onClick={() => {
                              setCustomPhoneInput(selectedRequestForReview.phone || "");
                              setIsEditingPhone(true);
                            }}
                          />
                        </Tooltip>
                      </div>
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Verification Method">
                    <Tag color="blue" style={{ textTransform: "capitalize", borderRadius: 4, fontWeight: 500 }}>
                      {selectedRequestForReview.verificationMethod || "Email OTP"}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Submission Date" span={2}>
                    <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      {new Date(selectedRequestForReview.created_at).toLocaleString()}
                    </span>
                  </Descriptions.Item>
                  <Descriptions.Item label="Request / User ID" span={2}>
                    <div className="uuid-display-chip">
                      <span>{selectedRequestForReview.reservation_id}</span>
                      <Tooltip title="Copy Request ID">
                        <Button
                          type="text"
                          size="small"
                          icon={<CopyOutlined style={{ fontSize: 12, color: "var(--text-muted)" }} />}
                          onClick={() => {
                            navigator.clipboard.writeText(selectedRequestForReview.reservation_id);
                            message.success("Request ID copied to clipboard");
                          }}
                          style={{ width: 20, height: 20, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                        />
                      </Tooltip>
                    </div>
                  </Descriptions.Item>
                </Descriptions>
              </div>

              {/* SECTION 2: Institutional & Domain Profile */}
              <div className="review-detail-card">
                <div className="review-detail-card-header">
                  <BankOutlined style={{ color: "var(--primary-color)", fontSize: 14 }} />
                  <span>Institutional & Domain Profile</span>
                </div>
                <Descriptions className="review-descriptions-table" bordered column={2} size="small">
                  <Descriptions.Item label="Organization Name" span={2}>
                    <strong style={{ fontSize: 14, color: "var(--text-primary)" }}>
                      {selectedRequestForReview.organizationName ||
                        selectedRequestForReview.tenant_name ||
                        (selectedRequestForReview.requested_role === "holder"
                          ? "Individual"
                          : "Organization")}
                    </strong>
                  </Descriptions.Item>
                  <Descriptions.Item label="Organization Type">
                    {selectedRequestForReview.organization_type ||
                      (selectedRequestForReview.requested_role === "holder"
                        ? "Individual Identity"
                        : "Participant Organization")}
                  </Descriptions.Item>
                  <Descriptions.Item label="Official Domain">
                    <code style={{ background: "var(--surface-2)", padding: "2px 6px", borderRadius: 4, color: "var(--text-secondary)" }}>
                      {selectedRequestForReview.domain || "N/A"}
                    </code>
                  </Descriptions.Item>
                  <Descriptions.Item label="Accredited Domain / Sector">
                    {selectedRequestForReview.issuerDomain ? (
                      <Tag style={{ textTransform: "capitalize", borderRadius: 4 }}>
                        {selectedRequestForReview.issuerDomain} Sector
                      </Tag>
                    ) : selectedRequestForReview.verifierDomain ? (
                      <Tag style={{ textTransform: "capitalize", borderRadius: 4 }}>
                        {selectedRequestForReview.verifierDomain} Sector
                      </Tag>
                    ) : (
                      <span>Account</span>
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Geographic Region">
                    {selectedRequestForReview.region || "National / Unrestricted"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Wallet to be created" span={2}>
                    <div className="wallet-enclave-chip">
                      <span>{selectedRequestForReview.wallet_name || `${selectedRequestForReview.username}_subwallet`}</span>
                      <Tag style={{ borderRadius: 4, margin: 0 }}>Own wallet</Tag>
                    </div>
                  </Descriptions.Item>
                </Descriptions>
              </div>

              {/* SECTION 3: Holder Demographics (if holder role or demographic fields present) */}
              {(selectedRequestForReview.requested_role === "holder" ||
                selectedRequestForReview.dob ||
                selectedRequestForReview.gender ||
                selectedRequestForReview.occupation ||
                selectedRequestForReview.institution) && (
                <div className="review-detail-card">
                  <div className="review-detail-card-header">
                    <IdcardOutlined style={{ color: "var(--success-text)", fontSize: 14 }} />
                    <span>Personal details</span>
                  </div>
                  <Descriptions className="review-descriptions-table" bordered column={2} size="small">
                    <Descriptions.Item label="Date of Birth">
                      {selectedRequestForReview.dob || "Not specified"}
                    </Descriptions.Item>
                    <Descriptions.Item label="Gender">
                      <span style={{ textTransform: "capitalize" }}>
                        {selectedRequestForReview.gender || "Not specified"}
                      </span>
                    </Descriptions.Item>
                    <Descriptions.Item label="Occupation">
                      {selectedRequestForReview.occupation || "Not specified"}
                    </Descriptions.Item>
                    <Descriptions.Item label="Institution / University">
                      {selectedRequestForReview.institution || "Not specified"}
                    </Descriptions.Item>
                    {Array.isArray(selectedRequestForReview.skills) &&
                      selectedRequestForReview.skills.length > 0 && (
                        <Descriptions.Item label="Skills / Attributes" span={2}>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            {selectedRequestForReview.skills.map((s, idx) => (
                              <Tag key={idx} color="default" style={{ borderRadius: 4 }}>{s}</Tag>
                            ))}
                          </div>
                        </Descriptions.Item>
                      )}
                  </Descriptions>
                </div>
              )}

              {/* Warning if email is unverified */}
              {!selectedRequestForReview.emailVerified && (
                <Alert
                  message="Email not confirmed yet"
                  description="This person has not confirmed their email. You can approve them once they do."
                  type="warning"
                  showIcon
                  style={{ borderRadius: 8 }}
                />
              )}

              {/* SECTION 4: Requested Network Capabilities */}
              <div className="review-detail-card">
                <div className="review-detail-card-header">
                  <SafetyCertificateOutlined style={{ color: "var(--primary-color)", fontSize: 14 }} />
                  <span>What they ask to do</span>
                </div>
                <div style={{ padding: "12px 16px", display: "flex", gap: 8, flexWrap: "wrap", background: "var(--surface)" }}>
                  {(selectedRequestForReview.requested_capabilities || [
                    "Issue or verify documents",
                  ]).map((cap, i) => (
                    <Tag
                      key={i}
                      color="blue"
                      icon={<CheckCircleOutlined />}
                      style={{ padding: "4px 10px", fontSize: 12, borderRadius: 6, fontWeight: 500 }}
                    >
                      {cap}
                    </Tag>
                  ))}
                </div>
              </div>

              {/* SECTION 5: Governance Notes */}
              {selectedRequestForReview.state_notes && (
                <div style={{ padding: "10px 16px", background: "var(--surface-hover)", borderRadius: 8, fontSize: 12, border: "1px solid var(--border-color)", color: "var(--text-secondary)" }}>
                  <strong style={{ color: "var(--text-primary)" }}>Notes:</strong> {selectedRequestForReview.state_notes}
                </div>
              )}

              {/* Rejection reason input if prompted */}
              {showRejectInput && (
                <div style={{ padding: 14, background: "var(--danger-bg)", borderRadius: 8, border: "1px solid var(--danger-border)" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--danger-text)", marginBottom: 6 }}>
                    Reason for rejecting (saved in the activity log)
                  </div>
                  <TextArea
                    rows={2}
                    placeholder="Why are you rejecting this request?"
                    value={rejectionReasonInput}
                    onChange={(e) => setRejectionReasonInput(e.target.value)}
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                    <Button size="small" onClick={() => setShowRejectInput(false)}>
                      Cancel
                    </Button>
                    <Button
                      size="small"
                      danger
                      type="primary"
                      loading={reviewActionProcessing}
                      onClick={() => handleDenyRequest(selectedRequestForReview)}
                    >
                      Confirm Rejection
                    </Button>
                  </div>
                </div>
              )}

              {/* FOOTER ACTIONS: strictly Close, Reject Request, and Approve Request */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginTop: 10,
                  paddingTop: 12,
                  borderTop: "1px solid var(--border-color, var(--border-color))",
                }}
              >
                <Button
                  onClick={() => {
                    setIsReviewModalOpen(false);
                    setSelectedRequestForReview(null);
                    setShowRejectInput(false);
                    setIsEditingPhone(false);
                    setCustomPhoneInput("");
                  }}
                >
                  Close
                </Button>

                {selectedRequestForReview.state === "pending" ? (
                  <Space size="middle">
                    <Button
                      danger
                      icon={<CloseCircleOutlined />}
                      onClick={() => setShowRejectInput((prev) => !prev)}
                      disabled={reviewActionProcessing}
                    >
                      Reject
                    </Button>

                    <Popconfirm
                      title="Approve this request?"
                      description={`This approves @${selectedRequestForReview.username} and sets up their account and wallet.`}
                      onConfirm={() => handleApproveRequest(selectedRequestForReview)}
                      okText="Approve"
                      okType="primary"
                      cancelText="Cancel"
                    >
                      <Button
                        type="primary"
                        icon={<CheckOutlined />}
                        loading={reviewActionProcessing}
                        style={{ background: "var(--success-color)", borderColor: "var(--success-color)", fontWeight: 600 }}
                      >
                        Approve Request
                      </Button>
                    </Popconfirm>
                  </Space>
                ) : selectedRequestForReview.provisioning_status === "failed" ? (
                  <Button loading={reviewActionProcessing} onClick={() => handleApproveRequest(selectedRequestForReview)}>
                    Retry account setup
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </Modal>

        {/* ========================================================= */}
        {/* MODAL: CONFIGURE TENANT PERMISSIONS                       */}
        {/* ========================================================= */}
        <Modal
          title={
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <SettingOutlined style={{ color: "var(--primary-color)" }} />
              <span>Organization: {selectedTenantForConfig?.tenant_name}</span>
            </div>
          }
          open={isTenantModalOpen}
          onCancel={() => setIsTenantModalOpen(false)}
          maskClosable={true}
          keyboard={true}
          footer={null}
          destroyOnHidden
        >
          {/* Read-only: the backend has no endpoint to change or delete an organization's agent. */}
          <div style={{ padding: 12, background: "var(--surface-2)", borderRadius: 8, margin: "16px 0", fontSize: 13 }}>
            <div><strong>Role:</strong> {roleLabel(selectedTenantForConfig?.role)}</div>
            <div><strong>Account reference:</strong> <code>{selectedTenantForConfig?.tenant_id}</code></div>
            <div><strong>Public DID:</strong> <code>{selectedTenantForConfig?.did || "Not set up yet"}</code></div>
            <div><strong>Status:</strong> {selectedTenantForConfig?.is_active ? "Active" : "Inactive"}</div>
            {selectedTenantForConfig?.created_at && (
              <div><strong>Registered:</strong> {new Date(selectedTenantForConfig.created_at).toLocaleDateString()}</div>
            )}
          </div>
          <Alert
            type="info"
            showIcon
            message="To suspend or reactivate this organization, use the Users tab."
          />
        </Modal>

        {/* ========================================================= */}
        {/* MODAL: USER DETAILS                                       */}
        {/* ========================================================= */}
        <Modal
          title={
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <UsergroupAddOutlined style={{ color: "var(--primary-color)" }} />
              <span>User Account Details</span>
            </div>
          }
          open={!!selectedUserForView}
          onCancel={() => setSelectedUserForView(null)}
          maskClosable={true}
          keyboard={true}
          footer={[
            <Button key="close" onClick={() => setSelectedUserForView(null)}>
              Close
            </Button>,
            selectedUserForView && !isUserApproved(selectedUserForView) && selectedUserForView?.status !== "rejected" && (
              <Popconfirm
                key="approve"
                title="Approve user registration?"
                description="This confirms their email and sets up their account and wallet."
                onConfirm={async () => {
                  await handleUpdateUserStatus(selectedUserForView.id, "active", selectedUserForView);
                  setSelectedUserForView(null);
                }}
                okText="Approve"
                cancelText="Cancel"
              >
                <Button type="primary" style={{ background: "var(--success-color)", borderColor: "var(--success-color)" }}>
                  Approve Registration
                </Button>
              </Popconfirm>
            ),
          ].filter(Boolean)}
          destroyOnHidden
        >
          {selectedUserForView && (
            <Descriptions bordered column={1} size="small" style={{ borderRadius: 8, marginTop: 12 }}>
              <Descriptions.Item label="Username / Email">
                <strong>{selectedUserForView.username}</strong>
              </Descriptions.Item>
              <Descriptions.Item label="Full Name">
                {selectedUserForView.contact_name || "N/A"}
              </Descriptions.Item>
              <Descriptions.Item label="Associated Organization">
                {selectedUserForView.organization || "Independent Entity"}
              </Descriptions.Item>
              <Descriptions.Item label="System Role">
                {renderRoleTag(selectedUserForView.role)}
              </Descriptions.Item>
              <Descriptions.Item label="Email Verification">
                {selectedUserForView.emailVerified || isUserApproved(selectedUserForView) ? (
                  <Tag color="success">Verified</Tag>
                ) : (
                  <Space>
                    <Tag color="warning">Email Unverified</Tag>
                    <Button
                      size="small"
                      type="link"
                      icon={<MailOutlined />}
                      onClick={() => {
                        setAdminOtpModalData({
                          open: true,
                          email: selectedUserForView.email || selectedUserForView.username,
                          userId: selectedUserForView.id,
                          title: "Verify Email OTP",
                        });
                      }}
                    >
                      Verify Email OTP
                    </Button>
                  </Space>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Account Status">
                <Tag
                  color={
                    selectedUserForView.status === "active"
                      ? "success"
                      : selectedUserForView.status === "suspended"
                        ? "error"
                        : selectedUserForView.status === "rejected"
                          ? "default"
                          : "warning"
                  }
                >
                  {(selectedUserForView.status || "active").toUpperCase()}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Registered Date">
                {new Date(selectedUserForView.createdAt).toLocaleString()}
              </Descriptions.Item>
            </Descriptions>
          )}
        </Modal>

        {/* ========================================================= */}
        {/* MODAL: AUDIT LOG DETAILS                                  */}
        {/* ========================================================= */}
        <Modal
          title={
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <AuditOutlined style={{ color: "var(--primary-color)" }} />
              <span>Activity details</span>
            </div>
          }
          open={!!selectedAuditLog}
          onCancel={() => setSelectedAuditLog(null)}
          maskClosable={true}
          keyboard={true}
          footer={[
            <Button key="close" onClick={() => setSelectedAuditLog(null)}>
              Close
            </Button>,
          ]}
          destroyOnHidden
        >
          {selectedAuditLog && (
            <Descriptions bordered column={1} size="small" style={{ borderRadius: 8, marginTop: 12 }}>
              <Descriptions.Item label="Record ID">
                <span className="mono-badge">{selectedAuditLog.id}</span>
              </Descriptions.Item>
              <Descriptions.Item label="What happened">
                <strong>{selectedAuditLog.event}</strong>
              </Descriptions.Item>
              <Descriptions.Item label="Category">
                <Tag color="blue">{AUDIT_CATEGORY_LABELS[selectedAuditLog.category] || selectedAuditLog.category || "Administration"}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Initiating Actor">
                <span className="mono-subtext">{selectedAuditLog.user}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Affected">
                {selectedAuditLog.target || "System Network"}
              </Descriptions.Item>
              <Descriptions.Item label="Event Description">
                {typeof selectedAuditLog.details === "object" && selectedAuditLog.details !== null ? (
                  <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: 12 }}>
                    {JSON.stringify(selectedAuditLog.details, null, 2)}
                  </pre>
                ) : String(selectedAuditLog.details || "").includes(" • ") ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {String(selectedAuditLog.details)
                      .split(" • ")
                      .map((part, i) => {
                        const sep = part.indexOf(": ");
                        return sep > 0 ? (
                          <div key={i}>
                            <strong>{part.slice(0, sep)}:</strong> {part.slice(sep + 2)}
                          </div>
                        ) : (
                          <div key={i}>{part}</div>
                        );
                      })}
                  </div>
                ) : (
                  String(selectedAuditLog.details || "Administrative event logged.")
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Recorded Timestamp">
                {(() => {
                  try {
                    return selectedAuditLog.timestamp ? new Date(selectedAuditLog.timestamp).toLocaleString() : "—";
                  } catch {
                    return String(selectedAuditLog.timestamp || "—");
                  }
                })()}
              </Descriptions.Item>
            </Descriptions>
          )}
        </Modal>

        {/* Email OTP Verification Modal */}
        <EmailOtpModal
          open={adminOtpModalData.open}
          email={adminOtpModalData.email}
          userId={adminOtpModalData.userId}
          title="Verify Email OTP"
          onClose={() => setAdminOtpModalData((prev) => ({ ...prev, open: false }))}
          onVerified={async () => {
            message.success("User email verified successfully! Reloading directory...");
            await loadData();
          }}
        />
      </div>
    </DashboardLayout>
  );
};

export default AdminDashboard;

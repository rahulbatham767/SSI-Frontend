import { useState, useEffect } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { message } from "antd";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import {
  UserOutlined,
  LockOutlined,
  EyeOutlined,
  EyeInvisibleOutlined,
  SunOutlined,
  MoonOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  BankOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  MailOutlined,
  PhoneOutlined,
  CalendarOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import TrustDiagram from "../Home/TrustDiagram";
import { authService } from "../../services/apiClient";
import { authApi } from "../../services/api";
import { normalizePhone } from "../../utils/phone";
import cdacLogo from "../../assets/cdac-logo.png";
import "./LoginPage.css";
import { ROLE_LABELS, ROLE_TABS, roleLabel } from "../../copy/terms";

const LoginPage = ({ role: propRole, initialMode = "login" }) => {
  const { role: paramRole } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { login, register, logout, user } = useAuth();
  const { dark, toggleTheme } = useTheme();

  const activeRole = propRole || paramRole || "issuer";

  // Determine mode: "login", "register", "verify-otp", "forgot-password", or "reset-password"
  const isRegisterRoute = location.pathname.startsWith("/register") || initialMode === "register";
  const [mode, setMode] = useState(
    initialMode === "check-status" ? "check-status" : isRegisterRoute && activeRole !== "admin" ? "register" : "login"
  );

  // Registration status lookup (public endpoint, by username or registration reference)
  const [statusState, setStatusState] = useState({ query: "", loading: false, result: null, notFound: false, errorMsg: "" });

  // In-Card Email OTP State
  const [otpState, setOtpState] = useState({
    email: "",
    userId: "",
    otp: "",
    isVerifying: false,
    isResending: false,
    resendCooldown: 0,
    errorMsg: "",
    isSuccess: false,
  });

  // In-card Aadhaar offline e-KYC step (after registering with the e-KYC method). The upload is
  // authorised by the onboarding token the register call returned (set on the API client).
  // Shown under the contact number once the field has been left with an invalid value.
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [ekycState, setEkycState] = useState({
    userId: "",
    file: null,
    shareCode: "",
    isVerifying: false,
    isSwitching: false,
    errorMsg: "",
    isSuccess: false,
  });

  // In-Card Forgot & Reset Password State
  const [resetState, setResetState] = useState({
    email: "",
    code: "",
    newPassword: "",
    confirmPassword: "",
    isSendingCode: false,
    isResetting: false,
    resendCooldown: 0,
    errorMsg: "",
    isSuccess: false,
    showNewPassword: false,
    showConfirmPassword: false,
  });

  const roleMeta = {
    issuer: {
      name: ROLE_LABELS.issuer,
      icon: <BankOutlined />,
      subtitle: "For organizations that issue digital documents",
      color: "var(--primary-color)",
    },
    holder: {
      name: ROLE_LABELS.holder,
      icon: <UserOutlined />,
      subtitle: "Keep and share your own digital documents",
      color: "var(--primary-color)",
    },
    verifier: {
      name: ROLE_LABELS.verifier,
      icon: <SafetyCertificateOutlined />,
      subtitle: "For organizations that check digital documents",
      color: "var(--warning-text)",
    },
    admin: {
      name: ROLE_LABELS.admin,
      icon: <SettingOutlined />,
      subtitle: "Manage organizations, users and the system",
      color: "var(--primary-color)",
    },
  };

  // -------------------------------------------------------------
  // Login Form State
  // -------------------------------------------------------------
  const [form, setForm] = useState({
    username: "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // -------------------------------------------------------------
  // Registration Form State (Swagger RegisterRequest)
  // -------------------------------------------------------------
  const [regForm, setRegForm] = useState({
    username: "",
    email: "",
    password: "",
    verificationMethod: "email",
    phone: "",
    // Issuer & Verifier fields
    first_name: "",
    last_name: "",
    organizationName: "",
    organizationType: "educational_institution",
    // Issuer only
    CredentialIssuerDomain: "education",
    regionState: "Delhi",
    regionCity: "New Delhi",
    // Holder only
    dob: "",
    gender: "male",
    occupation: "student",
    institutionOrOrganization: "",
  });

  const [regShowPassword, setRegShowPassword] = useState(false);
  const [regError, setRegError] = useState("");
  const [regSuccess, setRegSuccess] = useState("");
  const [resetSuccess, setResetSuccess] = useState("");
  const [isRegSubmitting, setIsRegSubmitting] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState({
    checking: false,
    available: null,
    message: "",
    suggestions: [],
    error: false,
    checkedUsername: "",
  });

  // Real-time username availability check
  const trimmedUsername = regForm.username.trim();
  const isUsernameFormatValid = /^[a-zA-Z0-9_-]{3,50}$/.test(trimmedUsername);
  const isUsernamePending =
    isUsernameFormatValid && usernameStatus.checkedUsername !== trimmedUsername;
  const isUsernameReady =
    isUsernameFormatValid &&
    !isUsernamePending &&
    (usernameStatus.available === true || usernameStatus.error);

  // Real-time password check flags
  const pwd = regForm.password || "";
  const pwdChecks = {
    length: pwd.length >= 8 && pwd.length <= 100,
    upper: /[A-Z]/.test(pwd),
    lower: /[a-z]/.test(pwd),
    digit: /\d/.test(pwd),
    special: /[@$!%*?&^#()[\]{}|/\\-_+=<>.,:;~`]/.test(pwd),
  };
  const isPwdValid = Object.values(pwdChecks).every(Boolean);

  // Real-time reset password check flags
  const resetPwd = resetState.newPassword || "";
  const resetPwdChecks = {
    length: resetPwd.length >= 8 && resetPwd.length <= 100,
    upper: /[A-Z]/.test(resetPwd),
    lower: /[a-z]/.test(resetPwd),
    digit: /\d/.test(resetPwd),
    special: /[@$!%*?&^#()[\]{}|/\\-_+=<>.,:;~`]/.test(resetPwd),
  };
  const isResetPwdValid = Object.values(resetPwdChecks).every(Boolean);
  const passwordsMatch = Boolean(resetPwd && resetPwd === resetState.confirmPassword);

  // Sync state when activeRole changes
  useEffect(() => {
    setForm({
      username: "",
      password: "",
    });
    setLoginError("");
    setRegError("");
    setRegSuccess("");
    setResetSuccess("");
    setIsSubmitting(false);

    // If admin is clicked in register/otp mode, force login mode since admin cannot self-register
    if (activeRole === "admin" && (mode === "register" || mode === "verify-otp" || mode === "verify-ekyc")) {
      setMode("login");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRole]);

  // Debounced username availability check
  useEffect(() => {
    let cancelled = false;

    const timer = setTimeout(async () => {
      if (!isUsernameFormatValid) {
        setUsernameStatus({
          checking: false,
          available: null,
          message: "",
          suggestions: [],
          error: false,
          checkedUsername: trimmedUsername,
        });
        return;
      }

      setUsernameStatus({
        checking: true,
        available: null,
        message: "",
        suggestions: [],
        error: false,
        checkedUsername: trimmedUsername,
      });

      try {
        const res = await authService.checkUsername(trimmedUsername);
        if (cancelled) return;

        const available =
          typeof res?.available === "boolean"
            ? res.available
            : typeof res?.data?.available === "boolean"
              ? res.data.available
              : null;
        const suggestions = Array.isArray(res?.suggestions)
          ? res.suggestions
          : Array.isArray(res?.data?.suggestions)
            ? res.data.suggestions
            : [];

        setUsernameStatus({
          checking: false,
          available,
          message: res?.message || res?.data?.message || "",
          suggestions,
          error: false,
          checkedUsername: trimmedUsername,
        });
      } catch (err) {
        if (cancelled) return;

        setUsernameStatus({
          checking: false,
          available: null,
          message:
            err?.response?.data?.message ||
            err?.message ||
            "Could not verify username availability.",
          suggestions: [],
          error: true,
          checkedUsername: trimmedUsername,
        });
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmedUsername, isUsernameFormatValid]);

  // Resend OTP countdown timer
  useEffect(() => {
    let timer;
    if (otpState.resendCooldown > 0) {
      timer = setInterval(() => {
        setOtpState((prev) => ({
          ...prev,
          resendCooldown: Math.max(0, prev.resendCooldown - 1),
        }));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [otpState.resendCooldown]);

  // Reset password resend code countdown timer
  useEffect(() => {
    let timer;
    if (resetState.resendCooldown > 0) {
      timer = setInterval(() => {
        setResetState((prev) => ({
          ...prev,
          resendCooldown: Math.max(0, prev.resendCooldown - 1),
        }));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resetState.resendCooldown]);

  // Session check - enforce single-portal exclusivity
  useEffect(() => {
    if (user && user.role) {
      const userRole = user.role.toLowerCase();
      const currentPortalRole = activeRole.toLowerCase();

      if (userRole === currentPortalRole) {
        navigate(`/${userRole}-dashboard`, { replace: true });
      } else {
        message.warning({
          content: `Active session detected as ${user.role}. Please log out before switching portals.`,
          key: "portal-session-warning",
          duration: 4,
        });
        navigate(`/${userRole}-dashboard`, { replace: true });
      }
    }
  }, [user, activeRole, navigate]);

  const hasActiveConflictingSession = Boolean(user && user.role !== activeRole);

  const handleRoleChange = (targetRole) => {
    if (targetRole !== activeRole) {
      setMode("login");
      setLoginError("");
      setRegError("");
      setRegSuccess("");
      navigate(`/login/${targetRole}`);
    }
  };

  const handleModeSwitch = (newMode) => {
    if (newMode === "register" && activeRole === "admin") {
      setLoginError("Administrator accounts cannot be created here. Sign in with the account you were given.");
      return;
    }
    setMode(newMode);
    setLoginError("");
    setRegError("");
    setRegSuccess("");
    setResetSuccess("");

    if (newMode === "register" || newMode === "verify-otp") {
      navigate(`/register/${activeRole}`, { replace: true });
    } else {
      navigate(`/login/${activeRole}`, { replace: true });
    }
  };

  // Helper to jump directly to In-Card OTP Verification step
  const switchToOtpVerification = (targetEmail = "") => {
    const emailToUse =
      targetEmail ||
      regForm.email.trim() ||
      (form.username.includes("@") ? form.username.trim() : "");

    setOtpState({
      email: emailToUse,
      userId: "",
      otp: "",
      isVerifying: false,
      isResending: false,
      resendCooldown: 0,
      errorMsg: "",
      isSuccess: false,
    });
    setMode("verify-otp");
  };

  // Login Handlers
  const handleLoginChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;
    setLoginError("");
    setResetSuccess("");
    setIsSubmitting(true);

    try {
      const result = await login({
        ...form,
        role: activeRole,
      });

      const userRole = result?.user?.role || activeRole;

      // Client-side defense-in-depth: assert that authenticated role matches active portal
      if (userRole && userRole.toLowerCase() !== activeRole.toLowerCase()) {
        await logout();
        const regLabel = ROLE_LABELS[userRole.toLowerCase()] || userRole;
        setLoginError(
          `This is an account for: ${regLabel}. Choose the "${regLabel}" tab and sign in there.`
        );
        setIsSubmitting(false);
        return;
      }

      navigate(`/${userRole}-dashboard`, { replace: true });
    } catch (err) {
      const errStr = typeof err === "string" ? err : err.message || "Sign-in failed. Check your username and password.";
      const lower = errStr.toLowerCase();
      if (
        lower.includes("unauthorized portal") ||
        lower.includes("role_mismatch") ||
        lower.includes("registered as")
      ) {
        setLoginError(errStr);
      } else if (
        lower.includes("identity verification") ||
        lower.includes("verify their email") ||
        lower.includes("verification is still pending") ||
        lower.includes("email approval pending") ||
        lower.includes("email unverified")
      ) {
        const potentialEmail = form.username.includes("@") ? form.username.trim() : regForm.email.trim();
        setLoginError(
          <div>
            <div style={{ marginBottom: 6 }}>{errStr}</div>
            <button
              type="button"
              style={{
                color: "var(--primary-color)",
                fontWeight: 700,
                textDecoration: "underline",
                cursor: "pointer",
                padding: 0,
                background: "transparent",
                border: "none",
              }}
              onClick={() => switchToOtpVerification(potentialEmail)}
            >
              Complete account registration verification →
            </button>
          </div>
        );
      } else if (errStr.toLowerCase().includes("invalid credentials")) {
        setLoginError(
          "Wrong username or password. Try again."
        );
      } else {
        setLoginError(errStr);
      }
      setIsSubmitting(false);
    }
  };

  // In-Card OTP Verification Handlers
  const handleInCardVerifyOtp = async (e) => {
    if (e) e.preventDefault();
    const cleanOtp = (otpState.otp || "").trim();
    const cleanEmail = (otpState.email || "").trim();

    if (!cleanOtp) {
      setOtpState((prev) => ({ ...prev, errorMsg: "Please enter the 6-digit OTP code." }));
      return;
    }

    if (!cleanEmail) {
      setOtpState((prev) => ({ ...prev, errorMsg: "Missing recipient email address." }));
      return;
    }

    setOtpState((prev) => ({ ...prev, isVerifying: true, errorMsg: "" }));

    try {
      const payload = {
        email: cleanEmail,
        otp: cleanOtp,
      };
      if (otpState.userId) payload.userId = otpState.userId;

      const res = await authService.verifyEmail(payload);

      if (res?.success || res?.status === 200 || res?.data) {
        setOtpState((prev) => ({ ...prev, isSuccess: true, isVerifying: false, errorMsg: "" }));
        message.success("Email verified successfully!");

        // Auto-fill login form username and transition to login after short delay
        setForm((prev) => ({ ...prev, username: cleanEmail || regForm.username }));
        setLoginError("");

        setTimeout(() => {
          setMode("login");
          setRegSuccess("Your email is confirmed. You can sign in now.");
        }, 1200);
      } else {
        setOtpState((prev) => ({
          ...prev,
          isVerifying: false,
          errorMsg: res?.message || "That code is wrong or has expired. Check it and try again.",
        }));
      }
    } catch (err) {
      const serverMsg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "The code could not be checked. Try again.";
      setOtpState((prev) => ({
        ...prev,
        isVerifying: false,
        errorMsg: serverMsg,
      }));
    }
  };

  const handleInCardResendOtp = async () => {
    if (otpState.resendCooldown > 0 || otpState.isResending) return;
    const cleanEmail = (otpState.email || "").trim();
    if (!cleanEmail) {
      setOtpState((prev) => ({ ...prev, errorMsg: "Missing recipient email address." }));
      return;
    }

    setOtpState((prev) => ({ ...prev, isResending: true, errorMsg: "" }));

    try {
      const res = await authService.resendOtp({ email: cleanEmail });
      if (res?.success || res?.status === 200 || res?.data) {
        message.success("A new code was sent to " + cleanEmail);
        setOtpState((prev) => ({
          ...prev,
          isResending: false,
          resendCooldown: 30,
          errorMsg: "",
        }));
      } else {
        setOtpState((prev) => ({
          ...prev,
          isResending: false,
          errorMsg: res?.message || "The code could not be sent",
        }));
      }
    } catch (err) {
      const serverMsg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "The code could not be sent. Try again.";
      setOtpState((prev) => ({
        ...prev,
        isResending: false,
        errorMsg: serverMsg,
      }));
    }
  };

  // Forgot / Reset Password Handlers
  const switchToForgotPassword = () => {
    const potentialEmail = form.username.includes("@") ? form.username.trim() : "";
    setResetState({
      email: potentialEmail,
      code: "",
      newPassword: "",
      confirmPassword: "",
      isSendingCode: false,
      isResetting: false,
      resendCooldown: 0,
      errorMsg: "",
      isSuccess: false,
      showNewPassword: false,
      showConfirmPassword: false,
    });
    setLoginError("");
    setResetSuccess("");
    setMode("forgot-password");
  };

  const handleSendForgotPassword = async (e) => {
    if (e) e.preventDefault();
    const cleanEmail = (resetState.email || "").trim();
    if (!cleanEmail) {
      setResetState((prev) => ({ ...prev, errorMsg: "Please enter your registered email address." }));
      return;
    }

    setResetState((prev) => ({ ...prev, isSendingCode: true, errorMsg: "" }));

    try {
      const res = await authService.forgotPassword({ email: cleanEmail });
      if (res?.success || res?.status === 200 || res?.data) {
        message.success(`Password reset code sent to ${cleanEmail}`);
        setResetState((prev) => ({
          ...prev,
          isSendingCode: false,
          resendCooldown: 30,
          errorMsg: "",
        }));
        setMode("reset-password");
      } else {
        setResetState((prev) => ({
          ...prev,
          isSendingCode: false,
          errorMsg: res?.message || "Failed to send reset code. Please verify your email.",
        }));
      }
    } catch (err) {
      const serverMsg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to send password reset code. Please check the email entered.";
      setResetState((prev) => ({
        ...prev,
        isSendingCode: false,
        errorMsg: serverMsg,
      }));
    }
  };

  const handleResendResetCode = async () => {
    if (resetState.resendCooldown > 0 || resetState.isSendingCode) return;
    const cleanEmail = (resetState.email || "").trim();
    if (!cleanEmail) return;

    setResetState((prev) => ({ ...prev, isSendingCode: true, errorMsg: "" }));

    try {
      const res = await authService.forgotPassword({ email: cleanEmail });
      if (res?.success || res?.status === 200 || res?.data) {
        message.success(`New reset code sent to ${cleanEmail}`);
        setResetState((prev) => ({
          ...prev,
          isSendingCode: false,
          resendCooldown: 30,
          errorMsg: "",
        }));
      } else {
        setResetState((prev) => ({
          ...prev,
          isSendingCode: false,
          errorMsg: res?.message || "Failed to resend reset code.",
        }));
      }
    } catch (err) {
      setResetState((prev) => ({
        ...prev,
        isSendingCode: false,
        errorMsg: err?.response?.data?.message || err?.message || "Failed to resend reset code.",
      }));
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    if (e) e.preventDefault();
    const cleanEmail = (resetState.email || "").trim();
    const cleanCode = (resetState.code || "").trim();

    if (!cleanEmail) {
      setResetState((prev) => ({ ...prev, errorMsg: "Missing recipient email address." }));
      return;
    }

    if (!cleanCode) {
      setResetState((prev) => ({ ...prev, errorMsg: "Please enter the 6-digit verification code." }));
      return;
    }

    if (!isResetPwdValid) {
      setResetState((prev) => ({
        ...prev,
        errorMsg: "Password must be 8-100 characters and include uppercase, lowercase, number, and special character.",
      }));
      return;
    }

    if (resetState.newPassword !== resetState.confirmPassword) {
      setResetState((prev) => ({ ...prev, errorMsg: "Passwords do not match." }));
      return;
    }

    setResetState((prev) => ({ ...prev, isResetting: true, errorMsg: "" }));

    try {
      const payload = {
        email: cleanEmail,
        code: cleanCode,
        newPassword: resetState.newPassword,
      };

      const res = await authService.resetPassword(payload);

      if (res?.success || res?.status === 200 || res?.data) {
        setResetState((prev) => ({
          ...prev,
          isResetting: false,
          isSuccess: true,
          errorMsg: "",
        }));
        message.success("Password reset successfully!");

        // Pre-fill login username
        setForm((prev) => ({ ...prev, username: cleanEmail, password: "" }));
        setLoginError("");
        setResetSuccess("Password reset successfully! Please sign in with your updated password.");

        setTimeout(() => {
          setMode("login");
        }, 1200);
      } else {
        setResetState((prev) => ({
          ...prev,
          isResetting: false,
          errorMsg: res?.message || "Failed to reset password. Please check your verification code.",
        }));
      }
    } catch (err) {
      const serverMsg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        "Failed to reset password. Please check the code and try again.";
      setResetState((prev) => ({
        ...prev,
        isResetting: false,
        errorMsg: serverMsg,
      }));
    }
  };

  // Registration Handlers
  const handleRegChange = (e) => {
    const { name, value } = e.target;
    setRegForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleRegister = async (e) => {
    if (e) e.preventDefault();
    if (isRegSubmitting) return;
    setRegError("");
    setRegSuccess("");

    // Validate username format and availability
    if (!isUsernameFormatValid) {
      setRegError("Username can only contain alphanumeric characters, underscores, and hyphens (3-50 chars).");
      return;
    }

    if (!isUsernamePending && usernameStatus.available === false) {
      setRegError("That username is already taken. Please choose a different one.");
      return;
    }

    if (isUsernamePending || usernameStatus.checking || (usernameStatus.available !== true && !usernameStatus.error)) {
      setRegError("Please wait while we verify your username availability.");
      return;
    }

    // Validate password complexity
    if (!isPwdValid) {
      setRegError("Password does not meet complexity requirements (uppercase, lowercase, number, special char, 8-100 chars).");
      return;
    }

    // Validate role-specific required fields
    if (activeRole === "issuer" || activeRole === "verifier") {
      if (!regForm.first_name.trim() || !regForm.last_name.trim()) {
        setRegError("Enter your first and last name.");
        return;
      }
      if (!regForm.organizationName.trim()) {
        setRegError("Legal entity or institution name is required.");
        return;
      }
    }

    if (activeRole === "issuer") {
      if (!regForm.regionState || !regForm.regionCity) {
        setRegError("Enter the state and city where your organization works.");
        return;
      }
    }

    // Contact number: required for individuals (as the backend requires), optional otherwise, and
    // always checked with the backend's rule and sent in one form (+91XXXXXXXXXX).
    let cleanPhone;
    if (regForm.phone?.trim()) {
      const phone = normalizePhone(regForm.phone);
      if (!phone.ok) {
        setRegError(phone.message);
        return;
      }
      cleanPhone = phone.value;
    } else if (activeRole === "holder") {
      setRegError("Enter your mobile number.");
      return;
    }
    if (activeRole === "holder" && !regForm.dob?.trim()) {
      setRegError("Enter your date of birth.");
      return;
    }
    const cleanFirstName = regForm.first_name?.trim() || undefined;
    const cleanLastName = regForm.last_name?.trim() || undefined;
    const cleanFullName = cleanFirstName ? `${cleanFirstName} ${cleanLastName || ""}`.trim() : undefined;

    // Construct Swagger RegisterRequest payload with full phone & identity aliases
    const payload = {
      username: regForm.username.trim(),
      email: regForm.email.trim(),
      password: regForm.password,
      role: activeRole,
      verificationMethod: regForm.verificationMethod || "email",
      phone: cleanPhone,
      contact_phone: cleanPhone,
      phoneNumber: cleanPhone,
      contactPhone: cleanPhone,
      mobile: cleanPhone,
      first_name: cleanFirstName,
      last_name: cleanLastName,
      fullName: cleanFullName,
    };

    if (activeRole === "issuer") {
      payload.organizationName = regForm.organizationName.trim();
      payload.organizationType = regForm.organizationType;
      payload.CredentialIssuerDomain = regForm.CredentialIssuerDomain;
      payload.region = {
        state: regForm.regionState.trim(),
        city: regForm.regionCity.trim(),
      };
    } else if (activeRole === "verifier") {
      payload.organizationName = regForm.organizationName.trim();
      payload.organizationType = regForm.organizationType;
    } else if (activeRole === "holder") {
      if (regForm.dob) payload.dob = regForm.dob.trim();
      if (regForm.gender) payload.gender = regForm.gender;
      if (regForm.occupation) payload.occupation = regForm.occupation;
      if (regForm.institutionOrOrganization) {
        payload.institutionOrOrganization = regForm.institutionOrOrganization.trim();
      }
    }

    setIsRegSubmitting(true);

    try {
      const res = await register(payload);
      const registeredEmail = regForm.email.trim();
      const newUserId = res?.data?.userId || res?.data?.id || res?.userId || "";

      // Registration details are not cached in this browser: the admin reads them from the backend.

      setForm((prev) => ({ ...prev, username: regForm.username.trim() }));
      setIsRegSubmitting(false);

      // Aadhaar e-KYC: no email code is sent; the next step is the offline ZIP upload.
      if ((res?.verificationMethod || payload.verificationMethod) === "ekyc") {
        setRegSuccess("");
        setEkycState({
          userId: newUserId,
          file: null,
          shareCode: "",
          isVerifying: false,
          isSwitching: false,
          errorMsg: "",
          isSuccess: false,
        });
        setMode("verify-ekyc");
        return;
      }

      setRegSuccess(
        res?.message ||
        `Registration submitted! Verification code sent to ${registeredEmail}.`
      );

      // Smoothly transition inside the same registration card to Step 2: OTP Verification
      setOtpState({
        email: registeredEmail,
        userId: newUserId,
        otp: "",
        isVerifying: false,
        isResending: false,
        resendCooldown: 30,
        errorMsg: "",
        isSuccess: false,
      });
      setMode("verify-otp");
    } catch (err) {
      setRegError(typeof err === "string" ? err : err.message || "Registration failed. Please check inputs.");
      setIsRegSubmitting(false);
    }
  };

  const EKYC_MAX_BYTES = 15 * 1024 * 1024; // the backend's upload limit

  const handleEkycFile = (e) => {
    const file = e.target.files?.[0] || null;
    let errorMsg = "";
    if (file && !/\.(zip|xml)$/i.test(file.name)) errorMsg = "Choose the Aadhaar offline e-KYC file (.zip).";
    else if (file && file.size > EKYC_MAX_BYTES) errorMsg = "The file is larger than 15 MB.";
    setEkycState((prev) => ({ ...prev, file: errorMsg ? null : file, errorMsg }));
  };

  const handleEkycSubmit = async (e) => {
    e.preventDefault();
    if (!ekycState.userId) {
      setEkycState((prev) => ({ ...prev, errorMsg: "Your registration was not found. Please register again." }));
      return;
    }
    if (!ekycState.file) {
      setEkycState((prev) => ({ ...prev, errorMsg: "Choose your Aadhaar offline e-KYC ZIP file." }));
      return;
    }
    if (!/^\d{4}$/.test(ekycState.shareCode)) {
      setEkycState((prev) => ({ ...prev, errorMsg: "Enter the 4-digit share code you set when downloading the file." }));
      return;
    }
    setEkycState((prev) => ({ ...prev, isVerifying: true, errorMsg: "" }));
    try {
      await authService.verifyEkyc({
        userId: ekycState.userId,
        file: ekycState.file,
        shareCode: ekycState.shareCode,
      });
      // Nothing from the Aadhaar file is kept in this page.
      setEkycState((prev) => ({ ...prev, isVerifying: false, isSuccess: true, file: null, shareCode: "" }));
    } catch (err) {
      setEkycState((prev) => ({
        ...prev,
        isVerifying: false,
        errorMsg:
          err?.response?.data?.message ||
          err?.message ||
          "Your identity could not be confirmed. Check the file and share code.",
      }));
    }
  };

  // Switch this registration to an email code (the backend sends one) and go to that step.
  const handleEkycUseEmail = async () => {
    setEkycState((prev) => ({ ...prev, isSwitching: true, errorMsg: "" }));
    try {
      await authApi.changeVerificationMethod({ userId: ekycState.userId, verificationMethod: "email" });
      setRegForm((prev) => ({ ...prev, verificationMethod: "email" }));
      setEkycState((prev) => ({ ...prev, isSwitching: false }));
      setOtpState({
        email: regForm.email.trim(),
        userId: ekycState.userId,
        otp: "",
        isVerifying: false,
        isResending: false,
        resendCooldown: 30,
        errorMsg: "",
        isSuccess: false,
      });
      setMode("verify-otp");
    } catch (err) {
      setEkycState((prev) => ({
        ...prev,
        isSwitching: false,
        errorMsg: err?.response?.data?.message || err?.message || "Could not switch to an email code.",
      }));
    }
  };

  const handleCheckStatus = async (e) => {
    e.preventDefault();
    const query = statusState.query.trim();
    if (!query) {
      setStatusState((prev) => ({ ...prev, errorMsg: "Enter the username you registered with." }));
      return;
    }
    setStatusState((prev) => ({ ...prev, loading: true, result: null, notFound: false, errorMsg: "" }));
    try {
      const res = await authService.getRegistrationStatus(query);
      const d = res?.data;
      if (!d) throw new Error("No status returned");
      // APPROVED and REGISTERED both mean the account can sign in (as the backend's message says).
      const state = ["APPROVED", "REGISTERED"].includes(d.registrationStatus)
        ? "approved"
        : ["REJECTED", "FAILED"].includes(d.registrationStatus)
          ? "rejected"
          : "pending";
      setStatusState((prev) => ({
        ...prev,
        loading: false,
        result: { username: d.username, role: d.role, state, message: d.message },
      }));
    } catch (err) {
      const notFound = err?.response?.status === 404;
      setStatusState((prev) => ({
        ...prev,
        loading: false,
        notFound,
        // No response at all means the server could not be reached (network, or the server is down).
        errorMsg: notFound
          ? ""
          : !err?.response
            ? "The server could not be reached. Check your connection and try again."
            : err?.response?.status === 429
              ? "Too many checks. Wait a few minutes and try again."
              : "The status could not be checked. Try again in a moment.",
      }));
    }
  };

  const currentRoleInfo = roleMeta[activeRole] || roleMeta.issuer;

  return (
    <div className="unified-login-page">
      {/* Background Subtle Contour Grid */}
      <div className="subtle-bg-grid" />

      {/* Top Navbar */}
      <header className="login-navbar">
        <div className="login-brand" onClick={() => navigate("/")} style={{ cursor: "pointer" }}>
          <div className="login-brand-icon">
            <img src={cdacLogo} alt="C-DAC" />
          </div>
          <div className="login-brand-name">SSI Platform</div>
        </div>

        <div className="login-nav-right">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => navigate("/")}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <ArrowLeftOutlined /> Back to Home
          </button>

          <button
            className="theme-toggle-btn"
            onClick={toggleTheme}
            title={dark ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
          >
            {dark ? <SunOutlined /> : <MoonOutlined />}
          </button>
        </div>
      </header>

      {/* Main Split Container: Diagram on Left + Folder-Tabbed Auth on Right */}
      <main className="login-main-container">
        <div className="login-split-card">
          {/* Left Side: 3D Isometric Trust Diagram */}
          <div className="login-diagram-panel">
            <div className="diagram-panel-header">
              <h2>
                {mode === "register" || mode === "verify-otp" || mode === "verify-ekyc"
                  ? "Create an account"
                  : mode === "forgot-password" || mode === "reset-password"
                    ? "Reset your password"
                    : "Choose your portal"}
              </h2>
              <p>
                Organizations that issue documents, individuals, organizations that check documents, and administrators each have their own portal. Pick one in the picture or the tabs.
              </p>
            </div>

            <div className="diagram-embed-container">
              <TrustDiagram
                activeRole={activeRole}
                onSelectRole={handleRoleChange}
                interactive={true}
              />
            </div>

            <div className="diagram-agent-indicator">
              <span className="indicator-dot" />
              <span>Selected: <strong>{currentRoleInfo.name}</strong></span>
            </div>
          </div>

          {/* Right Side: Folder Tabbed Auth Panel */}
          <div className="login-folder-panel">
            {/* Top Folder Tabs: issuer | holder | verifier | admin */}
            <div className="folder-tabs-bar" role="tablist" aria-label="Portal">
              {["issuer", "holder", "verifier", "admin"].map((r) => {
                const isActive = activeRole === r;
                return (
                  <button
                    key={r}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`folder-tab ${isActive ? "active-folder-tab" : ""}`}
                    onClick={() => handleRoleChange(r)}
                  >
                    <span className="tab-label">{ROLE_TABS[r]}</span>
                  </button>
                );
              })}
            </div>

            {/* Folder Card Body */}
            <div className="folder-card-body">
              {/* Top Row: Heading */}
              <div className="folder-body-header">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <h3 className="login-heading">
                    {mode === "register"
                      ? "Create account"
                      : mode === "verify-otp"
                        ? "Verify your email"
                        : mode === "verify-ekyc"
                          ? "Confirm your identity"
                          : mode === "check-status"
                            ? "Registration status"
                        : mode === "forgot-password"
                          ? "Forgot password"
                          : mode === "reset-password"
                            ? "Set a new password"
                            : "Sign in"}
                  </h3>
                  <span className="active-role-pill">
                    {currentRoleInfo.icon}
                    <span>{currentRoleInfo.name}</span>
                  </span>
                </div>

                {activeRole === "admin" && (
                  <span className="admin-lock-badge">Staff only</span>
                )}
                {(mode === "verify-otp" || mode === "verify-ekyc") && (
                  <span className="step-badge-indicator">Step 2 of 2</span>
                )}
                {mode === "forgot-password" && (
                  <span className="step-badge-indicator">Step 1 of 2</span>
                )}
                {mode === "reset-password" && (
                  <span className="step-badge-indicator">Step 2 of 2</span>
                )}
              </div>

              <p className="login-subtext">
                {mode === "register"
                  ? `Create an account for: ${currentRoleInfo.name}.`
                  : mode === "verify-otp"
                    ? `Enter the 6-digit code we sent to your email to activate your account.`
                    : mode === "verify-ekyc"
                      ? `Upload your Aadhaar offline e-KYC file to confirm your name and date of birth.`
                      : mode === "check-status"
                        ? `See whether your account has been approved.`
                    : mode === "forgot-password"
                      ? `Enter your registered email address to receive a password reset code.`
                      : mode === "reset-password"
                        ? `Enter the verification code sent to your email and set your new password.`
                        : `Enter your username and password.`}
              </p>



              {hasActiveConflictingSession && (
                <div
                  className="session-conflict-card animate-in"
                  style={{
                    padding: "24px 20px",
                    background: "var(--surface-2, var(--surface-hover))",
                    borderRadius: 8,
                    border: "1px solid var(--border-color, var(--border-color))",
                    textAlign: "center",
                    marginTop: 16,
                  }}
                >
                  <LockOutlined style={{ fontSize: 36, color: "var(--primary-color)", marginBottom: 12 }} />
                  <h3 style={{ fontSize: 16, fontWeight: 700, margin: "0 0 8px", color: "var(--text-primary)" }}>
                    You are already signed in
                  </h3>
                  <p
                    style={{
                      fontSize: 13,
                      color: "var(--text-secondary)",
                      lineHeight: 1.5,
                      margin: "0 0 20px",
                    }}
                  >
                    You are signed in to the <strong>{roleLabel(user?.role)}</strong> portal as{" "}
                    <code>{user?.username}</code>. Only one portal can be open at a time in this browser.
                    To use the <strong>{roleLabel(activeRole)}</strong> portal, sign out first.
                  </p>
                  <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => navigate(`/${user?.role}-dashboard`, { replace: true })}
                      style={{
                        padding: "9px 18px",
                        borderRadius: 8,
                        background: "var(--primary-dark)",
                        color: "#FFFFFF",
                        border: "none",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Return to {user?.role?.toUpperCase()} Dashboard
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await logout();
                      }}
                      style={{
                        padding: "9px 18px",
                        borderRadius: 8,
                        background: "transparent",
                        color: "var(--danger-text)",
                        border: "1px solid var(--danger-color)",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Log Out
                    </button>
                  </div>
                </div>
              )}

              {/* ======================================================= */}
              {/* MODE 1: LOGIN FORM                                      */}
              {/* ======================================================= */}
              {!hasActiveConflictingSession && mode === "login" && (
                <>
                  {resetSuccess && (
                    <div className="login-success-banner animate-in" style={{ marginBottom: 16 }}>
                      <CheckCircleOutlined style={{ fontSize: 16, color: "var(--success-text)" }} />
                      <div>
                        <strong>Password Reset Successful!</strong>
                        <div style={{ fontSize: 12, opacity: 0.9 }}>{resetSuccess}</div>
                      </div>
                    </div>
                  )}

                  {loginError && (
                    <div className="login-error-banner animate-in">
                      <span>{loginError}</span>
                    </div>
                  )}

                  <form onSubmit={handleLogin} className="folder-form-content">
                    {/* Username Field */}
                    <div className="form-group-custom">
                      <label htmlFor="username">Username or Email</label>
                      <div className="input-wrapper-custom">
                        <UserOutlined className="input-icon-custom" />
                        <input
                          id="username"
                          name="username"
                          type="text"
                          required
                          value={form.username}
                          onChange={handleLoginChange}
                          placeholder={`${activeRole}@example.com`}
                          autoComplete="username"
                        />
                      </div>
                    </div>

                    {/* Password Field */}
                    <div className="form-group-custom">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                        <label htmlFor="password" style={{ margin: 0 }}>Password</label>
                        <button
                          type="button"
                          className="forgot-password-link"
                          onClick={switchToForgotPassword}
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="input-wrapper-custom">
                        <LockOutlined className="input-icon-custom" />
                        <input
                          id="password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          required
                          value={form.password}
                          onChange={handleLoginChange}
                          placeholder="Enter password..."
                          autoComplete="current-password"
                        />
                        <button
                          type="button"
                          className="pwd-toggle-btn"
                          onClick={() => setShowPassword(!showPassword)}
                          tabIndex="-1"
                        >
                          {showPassword ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                        </button>
                      </div>
                    </div>

                    {/* Submit Button */}
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="folder-submit-btn"
                    >
                      {isSubmitting ? (
                        <span>Authenticating...</span>
                      ) : (
                        <>
                          <span>Login as {currentRoleInfo.name}</span>
                          <ArrowRightOutlined className="btn-arrow" />
                        </>
                      )}
                    </button>
                  </form>

                  {/* Switch to Register link (For Issuer, Holder, Verifier) */}
                  {activeRole !== "admin" && (
                    <div className="switch-auth-link">
                      <span>Need a new {currentRoleInfo.name} account?</span>
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => handleModeSwitch("register")}
                      >
                        Register here →
                      </button>
                    </div>
                  )}
                  <div className="switch-auth-link" style={{ marginTop: 6 }}>
                    <span>Already registered and waiting?</span>
                    <button type="button" className="text-link-btn" onClick={() => handleModeSwitch("check-status")}>
                      Check registration status →
                    </button>
                  </div>
                </>
              )}

              {/* ======================================================= */}
              {/* MODE 1b: REGISTRATION STATUS (was the /check-status page) */}
              {/* ======================================================= */}
              {!hasActiveConflictingSession && mode === "check-status" && (
                <>
                  {statusState.errorMsg && (
                    <div className="login-error-banner animate-in">
                      <span>{statusState.errorMsg}</span>
                    </div>
                  )}

                  <form onSubmit={handleCheckStatus} className="folder-form-content">
                    <div className="form-group-custom">
                      <label htmlFor="status-query">Username</label>
                      <div className="input-wrapper-custom">
                        <UserOutlined className="input-icon-custom" />
                        <input
                          id="status-query"
                          type="text"
                          autoFocus
                          autoComplete="username"
                          value={statusState.query}
                          onChange={(e) =>
                            setStatusState((prev) => ({ ...prev, query: e.target.value, errorMsg: "", notFound: false }))
                          }
                          placeholder="The username you registered with"
                        />
                      </div>
                    </div>

                    <button type="submit" disabled={statusState.loading} className="folder-submit-btn">
                      {statusState.loading ? (
                        <span>Checking...</span>
                      ) : (
                        <>
                          <span>Check status</span>
                          <ArrowRightOutlined className="btn-arrow" />
                        </>
                      )}
                    </button>
                  </form>

                  {statusState.notFound && (
                    <div className="login-error-banner animate-in" style={{ marginTop: 12 }}>
                      <span>No registration was found for that username. Check the spelling.</span>
                    </div>
                  )}

                  {statusState.result && (
                    <div
                      className={statusState.result.state === "approved" ? "login-success-banner animate-in" : "login-error-banner animate-in"}
                      style={{
                        marginTop: 12,
                        ...(statusState.result.state === "pending"
                          ? { background: "rgba(37,99,235,0.06)", borderColor: "rgba(37,99,235,0.2)", color: "var(--text-primary)" }
                          : {}),
                      }}
                    >
                      <div>
                        <strong>
                          {statusState.result.state === "approved"
                            ? "Approved"
                            : statusState.result.state === "rejected"
                              ? "Not approved"
                              : "Waiting for review"}
                        </strong>
                        <div style={{ fontSize: 12, opacity: 0.9 }}>
                          {statusState.result.username}
                          {statusState.result.role ? ` · ${roleLabel(statusState.result.role)}` : ""}
                        </div>
                        <div style={{ fontSize: 12, marginTop: 4 }}>
                          {statusState.result.state === "pending"
                            ? "An administrator will review your registration. You will get an email once it is approved."
                            : statusState.result.message}
                        </div>
                        {statusState.result.state === "approved" && statusState.result.role && (
                          <button
                            type="button"
                            className="text-link-btn"
                            style={{ marginTop: 6 }}
                            onClick={() => navigate(`/login/${statusState.result.role}`)}
                          >
                            Sign in →
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="switch-auth-link" style={{ marginTop: 14 }}>
                    <button type="button" className="text-link-btn" onClick={() => handleModeSwitch("login")}>
                      ← Back to Sign In
                    </button>
                  </div>
                </>
              )}

              {/* ======================================================= */}
              {/* MODE 2: REGISTER FORM (Matches Swagger RegisterRequest) */}
              {/* ======================================================= */}
              {!hasActiveConflictingSession && mode === "register" && (
                <>
                  <div className="in-card-stepper">
                    <div className="in-card-step active">
                      <span className="step-circle">1</span>
                      <span className="step-label">Account Details</span>
                    </div>
                    <div className="in-card-step-connector" />
                    {/* Step 2 follows the chosen method and opens only after step 1 is sent. An
                        unconfirmed account can still enter its email code from Sign In. */}
                    <div className="in-card-step">
                      <span className="step-circle">2</span>
                      <span className="step-label">
                        {regForm.verificationMethod === "ekyc" ? "Confirm identity" : "Confirm email"}
                      </span>
                    </div>
                  </div>

                  {regError && (
                    <div className="login-error-banner animate-in">
                      <span>{regError}</span>
                    </div>
                  )}

                  {regSuccess && (
                    <div className="login-success-banner animate-in">
                      <CheckCircleOutlined style={{ fontSize: 16 }} />
                      <div>
                        <strong>{regSuccess}</strong>
                        <div style={{ fontSize: 11, opacity: 0.85 }}>Switching to Sign In...</div>
                      </div>
                    </div>
                  )}

                  {/* <div className="reg-toolbar-row">
                    <span className="reg-hint-tag">
                      <AuditOutlined /> Swagger v1.0 • {currentRoleInfo.name} Spec
                    </span>
                  </div> */}

                  <form onSubmit={handleRegister} className="folder-form-content">
                    {/* Common: Username & Email in 2 columns */}
                    <div className="form-row-2">
                      <div className="form-group-custom">
                        <label htmlFor="reg-username">
                          Username <span className="req-asterisk">*</span>
                        </label>
                        <div className="input-wrapper-custom">
                          <UserOutlined className="input-icon-custom" />
                          <input
                            id="reg-username"
                            name="username"
                            type="text"
                            required
                            minLength={3}
                            maxLength={50}
                            value={regForm.username}
                            onChange={handleRegChange}
                            placeholder={`e.g. rahul_${activeRole}`}
                            autoComplete="username"
                          />
                        </div>

                        {trimmedUsername.length > 0 && (
                          <div
                            className={`username-status-row ${isUsernamePending || usernameStatus.checking
                              ? "checking"
                              : !isUsernameFormatValid
                                ? "invalid"
                                : usernameStatus.available === true
                                  ? "available"
                                  : usernameStatus.available === false
                                    ? "taken"
                                    : usernameStatus.error
                                      ? "error"
                                      : ""
                              }`}
                          >
                            {isUsernamePending || usernameStatus.checking ? (
                              <>
                                <ReloadOutlined spin className="username-status-icon" />
                                <span>Checking availability...</span>
                              </>
                            ) : !isUsernameFormatValid ? (
                              <>
                                <CloseCircleOutlined className="username-status-icon" />
                                <span>Use 3-50 letters, numbers, underscores, or hyphens.</span>
                              </>
                            ) : usernameStatus.available === true ? (
                              <>
                                <CheckCircleOutlined className="username-status-icon" />
                                <span>{usernameStatus.message || "Username is available"}</span>
                              </>
                            ) : usernameStatus.available === false ? (
                              <>
                                <CloseCircleOutlined className="username-status-icon" />
                                <span>{usernameStatus.message || "Username is already taken"}</span>
                              </>
                            ) : usernameStatus.error ? (
                              <>
                                <CloseCircleOutlined className="username-status-icon" />
                                <span>{usernameStatus.message}</span>
                              </>
                            ) : null}
                          </div>
                        )}

                        {!isUsernamePending && usernameStatus.available === false && usernameStatus.suggestions.length > 0 && (
                          <div className="username-suggestions">
                            <span className="username-suggestions-label">Try:</span>
                            {usernameStatus.suggestions.map((suggestion) => (
                              <button
                                key={suggestion}
                                type="button"
                                className="username-suggestion-chip"
                                onClick={() =>
                                  setRegForm((prev) => ({ ...prev, username: suggestion }))
                                }
                              >
                                {suggestion}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="form-group-custom">
                        <label htmlFor="reg-email">
                          Email Address <span className="req-asterisk">*</span>
                        </label>
                        <div className="input-wrapper-custom">
                          <MailOutlined className="input-icon-custom" />
                          <input
                            id="reg-email"
                            name="email"
                            type="email"
                            required
                            maxLength={100}
                            value={regForm.email}
                            onChange={handleRegChange}
                            placeholder="e.g. name@domain.com"
                            autoComplete="email"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Common: Password with live complexity checks */}
                    <div className="form-group-custom">
                      <label htmlFor="reg-password">
                        Strong Password <span className="req-asterisk">*</span>
                      </label>
                      <div className="input-wrapper-custom">
                        <LockOutlined className="input-icon-custom" />
                        <input
                          id="reg-password"
                          name="password"
                          type={regShowPassword ? "text" : "password"}
                          required
                          value={regForm.password}
                          onChange={handleRegChange}
                          placeholder="e.g. P@ssword1234"
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          className="pwd-toggle-btn"
                          onClick={() => setRegShowPassword(!regShowPassword)}
                          tabIndex="-1"
                        >
                          {regShowPassword ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                        </button>
                      </div>

                      {/* Password Requirements Checklist */}
                      <div className="password-checklist-grid">
                        <span className={`pwd-check-item ${pwdChecks.length ? "valid" : ""}`}>
                          {pwdChecks.length ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 8-100 chars
                        </span>
                        <span className={`pwd-check-item ${pwdChecks.upper ? "valid" : ""}`}>
                          {pwdChecks.upper ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 1 Uppercase (A-Z)
                        </span>
                        <span className={`pwd-check-item ${pwdChecks.lower ? "valid" : ""}`}>
                          {pwdChecks.lower ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 1 Lowercase (a-z)
                        </span>
                        <span className={`pwd-check-item ${pwdChecks.digit ? "valid" : ""}`}>
                          {pwdChecks.digit ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 1 Number (0-9)
                        </span>
                        <span className={`pwd-check-item ${pwdChecks.special ? "valid" : ""}`}>
                          {pwdChecks.special ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 1 Special Char
                        </span>
                      </div>
                    </div>

                    {/* Common: Verification Method & Phone */}
                    <div className="form-row-2">
                      <div className="form-group-custom">
                        <label htmlFor="reg-verificationMethod">How to confirm your account</label>
                        <select
                          id="reg-verificationMethod"
                          name="verificationMethod"
                          className="custom-select"
                          value={regForm.verificationMethod}
                          onChange={handleRegChange}
                        >
                          {/* "Standard KYC" was the same backend method as Aadhaar e-KYC. e-Pramaan has
                              no sign-in step on the web yet, so choosing it left the user stuck. */}
                          <option value="email">Code by email</option>
                          <option value="ekyc">Aadhaar offline e-KYC (ZIP file)</option>
                        </select>
                      </div>

                      <div className="form-group-custom">
                        <label htmlFor="reg-phone">
                          Mobile number {activeRole === "holder" && <span className="req-asterisk">*</span>}
                        </label>
                        <div className="input-wrapper-custom">
                          <PhoneOutlined className="input-icon-custom" />
                          <input
                            id="reg-phone"
                            name="phone"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            maxLength={25}
                            value={regForm.phone}
                            onChange={handleRegChange}
                            onBlur={() => setPhoneTouched(true)}
                            aria-invalid={phoneTouched && Boolean(regForm.phone?.trim()) && !normalizePhone(regForm.phone).ok}
                            aria-describedby="reg-phone-hint"
                            placeholder="+91 98765 43210"
                          />
                        </div>
                        {phoneTouched && regForm.phone?.trim() && !normalizePhone(regForm.phone).ok && (
                          <div id="reg-phone-hint" role="alert" style={{ fontSize: 12, color: "var(--danger-text)", marginTop: 4 }}>
                            {normalizePhone(regForm.phone).message}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* =================================================== */}
                    {/* Role-Specific Fields for ISSUER & VERIFIER          */}
                    {/* =================================================== */}
                    {(activeRole === "issuer" || activeRole === "verifier") && (
                      <>
                        <div className="form-row-2">
                          <div className="form-group-custom">
                            <label htmlFor="reg-first_name">
                              First Name <span className="req-asterisk">*</span>
                            </label>
                            <input
                              id="reg-first_name"
                              name="first_name"
                              type="text"
                              required
                              maxLength={100}
                              className="custom-input-simple"
                              value={regForm.first_name}
                              onChange={handleRegChange}
                              placeholder="e.g. Rahul"
                            />
                          </div>
                          <div className="form-group-custom">
                            <label htmlFor="reg-last_name">
                              Last Name <span className="req-asterisk">*</span>
                            </label>
                            <input
                              id="reg-last_name"
                              name="last_name"
                              type="text"
                              required
                              maxLength={100}
                              className="custom-input-simple"
                              value={regForm.last_name}
                              onChange={handleRegChange}
                              placeholder="e.g. Batham"
                            />
                          </div>
                        </div>

                        <div className="form-group-custom">
                          <label htmlFor="reg-organizationName">
                            Organization Name <span className="req-asterisk">*</span>
                          </label>
                          <div className="input-wrapper-custom">
                            <BankOutlined className="input-icon-custom" />
                            <input
                              id="reg-organizationName"
                              name="organizationName"
                              type="text"
                              required
                              maxLength={200}
                              value={regForm.organizationName}
                              onChange={handleRegChange}
                              placeholder="e.g. Delhi Technological University"
                            />
                          </div>
                        </div>

                        <div className="form-group-custom">
                          <label htmlFor="reg-organizationType">
                            Organization Type <span className="req-asterisk">*</span>
                          </label>
                          <select
                            id="reg-organizationType"
                            name="organizationType"
                            className="custom-select"
                            value={regForm.organizationType}
                            onChange={handleRegChange}
                          >
                            <option value="educational_institution">Educational Institution</option>
                            <option value="government_agency">Government Agency</option>
                            <option value="financial_institution">Financial Institution</option>
                            <option value="healthcare_provider">Healthcare Provider</option>
                            <option value="private_enterprise">Private Enterprise</option>
                            <option value="non_profit">Non-Profit Organization</option>
                          </select>
                        </div>
                      </>
                    )}

                    {/* =================================================== */}
                    {/* Issuer ONLY Fields                                  */}
                    {/* =================================================== */}
                    {activeRole === "issuer" && (
                      <>
                        <div className="form-group-custom">
                          <label htmlFor="reg-CredentialIssuerDomain">
                            Credential Issuer Domain <span className="req-asterisk">*</span>
                          </label>
                          <select
                            id="reg-CredentialIssuerDomain"
                            name="CredentialIssuerDomain"
                            className="custom-select"
                            value={regForm.CredentialIssuerDomain}
                            onChange={handleRegChange}
                          >
                            <option value="education">Education & Academia</option>
                            <option value="identity">Identity & Civil Status</option>
                            <option value="finance">Finance & Banking</option>
                            <option value="employment">Employment & Corporate</option>
                            <option value="healthcare">Healthcare & Medical</option>
                            <option value="governance">Governance & Public Services</option>
                            <option value="membership">Membership & Professional</option>
                            <option value="business">Business & Trade</option>
                          </select>
                        </div>

                        <div className="form-row-2">
                          <div className="form-group-custom">
                            <label htmlFor="reg-regionState">
                              State <span className="req-asterisk">*</span>
                            </label>
                            <input
                              id="reg-regionState"
                              name="regionState"
                              type="text"
                              required
                              className="custom-input-simple"
                              value={regForm.regionState}
                              onChange={handleRegChange}
                              placeholder="e.g. Delhi"
                            />
                          </div>
                          <div className="form-group-custom">
                            <label htmlFor="reg-regionCity">
                              City <span className="req-asterisk">*</span>
                            </label>
                            <input
                              id="reg-regionCity"
                              name="regionCity"
                              type="text"
                              required
                              className="custom-input-simple"
                              value={regForm.regionCity}
                              onChange={handleRegChange}
                              placeholder="e.g. New Delhi"
                            />
                          </div>
                        </div>
                      </>
                    )}

                    {/* =================================================== */}
                    {/* Holder ONLY Fields                                  */}
                    {/* =================================================== */}
                    {activeRole === "holder" && (
                      <>
                        <div className="form-row-2">
                          <div className="form-group-custom">
                            <label htmlFor="reg-first_name">First Name</label>
                            <input
                              id="reg-first_name"
                              name="first_name"
                              type="text"
                              maxLength={100}
                              className="custom-input-simple"
                              value={regForm.first_name}
                              onChange={handleRegChange}
                              placeholder="e.g. Amit"
                            />
                          </div>
                          <div className="form-group-custom">
                            <label htmlFor="reg-last_name">Last Name</label>
                            <input
                              id="reg-last_name"
                              name="last_name"
                              type="text"
                              maxLength={100}
                              className="custom-input-simple"
                              value={regForm.last_name}
                              onChange={handleRegChange}
                              placeholder="e.g. Kumar"
                            />
                          </div>
                        </div>

                        <div className="form-row-2">
                          <div className="form-group-custom">
                            <label htmlFor="reg-dob">
                              Date of Birth <span className="required-star">*</span>
                            </label>
                            <div className="input-wrapper-custom">
                              <CalendarOutlined className="input-icon-custom" />
                              <input
                                id="reg-dob"
                                name="dob"
                                type="text"
                                maxLength={20}
                                value={regForm.dob}
                                onChange={handleRegChange}
                                placeholder="DD-MM-YYYY (e.g. 15-08-1998)"
                              />
                            </div>
                          </div>

                          <div className="form-group-custom">
                            <label htmlFor="reg-gender">Gender</label>
                            <select
                              id="reg-gender"
                              name="gender"
                              className="custom-select"
                              value={regForm.gender}
                              onChange={handleRegChange}
                            >
                              <option value="male">Male</option>
                              <option value="female">Female</option>
                              <option value="other">Other</option>
                            </select>
                          </div>
                        </div>

                        <div className="form-row-2">
                          <div className="form-group-custom">
                            <label htmlFor="reg-occupation">Occupation</label>
                            <select
                              id="reg-occupation"
                              name="occupation"
                              className="custom-select"
                              value={regForm.occupation}
                              onChange={handleRegChange}
                            >
                              <option value="student">Student</option>
                              <option value="self-employed">Self-Employed</option>
                              <option value="salaried">Salaried Professional</option>
                            </select>
                          </div>

                          <div className="form-group-custom">
                            <label htmlFor="reg-institutionOrOrganization">Institution or employer</label>
                            <input
                              id="reg-institutionOrOrganization"
                              name="institutionOrOrganization"
                              type="text"
                              maxLength={200}
                              className="custom-input-simple"
                              value={regForm.institutionOrOrganization}
                              onChange={handleRegChange}
                              placeholder="e.g. IIT Bombay"
                            />
                          </div>
                        </div>
                      </>
                    )}

                    {/* Submit Registration Button */}
                    <button
                      type="submit"
                      disabled={isRegSubmitting || !isPwdValid || !isUsernameReady}
                      className="folder-submit-btn"
                      style={{ background: "var(--primary-color)" }}
                    >
                      {isRegSubmitting ? (
                        <span>Creating your account...</span>
                      ) : (
                        <>
                          <span>Register as {currentRoleInfo.name}</span>
                          <ArrowRightOutlined className="btn-arrow" />
                        </>
                      )}
                    </button>
                  </form>

                  {/* Switch to Login link */}
                  <div className="switch-auth-link">
                    <span>Already have an account?</span>
                    <button
                      type="button"
                      className="text-link-btn"
                      onClick={() => handleModeSwitch("login")}
                    >
                      Sign In here →
                    </button>
                  </div>
                </>
              )}

              {/* ======================================================= */}
              {/* MODE 3b: IN-CARD AADHAAR OFFLINE E-KYC                  */}
              {/* ======================================================= */}
              {!hasActiveConflictingSession && mode === "verify-ekyc" && (
                <>
                  <div className="in-card-stepper">
                    <div className="in-card-step completed">
                      <span className="step-circle">
                        <CheckCircleOutlined />
                      </span>
                      <span className="step-label">Account Details</span>
                    </div>
                    <div className="in-card-step-connector completed" />
                    <div className="in-card-step active">
                      <span className="step-circle">2</span>
                      <span className="step-label">Confirm identity</span>
                    </div>
                  </div>

                  {ekycState.isSuccess ? (
                    <>
                      <div className="login-success-banner animate-in">
                        <CheckCircleOutlined style={{ fontSize: 16 }} />
                        <div>
                          <strong>Identity confirmed</strong>
                          <div style={{ fontSize: 12, opacity: 0.9 }}>
                            An administrator will now review your registration. You will get an email once it is approved.
                          </div>
                        </div>
                      </div>
                      <div className="in-card-otp-nav-links" style={{ marginTop: 16 }}>
                        <button type="button" className="text-link-btn" onClick={() => handleModeSwitch("check-status")}>
                          Check registration status
                        </button>
                        <span>•</span>
                        <button type="button" className="text-link-btn" onClick={() => handleModeSwitch("login")}>
                          Sign In
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 14, padding: "9px 12px", background: "rgba(37,99,235,0.06)", borderRadius: 8, border: "1px solid rgba(37,99,235,0.15)", lineHeight: 1.5 }}>
                        Download your <strong>Aadhaar Paperless Offline e-KYC</strong> ZIP file from the UIDAI website. You set a 4-digit
                        share code while downloading it. The name and date of birth you registered with must match your Aadhaar.
                      </div>

                      {ekycState.errorMsg && (
                        <div className="login-error-banner animate-in">
                          <span>{ekycState.errorMsg}</span>
                        </div>
                      )}

                      <form onSubmit={handleEkycSubmit} className="folder-form-content">
                        <div className="form-group-custom">
                          <label htmlFor="ekyc-zip-input">
                            Aadhaar offline e-KYC file (.zip) <span className="req-asterisk">*</span>
                          </label>
                          <input
                            id="ekyc-zip-input"
                            type="file"
                            accept=".zip,application/zip,application/x-zip-compressed"
                            disabled={ekycState.isVerifying}
                            onChange={handleEkycFile}
                            className="custom-input-simple"
                          />
                        </div>

                        <div className="form-group-custom">
                          <label htmlFor="ekyc-share-code">
                            Share code (4 digits) <span className="req-asterisk">*</span>
                          </label>
                          <div className="input-wrapper-custom">
                            <SafetyCertificateOutlined className="input-icon-custom" style={{ color: "var(--primary-color)" }} />
                            <input
                              id="ekyc-share-code"
                              type="password"
                              inputMode="numeric"
                              autoComplete="off"
                              maxLength={4}
                              disabled={ekycState.isVerifying}
                              value={ekycState.shareCode}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, "").slice(0, 4);
                                setEkycState((prev) => ({ ...prev, shareCode: val, errorMsg: "" }));
                              }}
                              placeholder="••••"
                              className="in-card-otp-input-field"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={ekycState.isVerifying || ekycState.isSwitching || !ekycState.file || ekycState.shareCode.length !== 4}
                          className="folder-submit-btn"
                          style={{ background: "var(--primary-color)" }}
                        >
                          {ekycState.isVerifying ? (
                            <span>Checking...</span>
                          ) : (
                            <>
                              <span>Confirm identity</span>
                              <ArrowRightOutlined className="btn-arrow" />
                            </>
                          )}
                        </button>
                      </form>

                      <div className="in-card-otp-nav-links" style={{ marginTop: 12 }}>
                        <button
                          type="button"
                          className="text-link-btn"
                          disabled={ekycState.isVerifying || ekycState.isSwitching}
                          onClick={handleEkycUseEmail}
                        >
                          {ekycState.isSwitching ? "Switching..." : "Use an email code instead"}
                        </button>
                        <span>•</span>
                        <button type="button" className="text-link-btn" onClick={() => handleModeSwitch("login")}>
                          Sign In instead
                        </button>
                      </div>
                    </>
                  )}
                </>
              )}

              {/* ======================================================= */}
              {/* MODE 3: IN-CARD EMAIL OTP VERIFICATION                 */}
              {/* ======================================================= */}
              {!hasActiveConflictingSession && mode === "verify-otp" && (
                <>
                  <div className="in-card-stepper">
                    <div
                      className="in-card-step completed clickable"
                      onClick={() => setMode("register")}
                      title="Back to Account Details"
                    >
                      <span className="step-circle">
                        <CheckCircleOutlined />
                      </span>
                      <span className="step-label">Account Details</span>
                    </div>
                    <div className="in-card-step-connector completed" />
                    <div className="in-card-step active">
                      <span className="step-circle">2</span>
                      <span className="step-label">Confirm email</span>
                    </div>
                  </div>

                  <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 14, padding: "9px 12px", background: "rgba(37,99,235,0.06)", borderRadius: 8, border: "1px solid rgba(37,99,235,0.15)", lineHeight: 1.45 }}>
                    ℹ️ <strong>Activate your account:</strong> enter the code we emailed you. If you requested a password reset, please <button type="button" onClick={() => handleModeSwitch("login")} style={{ color: "var(--primary-color)", fontWeight: 600, background: "none", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline" }}>return to Sign In</button> and click <em>Forgot password?</em>.
                  </div>

                  {otpState.errorMsg && (
                    <div className="login-error-banner animate-in">
                      <span>{otpState.errorMsg}</span>
                    </div>
                  )}

                  {otpState.isSuccess && (
                    <div className="login-success-banner animate-in">
                      <CheckCircleOutlined style={{ fontSize: 16 }} />
                      <div>
                        <strong>Email confirmed</strong>
                        <div style={{ fontSize: 11, opacity: 0.85 }}>
                          Redirecting to Sign In...
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Target Email Box */}
                  <div className="in-card-otp-email-box">
                    <div className="in-card-otp-email-info">
                      <MailOutlined style={{ fontSize: 18, color: "var(--primary-color)" }} />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--text-secondary)",
                            fontWeight: 600,
                            textTransform: "uppercase",
                            letterSpacing: "0.5px",
                          }}
                        >
                          Verification Code Sent To
                        </div>
                        <div className="email-addr">
                          {otpState.email || regForm.email || "Registered Email"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="in-card-change-email-btn"
                      onClick={() => setMode("register")}
                    >
                      Edit Details
                    </button>
                  </div>

                  <form onSubmit={handleInCardVerifyOtp} className="folder-form-content">
                    <div className="form-group-custom">
                      <label htmlFor="in-card-otp-input">
                        6-digit code <span className="req-asterisk">*</span>
                      </label>
                      <div className="input-wrapper-custom">
                        <SafetyCertificateOutlined className="input-icon-custom" style={{ color: "var(--primary-color)" }} />
                        <input
                          id="in-card-otp-input"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoFocus
                          maxLength={6}
                          disabled={otpState.isSuccess || otpState.isVerifying}
                          value={otpState.otp}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, "").slice(0, 6);
                            setOtpState((prev) => ({ ...prev, otp: val, errorMsg: "" }));
                          }}
                          placeholder="••••••"
                          className="in-card-otp-input-field"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={otpState.isVerifying || otpState.isSuccess || otpState.otp.trim().length === 0}
                      className="folder-submit-btn"
                      style={{ background: "var(--primary-color)" }}
                    >
                      {otpState.isVerifying ? (
                        <span>Checking...</span>
                      ) : otpState.isSuccess ? (
                        <span>Verified!</span>
                      ) : (
                        <>
                          <span>Confirm email</span>
                          <ArrowRightOutlined className="btn-arrow" />
                        </>
                      )}
                    </button>
                  </form>

                  <div className="in-card-otp-footer">
                    <div className="in-card-resend-wrap">
                      {otpState.resendCooldown > 0 ? (
                        <span className="resend-countdown-text">
                          Resend OTP in <strong>{otpState.resendCooldown}s</strong>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="in-card-resend-btn"
                          disabled={otpState.isResending || otpState.isSuccess}
                          onClick={handleInCardResendOtp}
                        >
                          <ReloadOutlined className={otpState.isResending ? "spin" : ""} />
                          <span>{otpState.isResending ? "Sending..." : "Resend OTP"}</span>
                        </button>
                      )}
                    </div>

                    <div className="in-card-otp-nav-links">
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => setMode("register")}
                      >
                        ← Back to Details
                      </button>
                      <span>•</span>
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => handleModeSwitch("login")}
                      >
                        Sign In instead
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* ======================================================= */}
              {/* MODE 4: FORGOT PASSWORD (STEP 1: REQUEST RESET CODE)   */}
              {/* ======================================================= */}
              {!hasActiveConflictingSession && mode === "forgot-password" && (
                <>
                  <div className="in-card-stepper">
                    <div className="in-card-step active">
                      <span className="step-circle">1</span>
                      <span className="step-label">Request Code</span>
                    </div>
                    <div className="in-card-step-connector" />
                    <div
                      className="in-card-step clickable"
                      onClick={() => setMode("reset-password")}
                      title="Already have a reset code"
                    >
                      <span className="step-circle">2</span>
                      <span className="step-label">Set New Password</span>
                    </div>
                  </div>

                  {resetState.errorMsg && (
                    <div className="login-error-banner animate-in">
                      <span>{resetState.errorMsg}</span>
                    </div>
                  )}

                  <form onSubmit={handleSendForgotPassword} className="folder-form-content">
                    <div className="form-group-custom">
                      <label htmlFor="forgot-email">
                        Registered Email Address <span className="req-asterisk">*</span>
                      </label>
                      <div className="input-wrapper-custom">
                        <MailOutlined className="input-icon-custom" />
                        <input
                          id="forgot-email"
                          type="email"
                          required
                          autoFocus
                          value={resetState.email}
                          onChange={(e) =>
                            setResetState((prev) => ({
                              ...prev,
                              email: e.target.value,
                              errorMsg: "",
                            }))
                          }
                          placeholder="e.g. name@domain.com"
                          autoComplete="email"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={resetState.isSendingCode || !resetState.email.trim()}
                      className="folder-submit-btn"
                      style={{ background: "var(--primary-color)" }}
                    >
                      {resetState.isSendingCode ? (
                        <span>Sending Reset Code...</span>
                      ) : (
                        <>
                          <span>Send Password Reset Code</span>
                          <ArrowRightOutlined className="btn-arrow" />
                        </>
                      )}
                    </button>
                  </form>

                  <div className="in-card-otp-footer">
                    <div className="in-card-otp-nav-links">
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => handleModeSwitch("login")}
                      >
                        ← Return to Sign In
                      </button>
                      <span>•</span>
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => setMode("reset-password")}
                      >
                        Have a code? Enter code →
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* ======================================================= */}
              {/* MODE 5: RESET PASSWORD (STEP 2: VERIFY CODE & NEW PWD) */}
              {/* ======================================================= */}
              {!hasActiveConflictingSession && mode === "reset-password" && (
                <>
                  <div className="in-card-stepper">
                    <div
                      className="in-card-step completed clickable"
                      onClick={() => setMode("forgot-password")}
                      title="Back to Email Step"
                    >
                      <span className="step-circle">
                        <CheckCircleOutlined />
                      </span>
                      <span className="step-label">Request Code</span>
                    </div>
                    <div className="in-card-step-connector completed" />
                    <div className="in-card-step active">
                      <span className="step-circle">2</span>
                      <span className="step-label">Set New Password</span>
                    </div>
                  </div>

                  {resetState.errorMsg && (
                    <div className="login-error-banner animate-in">
                      <span>{resetState.errorMsg}</span>
                    </div>
                  )}

                  {resetState.isSuccess && (
                    <div className="login-success-banner animate-in">
                      <CheckCircleOutlined style={{ fontSize: 16 }} />
                      <div>
                        <strong>Password Reset Successfully!</strong>
                        <div style={{ fontSize: 11, opacity: 0.85 }}>
                          Redirecting to Sign In...
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Target Email Box */}
                  <div className="in-card-otp-email-box">
                    <div className="in-card-otp-email-info">
                      <MailOutlined style={{ fontSize: 18, color: "var(--primary-color)" }} />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--text-secondary)",
                            fontWeight: 600,
                            textTransform: "uppercase",
                            letterSpacing: "0.5px",
                          }}
                        >
                          Reset Code Sent To
                        </div>
                        <div className="email-addr">
                          {resetState.email || "Registered Email"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="in-card-change-email-btn"
                      onClick={() => setMode("forgot-password")}
                    >
                      Change Email
                    </button>
                  </div>

                  <form onSubmit={handleResetPasswordSubmit} className="folder-form-content">
                    {/* 6-Digit Code */}
                    <div className="form-group-custom">
                      <label htmlFor="reset-code-input">
                        6-Digit Password Reset Code (from Email) <span className="req-asterisk">*</span>
                      </label>
                      <div className="input-wrapper-custom">
                        <SafetyCertificateOutlined className="input-icon-custom" style={{ color: "var(--primary-color)" }} />
                        <input
                          id="reset-code-input"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoFocus
                          maxLength={6}
                          disabled={resetState.isSuccess || resetState.isResetting}
                          value={resetState.code}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, "").slice(0, 6);
                            setResetState((prev) => ({ ...prev, code: val, errorMsg: "" }));
                          }}
                          placeholder="••••••"
                          className="in-card-otp-input-field"
                        />
                      </div>
                    </div>

                    {/* New Password */}
                    <div className="form-group-custom">
                      <label htmlFor="reset-new-password">
                        New Strong Password <span className="req-asterisk">*</span>
                      </label>
                      <div className="input-wrapper-custom">
                        <LockOutlined className="input-icon-custom" />
                        <input
                          id="reset-new-password"
                          type={resetState.showNewPassword ? "text" : "password"}
                          required
                          disabled={resetState.isSuccess || resetState.isResetting}
                          value={resetState.newPassword}
                          onChange={(e) =>
                            setResetState((prev) => ({
                              ...prev,
                              newPassword: e.target.value,
                              errorMsg: "",
                            }))
                          }
                          placeholder="Enter new password..."
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          className="pwd-toggle-btn"
                          onClick={() =>
                            setResetState((prev) => ({
                              ...prev,
                              showNewPassword: !prev.showNewPassword,
                            }))
                          }
                          tabIndex="-1"
                        >
                          {resetState.showNewPassword ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                        </button>
                      </div>

                      {/* Password Requirements Checklist */}
                      <div className="password-checklist-grid">
                        <span className={`pwd-check-item ${resetPwdChecks.length ? "valid" : ""}`}>
                          {resetPwdChecks.length ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 8-100 chars
                        </span>
                        <span className={`pwd-check-item ${resetPwdChecks.upper ? "valid" : ""}`}>
                          {resetPwdChecks.upper ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 1 Uppercase (A-Z)
                        </span>
                        <span className={`pwd-check-item ${resetPwdChecks.lower ? "valid" : ""}`}>
                          {resetPwdChecks.lower ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 1 Lowercase (a-z)
                        </span>
                        <span className={`pwd-check-item ${resetPwdChecks.digit ? "valid" : ""}`}>
                          {resetPwdChecks.digit ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 1 Number (0-9)
                        </span>
                        <span className={`pwd-check-item ${resetPwdChecks.special ? "valid" : ""}`}>
                          {resetPwdChecks.special ? <CheckCircleOutlined /> : <CloseCircleOutlined />} 1 Special Char
                        </span>
                      </div>
                    </div>

                    {/* Confirm New Password */}
                    <div className="form-group-custom">
                      <label htmlFor="reset-confirm-password">
                        Confirm New Password <span className="req-asterisk">*</span>
                      </label>
                      <div className="input-wrapper-custom">
                        <LockOutlined className="input-icon-custom" />
                        <input
                          id="reset-confirm-password"
                          type={resetState.showConfirmPassword ? "text" : "password"}
                          required
                          disabled={resetState.isSuccess || resetState.isResetting}
                          value={resetState.confirmPassword}
                          onChange={(e) =>
                            setResetState((prev) => ({
                              ...prev,
                              confirmPassword: e.target.value,
                              errorMsg: "",
                            }))
                          }
                          placeholder="Re-enter new password..."
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          className="pwd-toggle-btn"
                          onClick={() =>
                            setResetState((prev) => ({
                              ...prev,
                              showConfirmPassword: !prev.showConfirmPassword,
                            }))
                          }
                          tabIndex="-1"
                        >
                          {resetState.showConfirmPassword ? <EyeInvisibleOutlined /> : <EyeOutlined />}
                        </button>
                      </div>

                      {resetState.confirmPassword && (
                        <div className={`pwd-match-indicator ${passwordsMatch ? "valid" : "invalid"}`}>
                          {passwordsMatch ? <CheckCircleOutlined /> : <CloseCircleOutlined />}
                          <span>{passwordsMatch ? "Passwords match" : "Passwords do not match"}</span>
                        </div>
                      )}
                    </div>

                    {/* Submit Button */}
                    <button
                      type="submit"
                      disabled={
                        resetState.isResetting ||
                        resetState.isSuccess ||
                        !resetState.code.trim() ||
                        !isResetPwdValid ||
                        !passwordsMatch
                      }
                      className="folder-submit-btn"
                      style={{ background: "var(--primary-color)" }}
                    >
                      {resetState.isResetting ? (
                        <span>Updating Password...</span>
                      ) : resetState.isSuccess ? (
                        <span>Password Updated!</span>
                      ) : (
                        <>
                          <span>Reset Password</span>
                          <ArrowRightOutlined className="btn-arrow" />
                        </>
                      )}
                    </button>
                  </form>

                  <div className="in-card-otp-footer">
                    <div className="in-card-resend-wrap">
                      {resetState.resendCooldown > 0 ? (
                        <span className="resend-countdown-text">
                          Resend code in <strong>{resetState.resendCooldown}s</strong>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="in-card-resend-btn"
                          disabled={resetState.isSendingCode || resetState.isSuccess}
                          onClick={handleResendResetCode}
                        >
                          <ReloadOutlined className={resetState.isSendingCode ? "spin" : ""} />
                          <span>{resetState.isSendingCode ? "Sending..." : "Resend Code"}</span>
                        </button>
                      )}
                    </div>

                    <div className="in-card-otp-nav-links">
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => setMode("forgot-password")}
                      >
                        ← Back to Email Step
                      </button>
                      <span>•</span>
                      <button
                        type="button"
                        className="text-link-btn"
                        onClick={() => handleModeSwitch("login")}
                      >
                        Return to Sign In
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Discrete Footer */}
      <footer className="login-minimal-footer">
        <span>Copyright © 2026 C-DAC Mumbai. All Rights Reserved.</span>
      </footer>
    </div>
  );
};

export default LoginPage;
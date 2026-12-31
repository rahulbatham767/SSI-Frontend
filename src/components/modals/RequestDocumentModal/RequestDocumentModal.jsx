import { useEffect, useState } from "react";
import { Modal, Form, Input, InputNumber, Button, Alert, Spin, Tag, message } from "antd";
import { SendOutlined } from "@ant-design/icons";
import { holderApi } from "../../../services/api";
import { describeApiError } from "../../../utils/apiErrors";

/**
 * A holder asks an issuer for one document type (schema). The backend's intake form lists the
 * fields the holder fills in; values it already knows (profile, earlier documents) come
 * prefilled. Submitting sends POST /holder/schemas/:schemaId/submit-inputs, which also finds or
 * makes the connection to the issuer, so the holder does not have to connect first. The issuer
 * then reviews the request (or, for auto-issue types, the offer arrives right away).
 */
const RequestDocumentModal = ({ open, schema, issuerName, onClose, onSent }) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [intake, setIntake] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [submitError, setSubmitError] = useState(null);

  const schemaId = schema?.schema_id || schema?.schemaId || schema?.id;
  const schemaName = schema?.name || schemaId?.split(":")[2] || "this document";

  useEffect(() => {
    if (!open || !schemaId) return;
    let cancelled = false;
    setLoading(true);
    setIntake(null);
    setLoadError("");
    setSubmitError(null);
    form.resetFields();
    holderApi
      .getSchemaIntakeForm(schemaId)
      .then((res) => {
        if (cancelled) return;
        const data = res?.data || {};
        if (!Array.isArray(data.form_fields) || data.form_fields.some((field) => !field?.name)) {
          throw new Error("Incomplete document requirements");
        }
        setIntake(data);
        const initial = {};
        (data.form_fields || []).forEach((f) => {
          if (f.is_prefilled && f.prefilled_value !== null && f.prefilled_value !== undefined) {
            initial[f.name] = f.prefilled_value;
          }
        });
        form.setFieldsValue(initial);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(describeApiError(err, "The request form could not be loaded"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, schemaId, form]);

  const fields = intake?.form_fields || [];
  const autoIssue = String(intake?.issuance_mode || "").toUpperCase() === "AUTO_ISSUE";

  const handleSubmit = async (values) => {
    setSending(true);
    setSubmitError(null);
    const attributes = Object.fromEntries(
      Object.entries(values).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "").map(([k, v]) => [k, String(v).trim()])
    );
    try {
      const res = await holderApi.submitCredentialInputs(schemaId, {
        attributes,
        ...(intake?.cred_def_id ? { cred_def_id: intake.cred_def_id } : {}),
      });
      const offered = Boolean(res?.data?.exchange);
      message.success(
        offered
          ? `${schemaName} is on its way. Accept it under "Document offers".`
          : `Request sent to ${issuerName || "the organization"}. You will be told when they answer.`
      );
      onSent?.(res?.data);
      onClose?.();
    } catch (err) {
      const data = err?.response?.data || {};
      if (data.code === "CREDENTIAL_REQUEST_ALREADY_ACTIVE") {
        setSubmitError({ type: "info", text: "You already asked for this document. Wait for the organization's answer, or cancel that request under My document requests." });
      } else if (data.code === "HOLDER_NOT_CONNECTED") {
        setSubmitError({ type: "warning", text: "Your phone wallet is not connected to this organization yet. Press Connect in the directory, accept the connection on your phone, then ask again." });
      } else if (Array.isArray(data.errors) && data.errors.length) {
        setSubmitError({ type: "error", text: data.errors.join(" ") });
      } else {
        setSubmitError({ type: "error", text: describeApiError(err, "The request could not be sent") });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      title={`Ask for ${schemaName}`}
      open={open}
      onCancel={onClose}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={onClose}>
          Cancel
        </Button>,
        <Button
          key="send"
          type="primary"
          icon={<SendOutlined />}
          loading={sending}
          disabled={loading || !intake || Boolean(loadError)}
          onClick={() => form.submit()}
        >
          Send request
        </Button>,
      ]}
    >
      {loading ? (
        <div style={{ textAlign: "center", padding: 30 }}>
          <Spin />
        </div>
      ) : loadError ? (
        <Alert type="error" showIcon message={loadError} />
      ) : (
        <>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message={
              autoIssue
                ? `${issuerName || "The organization"} issues this document automatically once every detail is filled in.`
                : `${issuerName || "The organization"} reviews your request before issuing it.`
            }
            description={
              fields.length
                ? "Complete the required fields before sending your request."
                : "No details are needed from you. The organization fills in the document."
            }
          />
          {submitError && (
            <Alert type={submitError.type} showIcon message={submitError.text} style={{ marginBottom: 16 }} />
          )}
          <Form form={form} layout="vertical" onFinish={handleSubmit}>
            {fields.map((f) => (
              <Form.Item
                key={f.name}
                name={f.name}
                rules={f.required === false ? [] : [{
                  validator: (_, value) => String(value ?? "").trim()
                    ? Promise.resolve()
                    : Promise.reject(new Error(`Enter ${f.label || f.name}`)),
                }]}
                label={
                  <span>
                    {f.label || f.name}{" "}
                    {f.is_prefilled && <Tag color="blue" style={{ marginLeft: 4 }}>From your profile</Tag>}
                  </span>
                }
                extra={f.description}
              >
                {f.type === "number" ? (
                  <InputNumber style={{ width: "100%" }} />
                ) : (
                  <Input maxLength={500} />
                )}
              </Form.Item>
            ))}
          </Form>
        </>
      )}
    </Modal>
  );
};

export default RequestDocumentModal;

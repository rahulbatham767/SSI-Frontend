import React, { useEffect, useState } from "react";
import { Modal, Descriptions, Tag, Button, Space, Typography, Table, Switch, Card, Alert } from "antd";
import {
  SafetyCertificateOutlined,
  CopyOutlined,
  CloseCircleOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
} from "@ant-design/icons";

const { Text } = Typography;

export default function CredentialDetailsModal({ open, visible, onClose, credential }) {
  const isControlledOpen = Boolean(open ?? visible);
  const [internalOpen, setInternalOpen] = useState(false);
  const [showJson, setShowJson] = useState(false);

  useEffect(() => {
    setInternalOpen(isControlledOpen);
  }, [isControlledOpen]);

  const handleClose = (e) => {
    if (e) {
      e?.stopPropagation?.();
      e?.preventDefault?.();
    }
    setInternalOpen(false);
    if (typeof onClose === "function") {
      onClose();
    }
  };

  if (!credential) return null;

  const rawJson = JSON.stringify(credential, null, 2);

  const rawState = String(
    credential.lifecycle === "stored"
      ? "stored"
      : credential.state || credential.status || ""
  ).toLowerCase().replace(/_/g, "-");

  const errorMsg = credential.status_reason || credential.error_msg;

  const isRevoked =
    credential.revocation_status === "revoked" ||
    credential.status === "revoked" ||
    rawState === "deleted" ||
    rawState === "revoked";

  const isRejected =
    credential.status === "rejected" ||
    credential.status === "abandoned" ||
    rawState === "abandoned" ||
    rawState === "rejected" ||
    rawState === "declined" ||
    rawState.includes("abandon") ||
    rawState.includes("reject") ||
    Boolean(errorMsg);

  const isAccepted =
    credential.lifecycle === "stored" ||
    credential.status === "accepted" ||
    credential.status === "issued" ||
    credential.status === "active" ||
    [
      "credential-acked",
      "credential-issued",
      "credential-received",
      "done",
      "issued",
      "stored",
      "accepted",
      "active",
    ].includes(rawState);

  const claims = credential.attrs || {};
  let claimsArray = [];
  if (Array.isArray(claims)) {
    claimsArray = claims.map((item, idx) => {
      if (item && typeof item === "object") {
        const key = item.name || item.name_tag || item.key || `attr_${idx}`;
        const val = item.value !== undefined ? String(item.value) : "";
        return { key, attribute: key, value: val };
      }
      return { key: String(idx), attribute: String(idx), value: String(item) };
    });
  } else if (claims && typeof claims === "object") {
    claimsArray = Object.entries(claims).map(([key, value]) => ({
      key,
      attribute: key,
      value: String(value ?? ""),
    }));
  }

  const credDefId = credential.cred_def_id || "N/A";
  const issueDateRaw = credential.issuance_date || credential.created_at;

  const displayDate = issueDateRaw ? new Date(issueDateRaw).toLocaleString() : "N/A";

  const columns = [
    {
      title: "Claim / Attribute",
      dataIndex: "attribute",
      key: "attribute",
      render: (attr) => <Text strong style={{ textTransform: "capitalize" }}>{attr}</Text>,
    },
    {
      title: "Value",
      dataIndex: "value",
      key: "value",
      render: (val) => <Text code style={{ fontSize: 13 }}>{val}</Text>,
    },
  ];

  return (
    <Modal
      title={
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <SafetyCertificateOutlined
            style={{
              color: isRevoked || isRejected ? "var(--danger-color)" : isAccepted ? "var(--success-color)" : "var(--warning-color)",
            }}
          />
          <span>Verifiable Credential Claims & Inspection</span>
        </div>
      }
      open={Boolean(internalOpen && isControlledOpen)}
      onCancel={handleClose}
      onOk={handleClose}
      maskClosable={true}
      keyboard={true}
      width={720}
      footer={[
        <Button key="close" htmlType="button" onClick={handleClose} style={{ borderRadius: 8 }}>
          Close
        </Button>,
      ]}
      destroyOnHidden
    >
      <div style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <Text strong style={{ fontSize: 16, display: "block" }}>
            {credential.cred_def_tag && credential.cred_def_tag !== "default"
              ? `${credential.schema_name || "Verifiable Credential"} (${credential.cred_def_tag})`
              : (credential.schema_name || "Verifiable Credential")}
          </Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Issued by {credential.issuer_alias || credential.issuer_did || "Trusted Authority"}
          </Text>
        </div>
        <Space>
          {isRevoked ? (
            <Tag color="error" icon={<CloseCircleOutlined />}>
              Revoked
            </Tag>
          ) : isRejected ? (
            <Tag color="error" icon={<CloseCircleOutlined />}>
              Rejected by Holder
            </Tag>
          ) : isAccepted ? (
            <Tag color="success" icon={<CheckCircleOutlined />}>
              Accepted by Holder
            </Tag>
          ) : (
            <Tag color="warning" icon={<ClockCircleOutlined />}>
              Pending Acceptance
            </Tag>
          )}
          <Switch
            checkedChildren="JSON"
            unCheckedChildren="Form"
            checked={showJson}
            onChange={setShowJson}
          />
        </Space>
      </div>

      {isRejected && (
        <Alert
          type="error"
          showIcon
          message="Issuance Rejected by Holder"
          description={
            errorMsg
              ? `Reason: ${errorMsg.replace(/^issuance-abandoned:\s*/i, "")}`
              : "The holder declined or abandoned this credential offer."
          }
          style={{ marginBottom: 16, borderRadius: 8 }}
        />
      )}

      {showJson ? (
        <Card
          size="small"
          style={{ background: "var(--surface)", borderRadius: 8, border: "1px solid var(--border-color)" }}
          extra={
            <Button
              size="small"
              type="text"
              icon={<CopyOutlined />}
              onClick={() => navigator.clipboard.writeText(rawJson)}
              style={{ color: "var(--text-muted)" }}
            >
              Copy JSON
            </Button>
          }
        >
          <pre style={{ color: "var(--primary-color)", fontSize: 12, margin: 0, maxHeight: 380, overflow: "auto" }}>
            {rawJson}
          </pre>
        </Card>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Descriptions bordered column={1} size="small" style={{ borderRadius: 8 }}>
            <Descriptions.Item label="Credential ID">
              <Text code copyable style={{ fontSize: 12 }}>
                {credential.id || credential.credential_id || credential.referent || "N/A"}
              </Text>
            </Descriptions.Item>
            <Descriptions.Item label="Credential Definition ID">
              <Text code copyable style={{ fontSize: 12 }}>
                {credDefId}
              </Text>
            </Descriptions.Item>
            <Descriptions.Item label="Issuance Date">
              <Text type="secondary">
                {displayDate}
              </Text>
            </Descriptions.Item>
            {errorMsg && (
              <Descriptions.Item label="Rejection Reason">
                <Text type="danger" style={{ fontWeight: 500 }}>
                  {errorMsg.replace(/^issuance-abandoned:\s*/i, "") || errorMsg}
                </Text>
              </Descriptions.Item>
            )}
            {credential.revocationReason && (
              <Descriptions.Item label="Revocation Reason">
                <Text type="danger">{credential.revocationReason}</Text>
              </Descriptions.Item>
            )}
          </Descriptions>

          <div>
            <Text strong style={{ fontSize: 14, marginBottom: 8, display: "block" }}>
              Revealed Claims:
            </Text>
            <Table
              dataSource={claimsArray}
              columns={columns}
              pagination={false}
              size="small"
              bordered
              style={{ borderRadius: 8, overflow: "hidden" }}
            />
          </div>
        </div>
      )}
    </Modal>
  );
}

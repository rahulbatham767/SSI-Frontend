import { verificationState } from "../../contracts/verifier.js";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  QRCode,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import { CopyOutlined, PlusOutlined, QrcodeOutlined, ReloadOutlined } from "@ant-design/icons";
import DashboardLayout from "../../layouts/DashboardLayout/DashboardLayout";
import { verifierApi } from "../../services/api/index.js";
import { describeApiError } from "../../utils/apiErrors";
import { pageTitle } from "../../copy/terms";

const formatDate = (value) => (value ? new Date(value).toLocaleString() : "—");

/** The API sends snake_case rows; read either spelling into one shape. */
const normaliseCampaign = (c = {}) => {
  const rd = c.requestData || c.request_data || {};
  return {
    inviMsgId: c.inviMsgId ?? c.invi_msg_id,
    title: c.title,
    isActive: c.isActive ?? c.is_active ?? false,
    scanCount: c.scanCount ?? c.scan_count ?? 0,
    createdAt: c.createdAt ?? c.created_at,
    invitationUrl: c.invitationUrl ?? c.invitation_url,
    requestData: {
      templateId: rd.templateId ?? rd.template_id ?? null,
      multiUse: rd.multiUse ?? rd.multi_use ?? false,
      maxUses: rd.maxUses ?? rd.max_uses ?? null,
      expiresAt: rd.expiresAt ?? rd.expires_at ?? null,
    },
  };
};

/** Why a QR code no longer works, or null while it can still be scanned (as the backend decides). */
const unusableReason = (c) => {
  if (!c.isActive) return "Stopped";
  const expiresAt = c.requestData?.expiresAt;
  if (expiresAt && Date.now() >= new Date(expiresAt).getTime()) return "Expired";
  const maxUses = c.requestData?.maxUses;
  if (maxUses && (c.scanCount || 0) >= maxUses) return "Used up";
  return null;
};

const copyText = async (text, what) => {
  try {
    await navigator.clipboard.writeText(text);
    message.success(`${what} copied`);
  } catch {
    message.error("Copying failed. Select the text and copy it yourself.");
  }
};

/**
 * Verification QR codes: printed or shown at a desk, scanned by holders with their wallet. Each
 * scan connects the holder and sends the chosen template's proof request; results come back per
 * QR code. Codes are made from saved request templates only, so every request has restrictions.
 */
const VerifierQrCodes = () => {
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loadError, setLoadError] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);
  const [createForm] = Form.useForm();

  // The QR code shown large (a campaign row, or one just made)
  const [shown, setShown] = useState(null);
  // Results window
  const [resultsFor, setResultsFor] = useState(null);
  const [results, setResults] = useState(null);
  const [resultsError, setResultsError] = useState(null);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [qrRes, templateRes] = await Promise.all([verifierApi.getQrRecords(), verifierApi.getProofTemplates()]);
      setCampaigns(Array.isArray(qrRes?.data) ? qrRes.data.map(normaliseCampaign) : []);
      setTemplates(Array.isArray(templateRes?.data) ? templateRes.data : []);
    } catch (err) {
      setLoadError(describeApiError(err, "Your QR codes could not be loaded."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const templateNames = useMemo(() => new Map(templates.map((t) => [t.id, t.name || t.id])), [templates]);

  const handleCreate = async (values) => {
    setCreating(true);
    setCreateError(null);
    try {
      const res = await verifierApi.createVerificationQr({
        template_id: values.template_id,
        title: values.title?.trim() || undefined,
        multi_use: values.use === "many",
        ...(values.expires_in_minutes ? { expires_in_minutes: values.expires_in_minutes } : {}),
        ...(values.use === "many" && values.max_uses ? { max_uses: values.max_uses } : {}),
      });
      const d = res?.data || {};
      setCreateOpen(false);
      createForm.resetFields();
      setShown({ title: d.title, invitationUrl: d.invitation_url, expiresAt: d.expires_at });
      load();
    } catch (err) {
      setCreateError(describeApiError(err, "The QR code could not be made."));
    } finally {
      setCreating(false);
    }
  };

  const handleStop = async (c) => {
    try {
      await verifierApi.deactivateQr(c.inviMsgId);
      message.success("QR code stopped. New scans will not work.");
      load();
    } catch (err) {
      message.error(describeApiError(err, "The QR code could not be stopped."));
    }
  };

  const openResults = async (c) => {
    setResultsFor(c);
    setResults(null);
    setResultsError(null);
    try {
      const res = await verifierApi.getQrResults(c.inviMsgId);
      setResults(res?.data || {});
    } catch (err) {
      setResultsError(describeApiError(err, "The results could not be loaded."));
    }
  };

  const columns = [
    {
      title: "QR code",
      key: "title",
      render: (_, c) => (
        <div>
          <strong>{c.title || "Verification QR"}</strong>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {templateNames.get(c.requestData?.templateId) || (c.requestData?.templateId ? "Deleted template" : "Custom request")}
          </div>
        </div>
      ),
    },
    {
      title: "Use",
      key: "use",
      width: 150,
      render: (_, c) =>
        c.requestData?.multiUse ? `Many people${c.requestData?.maxUses ? ` (up to ${c.requestData.maxUses})` : ""}` : "One person",
    },
    { title: "Scans", dataIndex: "scanCount", key: "scans", width: 80, render: (v) => v || 0 },
    { title: "Made", dataIndex: "createdAt", key: "created", width: 180, render: formatDate },
    {
      title: "Status",
      key: "status",
      width: 200,
      render: (_, c) => {
        const reason = unusableReason(c);
        if (reason) return <Tag>{reason}</Tag>;
        return (
          <span>
            <Tag color="green">Active</Tag>
            {c.requestData?.expiresAt && (
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>until {formatDate(c.requestData.expiresAt)}</span>
            )}
          </span>
        );
      },
    },
    {
      title: "",
      key: "actions",
      width: 260,
      align: "right",
      render: (_, c) => (
        <Space>
          {!unusableReason(c) && c.invitationUrl && (
            <Button
              size="small"
              icon={<QrcodeOutlined />}
              onClick={() => setShown({ title: c.title, invitationUrl: c.invitationUrl, expiresAt: c.requestData?.expiresAt })}
            >
              Show
            </Button>
          )}
          <Button size="small" onClick={() => openResults(c)}>
            Results
          </Button>
          {c.isActive && (
            <Popconfirm
              title="Stop this QR code?"
              description="Nobody can use it after this. People who already shared keep their results."
              okText="Stop it"
              cancelText="Keep it"
              onConfirm={() => handleStop(c)}
            >
              <Button size="small" danger>
                Stop
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const verifications = Array.isArray(results?.verifications) ? results.verifications : [];

  return (
    <DashboardLayout title={pageTitle("verifier", "QR codes")} role="verifier">
      <Card
        title="Verification QR codes"
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
              Refresh
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              disabled={!templates.length}
              onClick={() => {
                setCreateError(null);
                createForm.setFieldsValue({ use: "many" });
                setCreateOpen(true);
              }}
            >
              New QR code
            </Button>
          </Space>
        }
      >
        <Typography.Paragraph type="secondary">
          Print a QR code or show it on a screen. People scan it with their wallet app and are asked to share what the
          chosen request template asks for. Their answers appear under Results.
        </Typography.Paragraph>
        {loadError && <Alert type="error" showIcon title={loadError} style={{ marginBottom: 12 }} />}
        {!loading && !loadError && !templates.length && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            title="Save a request template first"
            description="A QR code asks for what one of your request templates asks for. Make a template under Verification requests."
          />
        )}
        <Table
          rowKey="inviMsgId"
          columns={columns}
          dataSource={campaigns}
          loading={loading}
          pagination={{ pageSize: 10, hideOnSinglePage: true }}
          locale={{ emptyText: <Empty description="No QR codes yet" /> }}
          scroll={{ x: 1000 }}
        />
      </Card>

      <Modal
        title="New QR code"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => createForm.submit()}
        okText="Make QR code"
        confirmLoading={creating}
        destroyOnHidden
      >
        {createError && <Alert type="error" showIcon title={createError} style={{ marginBottom: 12 }} />}
        <Form form={createForm} layout="vertical" onFinish={handleCreate} requiredMark={false}>
          <Form.Item
            name="template_id"
            label="Request template"
            rules={[{ required: true, message: "Choose what people are asked to share" }]}
          >
            <Select
              placeholder="Choose a template"
              options={templates.map((t) => ({ value: t.id, label: t.name || t.id }))}
              showSearch
              optionFilterProp="label"
            />
          </Form.Item>
          <Form.Item name="title" label="Name" extra="Shown in this list. Leave empty to use the template's name.">
            <Input maxLength={120} placeholder="e.g. Library entrance" />
          </Form.Item>
          <Form.Item name="use" label="Who can scan it">
            <Radio.Group>
              <Radio value="many">Many people</Radio>
              <Radio value="one">One person</Radio>
            </Radio.Group>
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(a, b) => a.use !== b.use}>
            {({ getFieldValue }) =>
              getFieldValue("use") === "many" && (
                <Form.Item name="max_uses" label="Most scans (optional)">
                  <InputNumber min={1} max={100000} style={{ width: "100%" }} placeholder="No limit" />
                </Form.Item>
              )
            }
          </Form.Item>
          <Form.Item name="expires_in_minutes" label="Works for (minutes, optional)">
            <InputNumber min={1} max={525600} style={{ width: "100%" }} placeholder="Until you stop it" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={shown?.title || "QR code"}
        open={Boolean(shown)}
        onCancel={() => setShown(null)}
        footer={[
          <Button key="copy" icon={<CopyOutlined />} onClick={() => copyText(shown.invitationUrl, "Link")}>
            Copy link
          </Button>,
          <Button key="close" type="primary" onClick={() => setShown(null)}>
            Done
          </Button>,
        ]}
      >
        {shown && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
            <QRCode value={shown.invitationUrl} size={280} errorLevel="M" bordered={false} />
            <Typography.Text type="secondary">
              Scan with the wallet app.{shown.expiresAt ? ` Works until ${formatDate(shown.expiresAt)}.` : ""}
            </Typography.Text>
          </div>
        )}
      </Modal>

      <Modal
        title={`Results: ${resultsFor?.title || "QR code"}`}
        open={Boolean(resultsFor)}
        onCancel={() => setResultsFor(null)}
        footer={null}
        width={760}
      >
        {resultsError ? (
          <Alert type="error" showIcon title={resultsError} />
        ) : (
          <Table
            rowKey={(v) => v.id || v.pres_ex_id || v.presExId}
            loading={results === null}
            dataSource={verifications}
            pagination={{ pageSize: 8, hideOnSinglePage: true }}
            locale={{ emptyText: <Empty description="Nobody has shared through this QR code yet" /> }}
            columns={[
              { title: "When", key: "when", width: 170, render: (_, v) => formatDate(v.verified_at || v.verifiedAt || v.created_at || v.createdAt) },
              {
                title: "Result",
                key: "result",
                width: 130,
                render: (_, v) => {
                  const state = String(v.state || "").toLowerCase().replace(/_/g, "-");
                  // The holder declined, or their wallet could not answer: nothing was checked
                  if (["abandoned", "declined", "rejected", "deleted"].includes(state)) return <Tag color="orange">Not shared</Tag>;
                  if (["cancelled", "expired"].includes(state)) return <Tag>Closed unanswered</Tag>;
                  const verdict = verificationState(v);
                  if (verdict === "verified") return <Tag color="green">Verified</Tag>;
                  if (verdict === "not_verified") return <Tag color="red">Not verified</Tag>;
                  if (verdict === "presentation_received") return <Tag>Awaiting verification</Tag>;
                  return <Tag>Waiting for the person</Tag>;
                },
              },
              {
                title: "Shared",
                key: "claims",
                render: (_, v) => {
                  const claims = Object.entries(v.revealed_claims || {});
                  // satisfied_predicates maps each condition to true or false; count only those met
                  const preds = Array.isArray(v.satisfied_predicates)
                    ? v.satisfied_predicates.length
                    : Object.values(v.satisfied_predicates || {}).filter((met) => met === true).length;
                  if (!claims.length && !preds) {
                    return <span style={{ color: "var(--text-muted)" }}>{v.values_removed_at || v.valuesRemovedAt ? "Values removed" : "—"}</span>;
                  }
                  return (
                    <span style={{ fontSize: 13 }}>
                      {/* Values are not kept when the proof is minimised: then only the names are known */}
                      {claims.map(([k, val]) => (val === null || val === undefined ? k : `${k}: ${val}`)).join(", ")}
                      {claims.length > 0 && claims.every(([, val]) => val === null || val === undefined) && (
                        <span style={{ color: "var(--text-muted)" }}> (values not stored)</span>
                      )}
                      {preds ? `${claims.length ? "; " : ""}${preds} condition${preds > 1 ? "s" : ""} met` : ""}
                    </span>
                  );
                },
              },
            ]}
          />
        )}
      </Modal>
    </DashboardLayout>
  );
};

export default VerifierQrCodes;

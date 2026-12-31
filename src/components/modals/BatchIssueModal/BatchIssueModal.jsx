import { useRef, useState } from "react";
import { Modal, Form, Select, Button, Input, Space, message, Alert } from "antd";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { issuerApi } from "../../../services/api/index.js";
import "./BatchIssueModal.css";

export const BatchIssueModal = ({ open, onClose, credDefs = [], connections = [], onSuccess }) => {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const sending = useRef(false);
  const selectedId = Form.useWatch("credDefId", form);
  const definition = credDefs.find((d) => d.id === selectedId);
  const options = connections
    .filter((c) => [c.state, c.rfc23_state].some((state) => ["active", "completed"].includes(state?.toLowerCase())))
    .map((c) => ({
      value: c.connection_id || c.id,
      label: `${c.their_label || c.alias || "Connection"} (${c.connection_id || c.id})`,
    }))
    .filter((c) => c.value);

  const handleFinish = async ({ credDefId, recipients }) => {
    if (sending.current || outcome) return;
    if (!definition?.attributes?.length || definition.id !== credDefId || !recipients?.length || recipients.length > 100) {
      message.error("Choose a template with fields and between 1 and 100 recipients.");
      return;
    }
    const ids = recipients.map((item) => item.connection_id);
    if (new Set(ids).size !== ids.length || ids.some((id) => !options.some((option) => option.value === id))) {
      message.error("Choose a different active connection for each recipient.");
      return;
    }

    const payload = {
      credDefId,
      recipients: recipients.map(({ connection_id, attributes }) => ({
        connection_id,
        attributes: Object.fromEntries(definition.attributes.map((name) => [name, attributes[name].trim()])),
      })),
    };
    sending.current = true;
    setSubmitting(true);
    try {
      // Partial success returns 207. When every row fails, the same result list arrives in a 500.
      const result = await issuerApi.issueCredentialBatch(payload).catch((error) => error);
      const rows = result?.data?.results;
      const known = Array.isArray(rows) && rows.length === ids.length &&
        rows.every((row, i) => row.connection_id === ids[i] && ["success", "failed"].includes(row.status));
      setOutcome(known ? rows.map((row) => ({
        ...row,
        label: options.find((option) => option.value === row.connection_id).label,
      })) : []);
      onSuccess?.();
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      className="batch-issue-modal"
      title="Issue to many"
      open={open}
      onCancel={() => { if (!sending.current) onClose(); }}
      afterClose={() => setOutcome(null)}
      maskClosable={false}
      closable={!submitting}
      destroyOnHidden
      footer={null}
    >
      {outcome ? (
        <>
          {outcome.length === 0 ? (
            <Alert type="warning" message="Batch outcome unconfirmed. Check issued documents before sending again." />
          ) : outcome.map((row) => (
            <Alert key={row.connection_id} type={row.status === "success" ? "success" : "error"}
              message={row.label}
              description={row.status === "success" ? "Document offered" : row.error || "Offer failed"} />
          ))}
          <Button onClick={onClose}>Done</Button>
        </>
      ) : (
        <Form form={form} layout="vertical" onFinish={handleFinish} disabled={submitting}
          initialValues={{ recipients: [{}] }} clearOnDestroy>
          <Form.Item name="credDefId" label="Document template" rules={[{ required: true }]}>
            <Select placeholder="Choose a template" onChange={() => form.setFieldValue("recipients", [{}])}
              options={credDefs.map((d) => ({
                value: d.id, label: `${d.schemaName} (${d.tag || "default"})`, disabled: !d.attributes?.length,
              }))} />
          </Form.Item>
          {!options.length && <Alert type="warning" message="Connect with a person before issuing." />}
          <Form.List name="recipients">
            {(fields, { add, remove }) => (
              <>
                {fields.map(({ key, name }) => (
                  <div key={key} className="batch-row">
                    <Form.Item label={`Recipient ${name + 1}`} name={[name, "connection_id"]}
                      rules={[{ required: true, message: "Choose a recipient" }]} style={{ flex: "1 1 80%" }}>
                      <Select placeholder="Choose a recipient" options={options} />
                    </Form.Item>
                    {fields.length > 1 && (
                      <Button aria-label={`Remove recipient ${name + 1}`} icon={<DeleteOutlined />} onClick={() => remove(name)} />
                    )}
                    {definition?.attributes?.map((attr) => (
                      <Form.Item key={attr} label={attr} name={[name, "attributes", attr]}
                        rules={[{ required: true, whitespace: true, message: `Enter ${attr}` }]} style={{ flex: "1 1 45%" }}>
                        <Input />
                      </Form.Item>
                    ))}
                  </div>
                ))}
                <Button type="dashed" onClick={() => add({})} icon={<PlusOutlined />}
                  disabled={submitting || fields.length >= Math.min(options.length, 100)}>
                  Add recipient
                </Button>
              </>
            )}
          </Form.List>
          <Space style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button onClick={onClose}>Close</Button>
            <Button type="primary" htmlType="submit" loading={submitting}
              disabled={!options.length || !definition?.attributes?.length || submitting}>
              Send offers
            </Button>
          </Space>
        </Form>
      )}
    </Modal>
  );
};

export default BatchIssueModal;

import { useEffect, useState } from "react";
import {
  Modal,
  Button,
  Form,
  Input,
  Select,
  Tag,
  Space,
  Popconfirm,
  message,
  Tabs,
  Empty,
  Spin,
  Alert,
  Switch,
} from "antd";
import {
  FileProtectOutlined,
  PlusOutlined,
  DeleteOutlined,
  SendOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import { verifierApi } from "../../../services/api/index.js";
import "./ProofTemplatesModal.css";

const { Option } = Select;

export const ProofTemplatesModal = ({ open, visible, onClose, connections = [], onRequestSent }) => {
  const isControlledOpen = Boolean(open ?? visible);
  const [internalOpen, setInternalOpen] = useState(false);
  const [form] = Form.useForm();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [activeTab, setActiveTab] = useState("list");

  // Dispatch modal
  const [dispatchModalVisible, setDispatchModalVisible] = useState(false);
  const [selectedTemplateForDispatch, setSelectedTemplateForDispatch] = useState(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState("");
  const [dispatching, setDispatching] = useState(false);
  const [forceOverride, setForceOverride] = useState(false);
  const [inFlightConflict, setInFlightConflict] = useState(null);

  useEffect(() => {
    setInternalOpen(isControlledOpen);
    if (!isControlledOpen) {
      setDispatchModalVisible(false);
      setInFlightConflict(null);
    }
  }, [isControlledOpen]);

  const handleClose = (e) => {
    if (e) {
      e?.stopPropagation?.();
      e?.preventDefault?.();
    }
    setDispatchModalVisible(false);
    setInFlightConflict(null);
    setInternalOpen(false);
    if (typeof onClose === "function") {
      onClose();
    }
  };

  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const res = await verifierApi.getProofTemplates();
      const list = res?.data?.results || res?.data?.templates || res?.data || [];
      setTemplates(Array.isArray(list) ? list : []);
    } catch (err) {
      console.warn("Could not fetch proof templates:", err);
      // Fallback default templates
      setTemplates([
        {
          id: "tpl-age-verification",
          name: "Adult Age Verification (>18)",
          description: "Zero-knowledge proof verifying holder is over 18 without revealing exact DOB.",
          attributes: ["fullName", "nationality"],
          predicates: [{ name: "age", p_type: ">=", p_value: 18 }],
        },
        {
          id: "tpl-employment",
          name: "Employment Credential Verification",
          description: "Verifies active employment, department, and employee designation.",
          attributes: ["employeeId", "organization", "department", "designation"],
        },
        {
          id: "tpl-education",
          name: "Academic Degree Verification",
          description: "Verifies university degree qualification, graduation year, and GPA.",
          attributes: ["studentName", "degree", "university", "graduationYear"],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isControlledOpen) {
      fetchTemplates();
    }
  }, [isControlledOpen]);

  const handleCreate = async (values) => {
    setCreating(true);
    try {
      const attrs = values.attributes
        ? values.attributes.split(",").map((a) => a.trim()).filter(Boolean)
        : [];

      const payload = {
        name: values.name,
        description: values.description || "",
        attributes: attrs,
      };

      await verifierApi.createProofTemplate(payload);
      message.success("Proof template created successfully!");
      form.resetFields();
      setActiveTab("list");
      fetchTemplates();
    } catch (err) {
      message.error(err?.message || "Failed to create proof template");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await verifierApi.deleteProofTemplate(id);
      message.success("Proof template deleted");
      fetchTemplates();
    } catch (err) {
      message.error(err?.message || "Failed to delete proof template");
    }
  };

  const openDispatch = (template) => {
    setSelectedTemplateForDispatch(template);
    setSelectedConnectionId(connections[0]?.connection_id || connections[0]?.id || "");
    setForceOverride(false);
    setInFlightConflict(null);
    setDispatchModalVisible(true);
  };

  const isInFlightConflict = (errOrRes) => {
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

  const handleDispatch = async (overrideForce = forceOverride) => {
    if (!selectedConnectionId) {
      message.warning("Please select a holder connection");
      return;
    }

    const useForce = Boolean(overrideForce === true);
    setDispatching(true);
    setInFlightConflict(null);
    try {
      const res = await verifierApi.requestProofFromTemplate(
        selectedTemplateForDispatch.id,
        { connection_id: selectedConnectionId },
        useForce ? { force: true } : {}
      );
      if (res?.success === false && isInFlightConflict(res) && !useForce) {
        setInFlightConflict({ message: res?.message, data: res?.data, note: res?.note });
        message.warning("A proof request is already pending on this connection.");
        return;
      }
      message.success(
        useForce
          ? "Proof request force-dispatched to holder successfully!"
          : "Proof request dispatched to holder successfully!"
      );
      setDispatchModalVisible(false);
      setForceOverride(false);
      setInFlightConflict(null);
      if (onRequestSent) onRequestSent();
      if (onClose) onClose();
    } catch (err) {
      const errData = err?.response?.data || err;
      if (isInFlightConflict(err) && !useForce) {
        setInFlightConflict({
          message: errData?.message || err?.message,
          data: errData?.data || err?.data,
          note: errData?.note || err?.note,
        });
        message.warning("A proof request is already pending on this connection.");
      } else {
        message.error(errData?.message || err?.message || "Failed to dispatch proof request from template");
      }
    } finally {
      setDispatching(false);
    }
  };

  const modalOpen = Boolean(internalOpen && isControlledOpen);

  return (
    <>
      <Modal
        className="proof-templates-modal"
        title={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FileProtectOutlined style={{ color: "#2563eb" }} />
            <span>Proof Verification Templates (Reusable Blueprint Catalog)</span>
          </div>
        }
        open={modalOpen}
        onCancel={handleClose}
        onOk={handleClose}
        maskClosable={true}
        keyboard={true}
        destroyOnHidden={true}
        destroyOnClose={true}
        footer={[
          <Button
            key="close"
            type="default"
            htmlType="button"
            onClick={handleClose}
            style={{ minWidth: 80, cursor: "pointer" }}
          >
            Close
          </Button>,
        ]}
      >
        <Alert
          message="AnonCreds Present-Proof 2.0 Templates"
          description="Create and reuse standard proof requests across multiple holders. Disclosing only required claims and zero-knowledge predicates."
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
        />

        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: "list",
              label: `Saved Templates (${templates.length})`,
              children: (
                <div>
                  <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                    <Button icon={<SyncOutlined />} size="small" onClick={fetchTemplates}>
                      Refresh
                    </Button>
                  </div>

                  {loading ? (
                    <div style={{ textAlign: "center", padding: 30 }}>
                      <Spin />
                    </div>
                  ) : templates.length === 0 ? (
                    <Empty description="No proof templates saved yet. Create your first blueprint!" />
                  ) : (
                    templates.map((tpl) => (
                      <div key={tpl.id} className="template-card-item">
                        <div className="template-card-header">
                          <div className="template-card-title">{tpl.name}</div>
                          <Space>
                            <Button
                              type="primary"
                              size="small"
                              icon={<SendOutlined />}
                              onClick={() => openDispatch(tpl)}
                            >
                              Request Proof
                            </Button>
                            <Popconfirm
                              title="Delete this template?"
                              onConfirm={() => handleDelete(tpl.id)}
                              okText="Yes"
                              cancelText="No"
                            >
                              <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                            </Popconfirm>
                          </Space>
                        </div>

                        <div className="template-card-desc">{tpl.description}</div>

                        <div className="template-attributes-list">
                          {(tpl.attributes || []).map((attr, idx) => (
                            <Tag key={idx} color="blue">
                              {attr}
                            </Tag>
                          ))}
                          {(tpl.predicates || []).map((pred, idx) => (
                            <Tag key={`pred-${idx}`} color="purple">
                              ZK: {pred.name} {pred.p_type} {pred.p_value}
                            </Tag>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ),
            },
            {
              key: "create",
              label: "Create New Template",
              children: (
                <Form form={form} layout="vertical" onFinish={handleCreate} style={{ marginTop: 12 }}>
                  <Form.Item
                    name="name"
                    label="Template Name"
                    rules={[{ required: true, message: "Template name required" }]}
                  >
                    <Input placeholder="e.g. Identity & Citizenship Verification" />
                  </Form.Item>

                  <Form.Item name="description" label="Description">
                    <Input.TextArea rows={2} placeholder="Explain verification requirements..." />
                  </Form.Item>

                  <Form.Item
                    name="attributes"
                    label="Requested Attributes (comma-separated)"
                    rules={[{ required: true, message: "At least one attribute is required" }]}
                    extra="Enter attribute keys to reveal from holder credential, e.g. fullName, age, nationality"
                  >
                    <Input placeholder="fullName, email, employeeId" />
                  </Form.Item>

                  <Button type="primary" htmlType="submit" icon={<PlusOutlined />} loading={creating}>
                    Save Proof Template
                  </Button>
                </Form>
              ),
            },
          ]}
        />
      </Modal>

      {/* 1-Click Dispatch Modal */}
      <Modal
        title={`Request Proof: ${selectedTemplateForDispatch?.name || "Template"}`}
        open={dispatchModalVisible}
        onCancel={(e) => {
          e?.stopPropagation?.();
          e?.preventDefault?.();
          setDispatchModalVisible(false);
          setInFlightConflict(null);
        }}
        maskClosable={true}
        keyboard={true}
        destroyOnHidden={true}
        footer={[
          <Button
            key="cancel"
            type="default"
            htmlType="button"
            onClick={(e) => {
              e?.stopPropagation?.();
              e?.preventDefault?.();
              setDispatchModalVisible(false);
              setInFlightConflict(null);
            }}
            style={{ minWidth: 80, cursor: "pointer" }}
          >
            Close
          </Button>,
          <Button
            key="send"
            type="primary"
            htmlType="button"
            icon={<SendOutlined />}
            loading={dispatching}
            onClick={() => handleDispatch(forceOverride)}
          >
            Send Request to Holder
          </Button>,
        ]}
      >
        <p style={{ color: "#64748b" }}>
          Select the active holder connection to receive this Aries RFC 0454 proof request:
        </p>
        <Select
          style={{ width: "100%", marginTop: 8 }}
          value={selectedConnectionId}
          onChange={(val) => {
            setSelectedConnectionId(val);
            setInFlightConflict(null);
          }}
          placeholder="Select holder connection..."
        >
          {connections.map((c) => (
            <Option key={c.connection_id || c.id} value={c.connection_id || c.id}>
              {c.their_label || c.alias || `Conn ${String(c.connection_id || c.id).slice(0, 8)}`} (
              {c.state || "active"})
            </Option>
          ))}
        </Select>

        <div
          style={{
            marginTop: 14,
            padding: "10px 12px",
            borderRadius: 8,
            border: forceOverride ? "1px solid #FDE68A" : "1px solid #E2E8F0",
            background: forceOverride ? "#FFFBEB" : "#F8FAFC",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: 13 }}>Override Pending In-Flight Request</div>
            <div style={{ fontSize: 11.5, color: "#64748b" }}>
              Pass <code>?force=true</code> if a previous request is still pending on this connection.
            </div>
          </div>
          <Switch
            checked={forceOverride}
            onChange={(checked) => {
              setForceOverride(checked);
              if (checked) setInFlightConflict(null);
            }}
          />
        </div>

        {inFlightConflict && (
          <Alert
            type="warning"
            showIcon
            style={{ marginTop: 14 }}
            message="Proof Request Already In-Flight"
            description={
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span>{inFlightConflict.message}</span>
                {inFlightConflict.data?.pres_ex_id && (
                  <span style={{ fontSize: 11, fontFamily: "monospace", color: "#64748b" }}>
                    Exchange ID: {inFlightConflict.data.pres_ex_id} ({inFlightConflict.data.state})
                  </span>
                )}
                <div>
                  <Button
                    type="primary"
                    size="small"
                    loading={dispatching}
                    onClick={() => handleDispatch(true)}
                    style={{ background: "#D97706", borderColor: "#D97706", marginTop: 4 }}
                  >
                    Override &amp; Send Anyway (?force=true)
                  </Button>
                </div>
              </div>
            }
          />
        )}
      </Modal>
    </>
  );
};

export default ProofTemplatesModal;

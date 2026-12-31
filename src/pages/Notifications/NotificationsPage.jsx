import { useEffect, useMemo, useState } from "react";
import { Table, Button, Space, Tag, Popconfirm, Card, Empty, Segmented, message } from "antd";
import { CheckOutlined, DeleteOutlined, ClearOutlined, SyncOutlined } from "@ant-design/icons";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { selectUser } from "../../store/slices/authSlice";
import { notificationTarget } from "../../utils/notificationTarget";
import DashboardLayout from "../../layouts/DashboardLayout/DashboardLayout";
import {
  selectNotifications,
  selectNotificationsLoading,
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  clearAllNotifications,
} from "../../store/slices/notificationsSlice";
import "./NotificationsPage.css";
import { stripLeadingEmoji } from "../../utils/helpers";

export const NotificationsPage = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const role = useSelector(selectUser)?.role;
  const notifications = useSelector(selectNotifications);
  const loading = useSelector(selectNotificationsLoading);
  const [filter, setFilter] = useState("all");

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const visibleNotifications = useMemo(
    () => (filter === "unread" ? notifications.filter((n) => !n.isRead) : notifications),
    [filter, notifications]
  );

  useEffect(() => {
    dispatch(fetchNotifications());
  }, [dispatch]);

  // A row opens what the notification is about.
  const openNotification = (record) => {
    if (!record.isRead) dispatch(markNotificationRead(record.id));
    navigate(notificationTarget(role, record));
  };

  const handleRefresh = () => {
    dispatch(fetchNotifications());
  };

  const handleMarkRead = (id) => {
    dispatch(markNotificationRead(id));
    message.success("Marked as read");
  };

  const handleMarkAllRead = () => {
    dispatch(markAllNotificationsRead());
    message.success("All notifications marked as read");
  };

  const handleDelete = (id) => {
    dispatch(deleteNotification(id));
    message.success("Notification deleted");
  };

  const handleClearAll = () => {
    dispatch(clearAllNotifications());
    message.success("All notifications cleared");
  };

  const columns = [
    {
      title: "Status",
      dataIndex: "isRead",
      key: "isRead",
      width: 100,
      render: (isRead) =>
        isRead ? (
          <Tag color="default">Read</Tag>
        ) : (
          <Tag color="processing">Unread</Tag>
        ),
    },
    {
      title: "Title",
      dataIndex: "title",
      key: "title",
      width: 220,
      render: (text, record) => (
        <span style={{ fontWeight: record.isRead ? 400 : 600 }}>{stripLeadingEmoji(text) || "Notification"}</span>
      ),
    },
    {
      title: "Message",
      dataIndex: "message",
      key: "message",
      render: (msg) => <span style={{ color: "var(--text-secondary)" }}>{msg}</span>,
    },
    {
      title: "Time",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 180,
      render: (time) =>
        time ? new Date(time).toLocaleString() : "Recently",
    },
    {
      title: "Actions",
      key: "actions",
      width: 140,
      render: (_, record) => (
        <Space size="small" onClick={(e) => e.stopPropagation()}>
          {!record.isRead && (
            <Button
              type="text"
              icon={<CheckOutlined />}
              title="Mark as read"
              aria-label="Mark notification as read"
              onClick={() => handleMarkRead(record.id)}
            />
          )}
          <Popconfirm
            title="Delete this notification?"
            onConfirm={() => handleDelete(record.id)}
            okText="Delete"
            cancelText="No"
          >
            <Button type="text" danger icon={<DeleteOutlined />} title="Delete" aria-label="Delete notification" />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <DashboardLayout title="Notifications">
      <div className="notifications-page-container">
        <div className="notifications-page-header">
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { label: `All (${notifications.length})`, value: "all" },
              { label: `Unread (${unreadCount})`, value: "unread" },
            ]}
          />
          <Space wrap>
            <Button icon={<SyncOutlined />} onClick={handleRefresh} loading={loading}>
              Refresh
            </Button>
            <Button icon={<CheckOutlined />} onClick={handleMarkAllRead} disabled={unreadCount === 0}>
              Mark all read
            </Button>
            <Popconfirm
              title="Clear all notifications?"
              onConfirm={handleClearAll}
              okText="Clear all"
              cancelText="No"
              disabled={notifications.length === 0}
            >
              <Button danger icon={<ClearOutlined />} disabled={notifications.length === 0}>
                Clear all
              </Button>
            </Popconfirm>
          </Space>
        </div>

        <Card className="notifications-table-card">
          <Table
            columns={columns}
            dataSource={visibleNotifications}
            rowKey={(item, idx) => item.id || `notif-${idx}`}
            loading={loading}
            pagination={{ pageSize: 10 }}
            scroll={{ x: 720 }}
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={filter === "unread" ? "No unread notifications" : "You're all caught up"}
                />
              ),
            }}
            onRow={(record) => ({ onClick: () => openNotification(record), style: { cursor: "pointer" } })}
          />
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default NotificationsPage;

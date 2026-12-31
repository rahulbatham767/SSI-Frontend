import { useEffect, useState } from "react";
import { Badge, Popover, Button, Empty, Tooltip } from "antd";
import { BellOutlined, CheckOutlined } from "@ant-design/icons";
import { useSelector, useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  selectNotifications,
  selectUnreadNotificationsCount,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../../store/slices/notificationsSlice";
import "./NotificationBell.css";
import { stripLeadingEmoji } from "../../utils/helpers";
import { selectUser } from "../../store/slices/authSlice";
import { notificationTarget } from "../../utils/notificationTarget";

export const NotificationBell = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const notifications = useSelector(selectNotifications);
  const unreadCount = useSelector(selectUnreadNotificationsCount);
  const [open, setOpen] = useState(false);
  const role = useSelector(selectUser)?.role;

  useEffect(() => {
    dispatch(fetchNotifications());
  }, [dispatch]);

  const handleMarkAllRead = () => {
    dispatch(markAllNotificationsRead());
  };

  // Open what the notification is about, not just mark it read.
  const handleItemClick = (item) => {
    if (!item.isRead) dispatch(markNotificationRead(item.id));
    setOpen(false);
    navigate(notificationTarget(role, item));
  };

  const popoverContent = (
    <div className="notification-popover-content">
      <div className="notification-popover-header">
        <span style={{ fontWeight: 600 }}>Notifications</span>
        {unreadCount > 0 && (
          <Button
            type="link"
            size="small"
            icon={<CheckOutlined />}
            onClick={handleMarkAllRead}
            style={{ padding: 0 }}
          >
            Mark all read
          </Button>
        )}
      </div>

      <div className="notification-popover-list">
        {notifications.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No notifications" />
        ) : (
          notifications.slice(0, 5).map((item) => (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              className={`notification-item ${!item.isRead ? "unread" : ""}`}
              onClick={() => handleItemClick(item)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleItemClick(item);
                }
              }}
            >
              <div className="notification-item-title">
                {!item.isRead && <span className="notification-unread-dot" aria-hidden="true" />}
                <span>{stripLeadingEmoji(item.title) || "Notification"}</span>
              </div>
              <div className="notification-item-desc">{item.message}</div>
              <div className="notification-item-time">
                {item.createdAt
                  ? new Date(item.createdAt).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "Just now"}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="notification-popover-footer">
        <Button
          type="link"
          size="small"
          onClick={() => {
            setOpen(false);
            navigate("/notifications");
          }}
        >
          View all notifications
        </Button>
      </div>
    </div>
  );

  return (
    <Popover
      content={popoverContent}
      trigger="click"
      open={open}
      onOpenChange={setOpen}
      placement="bottomRight"
    >
      <div className="notification-bell-container">
        <Tooltip title="Notifications">
          <Badge count={unreadCount} overflowCount={99} size="small">
            <BellOutlined className="notification-bell-icon" />
          </Badge>
        </Tooltip>
      </div>
    </Popover>
  );
};

export default NotificationBell;

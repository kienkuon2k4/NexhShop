/** Thông báo trong ứng dụng (service notification). */
export type NotificationDto = {
  /** Tăng dần theo thời gian (dùng làm id sự kiện SSE). */
  id: string;
  kind: string;
  title: string;
  body: string;
  /** Đường dẫn trong web (vd. /tai-khoan?tab=orders). */
  link: string | null;
  read: boolean;
  createdAt: string;
};

export type NotificationListDto = { notifications: NotificationDto[]; unread: number };

// Thông báo nhỏ và hộp thoại của giao diện (thay cho alert/confirm/prompt của trình duyệt vốn chặn cả trang).
// Kho dùng chung ngoài React nên gọi được từ mọi nơi; <NotificationHost/> (root layout) hiển thị.

export type NoticeTone = 'success' | 'error' | 'info';

export type Notice = {
  id: number;
  tone: NoticeTone;
  message: string;
  /** Các lần báo liên tiếp cùng key gộp vào một thông báo; `count` là số lần đã gộp. */
  key?: string;
  count: number;
  link?: { label: string; href: string };
};

type NoticeOptions = {
  key?: string;
  link?: Notice['link'];
};

type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Thao tác khó hoàn tác (xóa, hủy): nút xác nhận màu đỏ. */
  danger?: boolean;
};

type PromptOptions = ConfirmOptions & {
  label: string;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
};

export type DialogState =
  | (ConfirmOptions & { id: number; kind: 'confirm'; resolve: (ok: boolean) => void })
  | (PromptOptions & { id: number; kind: 'prompt'; resolve: (value: string | null) => void });

const DURATION: Record<NoticeTone, number> = { success: 4_000, info: 5_000, error: 8_000 };
const MAX_NOTICES = 4;

let nextId = 1;
let notices: readonly Notice[] = [];
let dialogs: readonly DialogState[] = [];
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

const emit = () => listeners.forEach(listener => listener());

export function subscribeNotices(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const getNotices = () => notices;
/** Hộp thoại đang mở (các hộp thoại mở chồng nhau lần lượt hiện từng cái). */
export const getDialog = (): DialogState | null => dialogs[0] ?? null;

export function dismissNotice(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  notices = notices.filter(notice => notice.id !== id);
  emit();
}

/** Giữ thông báo lại khi người dùng đang rê chuột hoặc đặt con trỏ vào; `hold: false` thì đếm giờ lại từ đầu. */
export function holdNotice(id: number, hold: boolean) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  const notice = notices.find(item => item.id === id);
  if (!hold && notice) schedule(notice);
}

function schedule(notice: Notice) {
  const timer = setTimeout(() => dismissNotice(notice.id), DURATION[notice.tone]);
  // Trong Node (test) không để hẹn giờ này giữ tiến trình sống.
  (timer as { unref?: () => void }).unref?.();
  timers.set(notice.id, timer);
}

function show(tone: NoticeTone, message: string | ((count: number) => string), { key, link }: NoticeOptions = {}) {
  const previous = key ? notices.find(notice => notice.key === key) : undefined;
  const count = (previous?.count ?? 0) + 1;
  const notice: Notice = {
    id: nextId++, tone, message: typeof message === 'function' ? message(count) : message, key, count, link,
  };
  if (previous) clearTimeout(timers.get(previous.id));
  const rest = notices.filter(item => item !== previous);
  for (const dropped of rest.slice(0, Math.max(0, rest.length + 1 - MAX_NOTICES))) clearTimeout(timers.get(dropped.id));
  notices = [...rest, notice].slice(-MAX_NOTICES);
  schedule(notice);
  emit();
}

export const notify = {
  success: (message: string | ((count: number) => string), options?: NoticeOptions) => show('success', message, options),
  info: (message: string | ((count: number) => string), options?: NoticeOptions) => show('info', message, options),
  /** Báo lỗi: chuỗi, hoặc Error từ API (message đã ở dạng hiển thị được) kèm câu dự phòng. */
  error: (error: unknown, fallback = 'Có lỗi xảy ra. Vui lòng thử lại.', options?: NoticeOptions) =>
    show('error', typeof error === 'string' ? error : error instanceof Error && error.message ? error.message : fallback, options),
};

function close(id: number) {
  dialogs = dialogs.filter(dialog => dialog.id !== id);
  emit();
}

/** Hỏi xác nhận; trả về true khi người dùng đồng ý. */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise(resolve => {
    const id = nextId++;
    dialogs = [...dialogs, { ...options, id, kind: 'confirm', resolve: ok => { close(id); resolve(ok); } }];
    emit();
  });
}

/** Hỏi một chuỗi; trả về null khi người dùng hủy. */
export function promptDialog(options: PromptOptions): Promise<string | null> {
  return new Promise(resolve => {
    const id = nextId++;
    dialogs = [...dialogs, { ...options, id, kind: 'prompt', resolve: value => { close(id); resolve(value); } }];
    emit();
  });
}

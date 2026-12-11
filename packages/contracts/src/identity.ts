import { z } from 'zod';

export const userRoleSchema = z.enum(['CUSTOMER', 'SELLER', 'ADMIN']);
export type UserRole = z.infer<typeof userRoleSchema>;

const email = z.string().trim().toLowerCase().max(254).pipe(z.email({ message: 'Email không hợp lệ.' }));
const phone = z.string().trim().regex(/^[0-9+ .-]{8,20}$/, 'Số điện thoại không hợp lệ.');
const displayName = z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự.').max(80);

export const PASSWORD_MIN_LENGTH = 8;

const newPassword = z.string().min(PASSWORD_MIN_LENGTH, `Mật khẩu tối thiểu ${PASSWORD_MIN_LENGTH} ký tự.`).max(200);

export const registerRequestSchema = z.object({
  email,
  password: newPassword,
  name: displayName.optional(),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  email,
  password: z.string().min(1).max(200),
  /** "Ghi nhớ đăng nhập": mặc định có. false thì phiên mất khi đóng trình duyệt. */
  remember: z.boolean().default(true),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** Quên mật khẩu: gửi link đặt lại tới email (trả lời như nhau dù email có tài khoản hay không). */
export const forgotPasswordRequestSchema = z.object({ email });
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

/** Token trong link gửi qua email (đặt lại mật khẩu, đổi email): 32 byte ngẫu nhiên, base64url. */
export const LINK_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const resetPasswordRequestSchema = z.object({
  token: z.string().regex(LINK_TOKEN_PATTERN, 'Liên kết đặt lại mật khẩu không hợp lệ.'),
  password: newPassword,
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

/** Đổi mật khẩu khi đang đăng nhập: phải nhập đúng mật khẩu hiện tại. */
export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại.').max(200),
  newPassword,
}).refine(input => input.currentPassword !== input.newPassword, {
  message: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
  path: ['newPassword'],
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

/** Đổi email đăng nhập: phải nhập đúng mật khẩu, rồi xác nhận bằng link gửi tới email mới. */
export const changeEmailRequestSchema = z.object({
  newEmail: email,
  currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại.').max(200),
});
export type ChangeEmailRequest = z.infer<typeof changeEmailRequestSchema>;

export const confirmEmailRequestSchema = z.object({
  token: z.string().regex(LINK_TOKEN_PATTERN, 'Liên kết xác nhận email không hợp lệ.'),
});

/** Người dùng như API trả về. Không bao giờ chứa mật khẩu hay hash. */
export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: userRoleSchema,
  phone: z.string().nullable(),
});
export type UserDto = z.infer<typeof userSchema>;

export const updateProfileRequestSchema = z.object({
  name: displayName.optional(),
  phone: phone.nullable().optional(),
});
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

export const addressLabelSchema = z.enum(['HOME', 'WORK', 'OTHER']);
export type AddressLabel = z.infer<typeof addressLabelSchema>;

export const addressInputSchema = z.object({
  receiverName: displayName,
  phone,
  addressLine: z.string().trim().min(3).max(200),
  ward: z.string().trim().min(1).max(100),
  /** Quận/huyện của địa chỉ theo danh mục cũ; địa chỉ mới (2 cấp, từ 01/07/2025) để trống. */
  district: z.string().trim().max(100).default(''),
  city: z.string().trim().min(1).max(100),
  label: addressLabelSchema,
  isDefault: z.boolean().default(false),
});
export type AddressInput = z.input<typeof addressInputSchema>;

export const addressSchema = addressInputSchema.extend({ id: z.string() });
export type AddressDto = z.infer<typeof addressSchema>;

/** Dạng lỗi chung của mọi API. */
export type ApiError = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

// Hợp đồng dùng chung giữa web và các service.
// Package được chạy trực tiếp bằng type stripping của Node, nên chỉ dùng cú pháp TypeScript xóa được
// (không enum, không namespace, import phải kèm đuôi .ts).
export * from './events.ts';
export * from './identity.ts';
export * from './orders.ts';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { serviceUnavailable } from '@nextshop/platform/http';

/**
 * payOS (https://payos.vn/docs): tạo link thanh toán VietQR, hỏi trạng thái, hủy link, kiểm chữ ký webhook.
 * Chữ ký: HMAC-SHA256 (hex) bằng checksum key trên chuỗi `key=value&...` sắp xếp theo tên key.
 */
const hmac = (key: string, data: string) => createHmac('sha256', key).update(data).digest('hex');

const serialize = (value: unknown): string => {
  if (value === null || value === undefined || value === 'null' || value === 'undefined') return '';
  if (Array.isArray(value)) {
    return JSON.stringify(value.map(item => (item && typeof item === 'object' ? sortKeys(item as Record<string, unknown>) : item)));
  }
  if (typeof value === 'object') return JSON.stringify(sortKeys(value as Record<string, unknown>));
  return String(value);
};

const sortKeys = (object: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(object).sort().map(key => [key, object[key]]));

/** Chuỗi ký của dữ liệu webhook / kết quả trả về: mọi key (bỏ key undefined), sắp xếp theo alphabet. */
export function dataSignature(data: Record<string, unknown>, checksumKey: string) {
  const query = Object.keys(data).sort().filter(key => data[key] !== undefined)
    .map(key => `${key}=${serialize(data[key])}`).join('&');
  return hmac(checksumKey, query);
}

export function verifyDataSignature(data: Record<string, unknown>, signature: string, checksumKey: string) {
  const expected = Buffer.from(dataSignature(data, checksumKey), 'hex');
  const actual = Buffer.from(signature, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export type CreateLinkInput = {
  orderCode: number; amount: number; description: string; returnUrl: string; cancelUrl: string; expiredAt: number;
};

/** Chữ ký khi tạo link: đúng 5 trường theo thứ tự alphabet. */
export function createLinkSignature(input: CreateLinkInput, checksumKey: string) {
  return hmac(checksumKey, `amount=${input.amount}&cancelUrl=${input.cancelUrl}&description=${input.description}`
    + `&orderCode=${input.orderCode}&returnUrl=${input.returnUrl}`);
}

/** Chữ ký lệnh chi hộ (header x-signature): mọi key sắp xếp, key và giá trị được mã hóa URL. */
export function payoutSignature(data: Record<string, unknown>, checksumKey: string) {
  return hmac(checksumKey, Object.keys(data).sort()
    .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(serialize(data[key]))}`).join('&'));
}

export type PayosPayout = {
  id: string;
  approvalState: string;
  transactions: { state: string; reference: string | null; errorMessage: string | null }[];
};

export type PayosLink = {
  bin: string; accountNumber: string; accountName: string; qrCode: string; checkoutUrl: string; paymentLinkId: string;
};

export type PayosLinkStatus = { status: string; amount: number; amountPaid: number };

/** payOS từ chối yêu cầu (sai khóa, dữ liệu không hợp lệ): thử lại không giúp gì. */
export class PayosError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(`payOS ${code}: ${message}`);
    this.name = 'PayosError';
    this.code = code;
  }
}

export class PayosClient {
  private readonly options: { clientId: string; apiKey: string; checksumKey: string; apiUrl: string };
  private readonly fetchImpl: typeof fetch;

  constructor(options: { clientId: string; apiKey: string; checksumKey: string; apiUrl: string }, fetchImpl: typeof fetch = fetch) {
    this.options = options;
    this.fetchImpl = fetchImpl;
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: object,
    headers: Record<string, string> = {}): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.options.apiUrl}${path}`, {
        method,
        headers: {
          'x-client-id': this.options.clientId, 'x-api-key': this.options.apiKey,
          ...(body ? { 'content-type': 'application/json' } : {}), ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      throw Object.assign(serviceUnavailable('cổng thanh toán'), { cause: error });
    }
    if (response.status === 429 || response.status >= 500) throw serviceUnavailable('cổng thanh toán');
    const json = await response.json().catch(() => null) as { code?: string; desc?: string; data?: T } | null;
    if (!response.ok || json?.code !== '00' || !json.data) {
      throw new PayosError(json?.code ?? String(response.status), json?.desc ?? 'Phản hồi không hợp lệ');
    }
    return json.data;
  }

  createLink(input: CreateLinkInput) {
    return this.call<PayosLink>('POST', '/v2/payment-requests', {
      ...input, signature: createLinkSignature(input, this.options.checksumKey),
    });
  }

  getLink(orderCode: number) {
    return this.call<PayosLinkStatus>('GET', `/v2/payment-requests/${orderCode}`);
  }

  async cancelLink(orderCode: number, reason: string) {
    await this.call('POST', `/v2/payment-requests/${orderCode}/cancel`, { cancellationReason: reason });
  }

  /** Lệnh chi đã tạo với mã này (null: chưa có). */
  async findPayout(referenceId: string) {
    const { payouts } = await this.call<{ payouts: PayosPayout[] }>('GET', `/v1/payouts?referenceId=${encodeURIComponent(referenceId)}`);
    return payouts[0] ?? null;
  }

  /** Chi hộ: chuyển tiền tới tài khoản ngân hàng. Gửi lại cùng `referenceId` thì payOS không chi lần hai. */
  createPayout(input: { referenceId: string; amount: number; description: string; toBin: string; toAccountNumber: string }) {
    return this.call<PayosPayout>('POST', '/v1/payouts', input, {
      'x-idempotency-key': input.referenceId, 'x-signature': payoutSignature(input, this.options.checksumKey),
    });
  }
}

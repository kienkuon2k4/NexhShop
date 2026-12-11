import type { RefundAccountDto } from '@nextshop/contracts';
import { useCoreResource } from './use-core-resource';

const NONE: RefundAccountDto = { account: null, waiting: [] };

/** Tài khoản nhận hoàn của người mua đang đăng nhập và các khoản đang chờ tài khoản. */
export const useRefundAccount = () => useCoreResource('/payments/refund-account', (data: RefundAccountDto) => data, NONE, 30_000);

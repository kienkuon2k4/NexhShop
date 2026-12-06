import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError } from '../src/http.ts';
import { isTransientError } from '../src/transient.ts';

const withCode = (code: string, message = 'x') => Object.assign(new Error(message), { code });

test('nhận ra lỗi hạ tầng tạm thời', () => {
  assert.ok(isTransientError(withCode('ECONNREFUSED')));
  assert.ok(isTransientError(withCode('57P01', 'terminating connection due to administrator command')));
  assert.ok(isTransientError(withCode('08006')));
  assert.ok(isTransientError(new Error('Connection terminated unexpectedly')));
  assert.ok(isTransientError(new Error('timeout exceeded when trying to connect')));
  assert.ok(isTransientError(new AggregateError([withCode('ECONNREFUSED')], '')));
  assert.ok(isTransientError(new Error('bọc ngoài', { cause: withCode('ECONNRESET') })));
  class ClientOfflineError extends Error {}
  assert.ok(isTransientError(new ClientOfflineError('The client is offline')));
});

test('lỗi dữ liệu và nghiệp vụ không phải lỗi tạm thời', () => {
  assert.ok(!isTransientError(withCode('23505', 'duplicate key value')));
  assert.ok(!isTransientError(withCode('22P02')));
  assert.ok(!isTransientError(new AppError(409, 'OUT_OF_STOCK', 'Hết hàng')));
  assert.ok(!isTransientError(new Error('hỏng hẳn')));
  assert.ok(!isTransientError('ECONNREFUSED'));
});

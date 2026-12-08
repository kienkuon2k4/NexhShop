import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { createDb, ensureDatabase, migrate, withTransaction, type Db } from '../src/db.ts';
import { isTransientError } from '../src/transient.ts';

// Postgres thật (npm run infra:up). Giả lập Postgres khởi động lại bằng pg_terminate_backend.
const DATABASE_URL = process.env.TEST_PLATFORM_DATABASE_URL ?? 'postgres://nextshop:nextshop@localhost:5432/nextshop_platform_test';

let db: Db;
let admin: Db;
const poolErrors: Error[] = [];

before(async () => {
  await ensureDatabase(DATABASE_URL);
  db = createDb(DATABASE_URL, error => poolErrors.push(error));
  admin = createDb(DATABASE_URL);
});

after(async () => {
  await db.end();
  await admin.end();
});

const kill = (pid: number) => admin.query('SELECT pg_terminate_backend($1)', [pid]);

test('Postgres cắt kết nối đang rảnh: tiến trình không dừng, pool mở kết nối mới', async () => {
  const { rows: [{ pid }] } = await db.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
  await kill(pid);
  await delay(100);
  assert.equal(poolErrors.length, 1);
  const { rows: [again] } = await db.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
  assert.notEqual(again.pid, pid);
});

test('mất kết nối giữa transaction: báo lỗi gốc (lỗi tạm thời), kết nối hỏng bị bỏ khỏi pool', async () => {
  await assert.rejects(withTransaction(db, async client => {
    const { rows: [{ pid }] } = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
    await kill(pid);
    await delay(100);
    await client.query('SELECT 1');
  }), error => isTransientError(error));
  // Pool vẫn dùng được và không trả lại kết nối đã chết.
  for (let i = 0; i < 12; i += 1) assert.equal((await db.query('SELECT 1 AS n')).rows[0].n, 1);
});

test('migration: áp một lần, lưu checksum; file đã áp bị sửa thì báo lỗi', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mig-'));
  const url = pathToFileURL(`${dir}/`);
  await db.query('DROP SCHEMA IF EXISTS migtest CASCADE');
  await db.query("DELETE FROM public.schema_migrations WHERE name LIKE '9%'").catch(() => {});
  try {
    await writeFile(join(dir, '9001_a.sql'), 'CREATE SCHEMA migtest; CREATE TABLE migtest.t (id INT);');
    assert.deepEqual(await migrate(db, { dir: url, lockId: 99_001 }), ['9001_a.sql']);
    assert.deepEqual(await migrate(db, { dir: url, lockId: 99_001 }), []);
    const { rows: [row] } = await db.query<{ checksum: string }>("SELECT checksum FROM public.schema_migrations WHERE name = '9001_a.sql'");
    assert.match(row!.checksum, /^[0-9a-f]{64}$/);

    // Bản ghi cũ chưa có checksum: được điền, không báo lỗi.
    await db.query("UPDATE public.schema_migrations SET checksum = NULL WHERE name = '9001_a.sql'");
    assert.deepEqual(await migrate(db, { dir: url, lockId: 99_001 }), []);

    await writeFile(join(dir, '9001_a.sql'), 'CREATE SCHEMA migtest; CREATE TABLE migtest.t (id BIGINT);');
    await assert.rejects(migrate(db, { dir: url, lockId: 99_001 }), /9001_a\.sql đã áp nhưng file đã bị sửa/);
  } finally {
    await db.query("DELETE FROM public.schema_migrations WHERE name LIKE '9%'");
    await db.query('DROP SCHEMA IF EXISTS migtest CASCADE');
    await rm(dir, { recursive: true, force: true });
  }
});


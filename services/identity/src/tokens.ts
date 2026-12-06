import { generateKeyPairSync } from 'node:crypto';
import { SignJWT, calculateJwkThumbprint, exportJWK, importPKCS8, type JWK } from 'jose';
import type { UserDto } from '@nextshop/contracts';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER, claimsFromUser } from '@nextshop/platform/auth';
import { withTransaction, type Db } from '@nextshop/platform/db';

type SigningKey = { kid: string; key: CryptoKey; publicJwk: JWK };

async function fromPem(pem: string): Promise<SigningKey> {
  const key = await importPKCS8(pem, JWT_ALGORITHM, { extractable: true });
  const { d: _private, ...publicJwk } = await exportJWK(key);
  const kid = await calculateJwkThumbprint(publicJwk);
  return { kid, key, publicJwk: { ...publicJwk, kid, alg: JWT_ALGORITHM, use: 'sig' } };
}

/**
 * Ký token nội bộ cho gateway và công bố khóa công khai (JWKS) để các service xác minh.
 * Khóa lấy từ JWT_PRIVATE_KEY nếu có; không thì dùng khóa lưu trong identity.signing_keys (tạo ở lần chạy đầu),
 * nên nhiều instance và các lần khởi động lại dùng chung một khóa.
 */
export class TokenIssuer {
  private readonly signing: SigningKey;
  private readonly published: JWK[];
  private readonly ttlSeconds: number;

  private constructor(signing: SigningKey, published: JWK[], ttlSeconds: number) {
    this.signing = signing;
    this.published = published;
    this.ttlSeconds = ttlSeconds;
  }

  static async load(db: Db, options: { privateKeyPem: string | null; ttlSeconds: number }) {
    if (options.privateKeyPem) {
      const signing = await fromPem(options.privateKeyPem);
      return new TokenIssuer(signing, [signing.publicJwk], options.ttlSeconds);
    }
    let rows = await activeKeys(db);
    if (!rows.length) {
      const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
      const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
      const generated = await fromPem(pem);
      // Hai instance cùng tạo lần đầu: khóa advisory rồi mới kiểm tra, để chỉ một khóa được lưu.
      await withTransaction(db, async client => {
        await client.query('SELECT pg_advisory_xact_lock(7412101)');
        const { rowCount } = await client.query(`SELECT 1 FROM identity.signing_keys WHERE retired_at IS NULL`);
        if (!rowCount) {
          await client.query(`INSERT INTO identity.signing_keys (kid, private_pem, public_jwk) VALUES ($1, $2, $3)`,
            [generated.kid, pem, generated.publicJwk]);
        }
      });
      rows = await activeKeys(db);
    }
    const signing = await fromPem(rows[0].private_pem);
    const { rows: published } = await db.query<{ public_jwk: JWK }>(`
      SELECT public_jwk FROM identity.signing_keys
      WHERE retired_at IS NULL OR retired_at > now() - interval '1 day' ORDER BY created_at DESC`);
    return new TokenIssuer(signing, published.map(row => row.public_jwk), options.ttlSeconds);
  }

  get expiresInSeconds() {
    return this.ttlSeconds;
  }

  jwks() {
    return { keys: this.published };
  }

  sign(user: UserDto) {
    return new SignJWT(claimsFromUser(user))
      .setProtectedHeader({ alg: JWT_ALGORITHM, kid: this.signing.kid, typ: 'JWT' })
      .setSubject(user.id)
      .setIssuer(JWT_ISSUER)
      .setAudience(JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.signing.key);
  }
}

async function activeKeys(db: Db) {
  const { rows } = await db.query<{ private_pem: string }>(`
    SELECT private_pem FROM identity.signing_keys WHERE retired_at IS NULL ORDER BY created_at DESC LIMIT 1`);
  return rows;
}

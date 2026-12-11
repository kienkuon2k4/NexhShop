import {
  PRODUCT_REVIEW_REQUESTED, listedPrice, productModerationContent, productReviewRequestedPayloadSchema, readVariants,
  type ContentCheck, type UserDto,
} from '@nextshop/contracts';
import type { EventHandler } from '@nextshop/platform/messaging';
import type { Queryable } from '../../data/db.ts';
import { AppError } from '../../http/errors.ts';
import { ModerationUnavailableError, type ContentChecker } from '../moderation/checker.ts';
import * as moderation from '../moderation/repository.ts';
import { displayData, lockProduct, productsChanged, syncVariantStock } from './repository.ts';

type Log = { warn: (obj: object, msg: string) => void; info: (obj: object, msg: string) => void };

type VersionRow = {
  product_id: string; version: number; submitted_by: string; payload: Record<string, unknown>; review: string;
  categories: string[]; created_at: Date; reviewed_at: Date | null;
};

// Phiên bản được coi là sạch để khôi phục: AI không gắn cờ, hoặc người/hệ thống đã cho đăng mà không cần AI.
const GOOD = `('PASSED', 'SKIPPED', 'ERROR')`;

async function findVersion(client: Queryable, productId: string, version: number) {
  const { rows } = await client.query<VersionRow>(`
    SELECT * FROM catalog.product_versions WHERE product_id = $1 AND version = $2`, [productId, version]);
  return rows[0] ?? null;
}

async function setReview(client: Queryable, row: VersionRow, review: string, categories: string[] = []) {
  await client.query(`
    UPDATE catalog.product_versions SET review = $3, categories = $4, reviewed_at = now()
    WHERE product_id = $1 AND version = $2`, [row.product_id, row.version, review, categories]);
}

/**
 * AI gắn cờ phiên bản đang hiển thị: quay về phiên bản sạch gần nhất (giữ tồn kho, flash sale), hoặc ẩn sản phẩm nếu
 * chưa có phiên bản sạch nào; rồi đưa nội dung bị gắn cờ vào hàng chờ quản trị viên (duyệt thì đăng lại).
 */
async function takeDown(client: Queryable, row: VersionRow, result: ContentCheck) {
  const { rows: [previous] } = await client.query<VersionRow>(`
    SELECT * FROM catalog.product_versions
    WHERE product_id = $1 AND version < $2 AND review IN ${GOOD} ORDER BY version DESC LIMIT 1`,
  [row.product_id, row.version]);
  if (previous) {
    const variants = readVariants(previous.payload.variants);
    const price = listedPrice({ price: Number(previous.payload.price), variants });
    await client.query(`
      UPDATE catalog.products SET title = $2, price = $3, data = $4, version = $5, updated_at = now() WHERE id = $1`,
    [row.product_id, previous.payload.title, price, displayData(previous.payload), previous.version]);
    // Số tồn trong nội dung cũ là số lúc gửi: bỏ đi, phân loại bán lại lấy số đang ghi trong kho.
    await syncVariantStock(client, row.product_id, variants && {
      ...variants, options: variants.options.map(({ label, price: optionPrice }) => ({ label, price: optionPrice })),
    });
  } else {
    await client.query(`UPDATE catalog.products SET hidden_at = now(), updated_at = now() WHERE id = $1`, [row.product_id]);
  }
  await productsChanged(client, [row.product_id]);
  try {
    await moderation.enqueue(client, { id: row.submitted_by } as UserDto, {
      kind: 'product', action: previous ? 'edit' : 'create', targetId: row.product_id,
      payload: row.payload as Parameters<typeof moderation.enqueue>[2]['payload'], categories: result.categories,
    });
  } catch (error) {
    // Đã có bản chờ duyệt của người này cho sản phẩm (hiếm: gửi khi đang chờ AI): nội dung đã gỡ, giữ bản chờ cũ.
    if (!(error instanceof AppError && error.code === 'MODERATION_PENDING')) throw error;
  }
}

/**
 * Consumer `core.review`: kiểm duyệt AI (chữ và ảnh) cho phiên bản người bán vừa đăng.
 * Chạy ở hàng đợi riêng để lời gọi AI (tới 15 giây) không làm chậm saga đặt hàng ở hàng đợi `core`.
 * AI/ảnh tạm lỗi thì ném 503: consumer thử lại sau, không đẩy vào DLQ.
 */
export function productReviewHandlers(reviewer: ContentChecker, log: Log): Record<string, EventHandler> {
  return {
    [PRODUCT_REVIEW_REQUESTED]: async (event, client) => {
      const { productId, version } = productReviewRequestedPayloadSchema.parse(event.payload);
      const pending = await findVersion(client, productId, version);
      if (pending?.review !== 'CHECKING') return;

      let result: ContentCheck;
      try {
        result = await reviewer(productModerationContent(pending.payload));
      } catch (error) {
        if (!(error instanceof ModerationUnavailableError)) throw error;
        // Không kiểm được (vd. sai khóa OpenAI): nội dung đã qua bộ lọc từ khóa nên vẫn giữ, ghi lại để kiểm tra.
        log.warn({ err: error.message, productId, version }, 'Không kiểm duyệt AI được phiên bản sản phẩm');
        await setReview(client, pending, 'ERROR');
        return;
      }

      // Khóa sản phẩm rồi đọc lại: người bán có thể vừa lưu phiên bản mới trong lúc chờ AI.
      const product = await lockProduct(client, productId);
      const row = await findVersion(client, productId, version);
      if (!product || row?.review !== 'CHECKING') return;
      if (!result.flagged) {
        await setReview(client, row, 'PASSED');
        return;
      }
      await setReview(client, row, 'FLAGGED', result.categories);
      if (!product.deleted_at && product.version === version) await takeDown(client, row, result);
      log.info({ productId, version, categories: result.categories }, 'Kiểm duyệt AI gắn cờ sản phẩm, đã gỡ phiên bản');
    },
  };
}

export type ProductVersionDto = {
  version: number; title: string; review: string; categories: string[]; live: boolean;
  createdAt: string; reviewedAt: string | null;
};

/** Lịch sử phiên bản của một sản phẩm (mới nhất trước). */
export async function listVersions(db: Queryable, productId: string, liveVersion: number): Promise<ProductVersionDto[]> {
  const { rows } = await db.query<VersionRow>(`
    SELECT * FROM catalog.product_versions WHERE product_id = $1 ORDER BY version DESC LIMIT 100`, [productId]);
  return rows.map(row => ({
    version: row.version,
    title: typeof row.payload.title === 'string' ? row.payload.title : '',
    review: row.review,
    categories: row.categories,
    live: row.version === liveVersion,
    createdAt: row.created_at.toISOString(),
    reviewedAt: row.reviewed_at?.toISOString() ?? null,
  }));
}

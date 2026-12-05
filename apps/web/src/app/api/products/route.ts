import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import type { Product } from '@/types';
import type { ModerationEntry } from '@/components/admin/ModerationPanel';

const DATA_FILE = path.join(process.env.NEXTSHOP_DATA_DIR ?? process.cwd(), '.products_data.json');

type ProductsData = {
  changes: Record<string, Product | null>;
  moderation: ModerationEntry[];
};

let serverData: ProductsData | null = null;

function getStoredData(): ProductsData {
  if (serverData !== null) {
    return serverData;
  }

  try {
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (parsed && typeof parsed === 'object') {
        serverData = {
          changes: parsed.changes || {},
          moderation: Array.isArray(parsed.moderation) ? parsed.moderation : [],
        };
        return serverData;
      }
    }
  } catch (err) {
    console.error('Lỗi khi đọc file dữ liệu sản phẩm:', err);
  }

  serverData = {
    changes: {},
    moderation: [],
  };
  saveToDisk(serverData);
  return serverData;
}

function saveToDisk(data: ProductsData) {
  serverData = data;
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Lỗi khi ghi file dữ liệu sản phẩm:', err);
  }
}

export async function GET() {
  const data = getStoredData();
  return NextResponse.json({
    success: true,
    changes: data.changes,
    moderation: data.moderation,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const currentData = getStoredData();

    // 1. Lưu hoặc xóa sản phẩm (action: 'save_product')
    if (body.action === 'save_product') {
      const { id, product } = body;
      if (!id) {
        return NextResponse.json({ success: false, error: 'Thiếu product id' }, { status: 400 });
      }

      currentData.changes[id] = product ?? null;
      saveToDisk(currentData);
      return NextResponse.json({
        success: true,
        changes: currentData.changes,
        moderation: currentData.moderation,
      });
    }

    // 2. Thêm hoặc cập nhật bản ghi kiểm duyệt (action: 'save_moderation')
    if (body.action === 'save_moderation') {
      const entry: ModerationEntry = body.entry;
      if (!entry || !entry.id) {
        return NextResponse.json({ success: false, error: 'Thiếu thông tin kiểm duyệt' }, { status: 400 });
      }

      const existingIndex = currentData.moderation.findIndex(m => m.id === entry.id);
      if (existingIndex >= 0) {
        currentData.moderation[existingIndex] = entry;
      } else {
        currentData.moderation.unshift(entry);
      }
      saveToDisk(currentData);
      return NextResponse.json({
        success: true,
        changes: currentData.changes,
        moderation: currentData.moderation,
      });
    }

    // 3. Quyết định duyệt / từ chối của Admin (action: 'decide_moderation')
    if (body.action === 'decide_moderation') {
      const { entryId, approve, reason, decidedBy } = body;
      const entry = currentData.moderation.find(m => m.id === entryId);
      if (!entry) {
        return NextResponse.json({ success: false, error: 'Không tìm thấy mục kiểm duyệt' }, { status: 404 });
      }

      entry.status = approve ? 'approved' : 'rejected';
      entry.reason = reason;
      entry.decidedBy = decidedBy;
      entry.decidedAt = new Date().toISOString();

      if (approve && entry.kind === 'product') {
        currentData.changes[entry.product.id] = entry.product;
      }

      saveToDisk(currentData);
      return NextResponse.json({
        success: true,
        changes: currentData.changes,
        moderation: currentData.moderation,
      });
    }

    // 4. Đồng bộ tổng hợp (action: 'sync')
    if (body.action === 'sync') {
      if (body.changes && typeof body.changes === 'object') {
        Object.assign(currentData.changes, body.changes);
      }
      if (Array.isArray(body.moderation)) {
        currentData.moderation = body.moderation;
      }
      saveToDisk(currentData);
      return NextResponse.json({
        success: true,
        changes: currentData.changes,
        moderation: currentData.moderation,
      });
    }

    return NextResponse.json({ success: false, error: 'Hành động không hợp lệ' }, { status: 400 });
  } catch (err) {
    console.error('Lỗi xử lý API sản phẩm:', err);
    return NextResponse.json({ success: false, error: 'Lỗi máy chủ nội bộ' }, { status: 500 });
  }
}

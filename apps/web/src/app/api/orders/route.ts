import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import type { BuyerOrder } from '@/types';
import { DEMO_BUYER_ORDERS } from '@/data/demo-accounts';

const DATA_FILE = path.join(process.env.NEXTSHOP_DATA_DIR ?? process.cwd(), '.orders_data.json');

let serverOrders: BuyerOrder[] | null = null;

function getStoredOrders(): BuyerOrder[] {
  if (serverOrders !== null) {
    return serverOrders;
  }

  try {
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        serverOrders = parsed;
        return serverOrders;
      }
    }
  } catch (err) {
    console.error('Lỗi khi đọc file đơn hàng:', err);
  }

  serverOrders = JSON.parse(JSON.stringify(DEMO_BUYER_ORDERS));
  saveToDisk(serverOrders!);
  return serverOrders!;
}

function saveToDisk(orders: BuyerOrder[]) {
  serverOrders = orders;
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(orders, null, 2), 'utf-8');
  } catch (err) {
    console.error('Lỗi khi ghi file đơn hàng:', err);
  }
}

export async function GET() {
  const orders = getStoredOrders();
  return NextResponse.json({ success: true, orders });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const newOrder: BuyerOrder = body.order;
    if (!newOrder || !newOrder.id) {
      return NextResponse.json({ success: false, error: 'Dữ liệu đơn hàng không hợp lệ' }, { status: 400 });
    }

    const currentOrders = getStoredOrders();
    const updated = [newOrder, ...currentOrders.filter(o => o.id !== newOrder.id)];
    saveToDisk(updated);

    return NextResponse.json({ success: true, order: newOrder, orders: updated });
  } catch (err) {
    return NextResponse.json({ success: false, error: 'Lỗi khi lưu đơn hàng' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { orderId, status } = await req.json();
    if (!orderId || !status) {
      return NextResponse.json({ success: false, error: 'Thiếu thông tin cập nhật' }, { status: 400 });
    }

    const currentOrders = getStoredOrders();
    const updated = currentOrders.map(o => o.id === orderId ? { ...o, status } : o);
    saveToDisk(updated);

    return NextResponse.json({ success: true, orders: updated });
  } catch (err) {
    return NextResponse.json({ success: false, error: 'Lỗi khi cập nhật trạng thái đơn' }, { status: 500 });
  }
}

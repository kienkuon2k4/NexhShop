'use client';

import React, { useState } from 'react';
import { formatVND } from '@/utils/format';
import type { DailySales } from '@/utils/seller-stats';

const compact = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });
const shortDay = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;

/** Mốc tròn (1, 2 hoặc 5 × 10ⁿ) không nhỏ hơn `max`, làm đỉnh của trục. */
function axisTop(max: number) {
  const power = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].map(step => step * power).find(value => value >= max) ?? max;
}

/** Biểu đồ cột doanh số từng ngày. */
export function SalesChart({ data }: { data: DailySales[] }) {
  const [active, setActive] = useState<number | null>(null);
  const total = data.reduce((sum, day) => sum + day.revenue, 0);
  const best = data.reduce((a, b) => (b.revenue > a.revenue ? b : a));

  return (
    <section className="rounded-2xl border border-slate-200 p-4 space-y-4">
      <header>
        <h3 className="font-black text-slate-900 text-sm">Doanh số {data.length} ngày gần nhất</h3>
        <p className="text-slate-500">
          Tổng <strong className="text-slate-900">{formatVND(total)}</strong>. Không tính đơn đã hủy và đơn chưa thanh toán.
        </p>
      </header>

      {total === 0 ? <p className="py-6 text-center text-slate-500">Chưa có đơn nào trong {data.length} ngày qua.</p> : (
        <>
          <Plot data={data} top={axisTop(best.revenue)} active={active} onActive={setActive}
            label={`Biểu đồ doanh số ${data.length} ngày. Cao nhất ${formatVND(best.revenue)} ngày ${shortDay(best.day)}.`} />
          <details>
            <summary className="cursor-pointer font-bold text-slate-600 hover:text-slate-900 w-fit">Xem dạng bảng</summary>
            <table className="mt-2 w-full max-w-sm tabular-nums">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-1.5 font-semibold">Ngày</th>
                  <th className="py-1.5 font-semibold text-right">Số đơn</th>
                  <th className="py-1.5 font-semibold text-right">Doanh số</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.filter(day => day.orders > 0).reverse().map(day => (
                  <tr key={day.day}>
                    <td className="py-1.5">{shortDay(day.day)}</td>
                    <td className="py-1.5 text-right">{day.orders}</td>
                    <td className="py-1.5 text-right font-semibold">{formatVND(day.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}

function Plot({ data, top, active, onActive, label }: {
  data: DailySales[];
  /** Giá trị ở đỉnh trục. */
  top: number;
  active: number | null;
  onActive: (index: number | null) => void;
  label: string;
}) {
  const center = (index: number) => ((index + 0.5) / data.length) * 100;
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-2" role="img" aria-label={label}>
      <div className="relative h-44 w-11 text-[10px] text-slate-500 tabular-nums" aria-hidden>
        {[top, top / 2, 0].map((value, index) => (
          <span key={value} className="absolute right-0 -translate-y-1/2" style={{ top: `${index * 50}%` }}>{compact.format(value)}</span>
        ))}
      </div>
      <div className="relative h-44" onPointerLeave={() => onActive(null)} aria-hidden>
        {[0, 50, 100].map(position => <span key={position} className="absolute inset-x-0 h-px bg-slate-200" style={{ top: `${position}%` }} />)}
        <div className="absolute inset-0 flex">
          {data.map((day, index) => (
            <div key={day.day} onPointerEnter={() => onActive(index)} className={`flex-1 px-px flex items-end justify-center ${active === index ? 'bg-slate-100/80' : ''}`}>
              {day.revenue > 0 && (
                <span className="w-full max-w-6 rounded-t bg-amber-600" style={{ height: `max(2px, ${(day.revenue / top) * 100}%)` }} />
              )}
            </div>
          ))}
        </div>
        {active !== null && (
          <div
            className="absolute -top-2 z-10 pointer-events-none bg-slate-900 text-white rounded-lg px-2.5 py-1.5 shadow-lg whitespace-nowrap"
            style={{ left: `${center(active)}%`, transform: `translate(-${center(active)}%, -100%)` }}
          >
            <strong>{shortDay(data[active].day)}</strong>: {formatVND(data[active].revenue)} · {data[active].orders} đơn
          </div>
        )}
      </div>
      <div className="col-start-2 relative h-5 mt-1 text-[10px] text-slate-500 tabular-nums" aria-hidden>
        {data.map((day, index) => (data.length - 1 - index) % 5 === 0 && (
          <span key={day.day} className="absolute -translate-x-1/2" style={{ left: `${center(index)}%` }}>{shortDay(day.day)}</span>
        ))}
      </div>
    </div>
  );
}

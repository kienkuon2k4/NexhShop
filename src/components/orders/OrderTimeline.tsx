'use client';

import React from 'react';
import { History } from 'lucide-react';
import { buildTimeline, formatEventTime, useOrderOps, type OrderActor } from '@/utils/order-ops';
import type { BuyerOrder } from '@/types';

const ACTOR_LABEL: Record<OrderActor, string> = {
  BUYER: 'Người mua',
  SELLER: 'Shop',
  SYSTEM: 'Hệ thống',
};

const DOT: Record<string, string> = {
  default: 'bg-slate-700 border-slate-700',
  success: 'bg-emerald-500 border-emerald-500',
  warning: 'bg-amber-400 border-amber-400',
  danger: 'bg-rose-500 border-rose-500',
};

export const OrderTimeline: React.FC<{ order: Pick<BuyerOrder, 'id' | 'status' | 'createdAt'>; title?: string }> = ({
  order,
  title = 'Dòng thời gian đơn hàng',
}) => {
  const ops = useOrderOps();
  const steps = buildTimeline(order, ops);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3.5" data-testid="order-timeline">
      <div className="font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-200 pb-2 mb-3">
        <History className="w-4 h-4 text-indigo-600" />
        <span>{title}</span>
      </div>
      <ol className="relative space-y-3">
        {steps.map((step, index) => (
          <li key={step.key} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className={`w-3 h-3 rounded-full border-2 mt-0.5 ${step.done ? DOT[step.tone] : 'bg-white border-slate-300'}`} />
              {index < steps.length - 1 && <span className="w-px flex-1 bg-slate-200 mt-1" />}
            </div>
            <div className="flex-1 min-w-0 pb-1">
              <div className={`font-bold text-[11px] ${step.done ? 'text-slate-900' : 'text-slate-400'}`}>{step.label}</div>
              <div className="text-[10px] text-slate-500 flex flex-wrap gap-x-2">
                {step.done ? (
                  <>
                    <span>{ACTOR_LABEL[step.actor]}</span>
                    {step.at && <span>&bull; {formatEventTime(step.at)}</span>}
                  </>
                ) : (
                  <span>Chưa diễn ra</span>
                )}
              </div>
              {step.note && <div className="text-[10px] text-slate-600 mt-0.5 break-words">{step.note}</div>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
};

"use client";

import Link from "next/link";
import { GenieStill, orderGenieMotion, orderGeniePose } from "@/components/GenieStill";
import { ORDER_STEPS, orderStatusLabel } from "@/lib/tracking";

export function OrderTracker({
  status,
  orderId,
  compact = false,
  showCurrent = true,
  plain = false,
}: {
  status: string;
  orderId?: string;
  compact?: boolean;
  showCurrent?: boolean;
  plain?: boolean;
}) {
  const current = ORDER_STEPS.findIndex((step) => step.status === status);
  if (status === "CANCELLED") {
    return <p className="text-sm text-danger">This order was cancelled.</p>;
  }
  if (plain) {
    return (
      <div className="space-y-3">
        {showCurrent && <p className="text-sm font-semibold text-forest">{orderStatusLabel(status)}</p>}
        <ol className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-5 min-[420px]:gap-1">
          {ORDER_STEPS.map((step, index) => {
            const completed = current > index;
            const active = current === index;
            return (
              <li key={step.status} className="relative flex items-center gap-2 text-left min-[420px]:flex-col min-[420px]:items-center min-[420px]:text-center">
                {index < ORDER_STEPS.length - 1 && (
                  <span className={`absolute left-[7px] top-4 hidden h-[calc(100%+0.5rem)] w-0.5 min-[420px]:left-1/2 min-[420px]:top-[7px] min-[420px]:block min-[420px]:h-0.5 min-[420px]:w-full ${completed ? "bg-forest" : "bg-line"}`} aria-hidden="true" />
                )}
                <span className={`relative z-10 h-4 w-4 shrink-0 rounded-full border-2 ${
                  completed || active ? "border-forest bg-forest" : "border-line bg-white"
                }`} />
                <span className={`min-w-0 break-words text-[11px] font-medium leading-tight min-[420px]:mt-2 min-[420px]:w-full min-[420px]:px-0.5 min-[420px]:text-[clamp(8px,1.5vw,12px)] ${completed || active ? "text-forest" : "text-muted"}`}>
                  {step.label}
                </span>
              </li>
            );
          })}
        </ol>
        {orderId && (
          <Link href="/orders" className="inline-block text-sm font-medium text-forest underline">
            Track in My Orders
          </Link>
        )}
      </div>
    );
  }
  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {showCurrent && (
        <div className="flex items-center gap-3">
          <GenieStill pose={orderGeniePose(status)} className={`h-14 w-14 ${orderGenieMotion(status)}`} />
          <p className="text-sm font-semibold text-forest">{orderStatusLabel(status)}</p>
        </div>
      )}
      <ol className={`grid gap-3 ${compact ? "grid-cols-1" : "grid-cols-5"}`}>
        {ORDER_STEPS.map((step, index) => {
          const completed = current > index;
          const active = current === index;
          return (
            <li key={step.status} className={`flex items-center gap-2 ${compact ? "" : "flex-col items-center text-center"}`}>
              <GenieStill
                pose={orderGeniePose(step.status)}
                alt=""
                className={`${compact ? "h-10 w-10" : "h-10 w-10 sm:h-12 sm:w-12"} ${orderGenieMotion(step.status)} ${
                  completed || active ? "" : "opacity-40"
                }`}
              />
              <span className={`break-words text-[10px] font-medium leading-tight sm:text-xs ${completed || active ? "text-forest" : "text-muted"}`}>
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
      {orderId && (
        <Link href="/orders" className="inline-block text-sm font-medium text-forest underline">
          Track in My Orders
        </Link>
      )}
    </div>
  );
}

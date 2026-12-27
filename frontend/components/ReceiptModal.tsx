"use client";

import { useEffect } from "react";
import { Receipt } from "@/lib/api";
import { orderStatusLabel } from "@/lib/tracking";

function money(value: number) {
  return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function billDate(stamp: string) {
  const date = new Date(stamp);
  if (Number.isNaN(date.getTime())) return stamp;
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function paymentLabel(status: string) {
  if (status === "NOT_COLLECTED") return "Not collected";
  return status.replaceAll("_", " ");
}

export function ReceiptModal({ receipt, onClose }: { receipt: Receipt; onClose: () => void }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 px-3 py-4 sm:items-center sm:px-4" onClick={onClose}>
      <div
        className="relative max-h-[92dvh] w-full max-w-[min(380px,100%)] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="absolute right-3 top-3 z-10 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-lg text-muted shadow-sm hover:bg-white"
          aria-label="Close receipt"
          onClick={onClose}
        >
          ×
        </button>
        <article className="receipt-paper px-5 pb-8 pt-6 text-[#2b2b2b]">
          <header className="text-center">
            <p className="font-display text-lg font-bold tracking-[0.18em]">TWIGGY GENIE</p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.28em] text-[#6b6b6b]">Tax invoice</p>
            <h2 id="receipt-title" className="mt-3 text-sm font-semibold">Order bill</h2>
          </header>

          <div className="receipt-rule my-3" />

          <dl className="space-y-1 text-[12px] leading-5">
            <div className="flex justify-between gap-3"><dt>Order ID</dt><dd className="text-right font-semibold">{receipt.order_id}</dd></div>
            <div className="flex justify-between gap-3"><dt>Date</dt><dd className="text-right">{billDate(receipt.placed_at)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Status</dt><dd className="text-right">{orderStatusLabel(receipt.tracking || receipt.status)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Type</dt><dd className="text-right">Home delivery</dd></div>
          </dl>

          <div className="receipt-rule my-3" />

          <p className="text-[11px] uppercase tracking-wide text-[#6b6b6b]">Restaurant</p>
          <p className="mt-1 text-sm font-semibold">{receipt.restaurant.name}</p>
          <p className="mt-3 text-[11px] uppercase tracking-wide text-[#6b6b6b]">Customer</p>
          <p className="mt-1 text-sm font-semibold">{receipt.customer.name}</p>
          <p className="text-[12px] text-[#555]">{receipt.customer.email}</p>

          <div className="receipt-rule my-3" />

          <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 text-[11px] uppercase tracking-wide text-[#6b6b6b]">
            <span>Item</span>
            <span>Qty</span>
            <span className="text-right">Amount</span>
          </div>
          <ul className="mt-2 space-y-2 text-[13px]">
            {receipt.items.map((item, index) => {
              const amount = item.subtotal ?? (item.unit_price ?? 0) * item.quantity;
              return (
                <li key={`${item.dish_id ?? item.name}-${index}`} className="grid grid-cols-[1fr_auto_auto] gap-x-3">
                  <span>{item.name}</span>
                  <span>{item.quantity}</span>
                  <span className="text-right">{money(amount)}</span>
                </li>
              );
            })}
          </ul>

          <div className="receipt-rule my-3" />

          <dl className="space-y-1 text-[13px]">
            <div className="flex justify-between gap-3"><dt>Item total</dt><dd>{money(receipt.subtotal)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Delivery fee</dt><dd>{money(receipt.delivery_fee)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Taxes</dt><dd>{money(receipt.taxes)}</dd></div>
            {receipt.discounts > 0 && (
              <div className="flex justify-between gap-3"><dt>Discount</dt><dd>-{money(receipt.discounts)}</dd></div>
            )}
          </dl>

          <div className="receipt-rule my-3" />

          <div className="flex items-end justify-between gap-3">
            <p className="text-sm font-bold uppercase tracking-wide">Grand total</p>
            <p className="text-lg font-bold">{money(receipt.total)}</p>
          </div>

          <div className="receipt-rule my-3" />

          <p className="text-[11px] uppercase tracking-wide text-[#6b6b6b]">Deliver to</p>
          <p className="mt-1 text-[13px] leading-5">{receipt.delivery_address}</p>
          <p className="mt-3 text-[13px]">Payment: {paymentLabel(receipt.payment.status)}</p>
          <p className="mt-1 text-[12px] leading-5 text-[#555]">{receipt.payment.note}</p>
          <p className="mt-3 text-[12px] text-[#555]">Estimated delivery: {receipt.eta_minutes} min</p>

          <div className="receipt-rule my-3" />
          <p className="text-center text-[12px] font-semibold">Thank you for ordering with Twiggy Genie</p>
          <p className="mt-1 text-center text-[11px] text-[#6b6b6b]">This is a computer generated bill.</p>
        </article>
      </div>
    </div>
  );
}

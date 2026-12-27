"use client";

import { DishVisual } from "@/components/FoodCard";
import { GenieStill, orderGenieMotion, orderGeniePose } from "@/components/GenieStill";
import { OrderTracker } from "@/components/OrderTracker";
import { Button, Notice, Spinner } from "@/components/ui";
import { Cart, Order, Preview } from "@/lib/api";
import { commerceMessage } from "@/lib/commerce";

export function CartPanel({
  open, cart, preview, order, busy, error, notice, onClose, onQty, onRemove, onClear, onPreview, onApprove, onConfirm,
}: {
  open: boolean;
  cart: Cart | null;
  preview: Preview | null;
  order?: Order | null;
  busy: boolean;
  error: string;
  notice: string;
  onClose: () => void;
  onQty: (dishId: string, quantity: number) => void;
  onRemove: (dishId: string) => void;
  onClear: () => void;
  onPreview: () => void;
  onApprove: () => void;
  onConfirm?: () => void;
}) {
  if (!open) return null;
  const empty = !cart || cart.items.length === 0;
  const cuisine = cart?.restaurant?.cuisine ?? "";
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/30">
      <button type="button" className="h-full flex-1" aria-label="Close cart" onClick={onClose} />
      <aside className="flex h-full w-full max-w-[min(28rem,100%)] flex-col border-l border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-semibold">Your cart</h2>
            {!empty && <p className="mt-1 text-sm text-muted">{cart.restaurant?.name}{cuisine ? ` · ${cuisine}` : ""}</p>}
          </div>
          <button type="button" className="text-sm font-medium text-forest" onClick={onClose}>Close</button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {empty && !order ? (
            <div className="rounded-xl border border-line bg-ivory p-6 text-center">
              <GenieStill pose="wave" className="mx-auto h-20 w-20" />
              <p className="mt-2 font-display text-lg font-semibold text-ink">Your cart is empty</p>
              <p className="mt-2 text-sm text-muted">Add a dish from Discover to start an order.</p>
            </div>
          ) : empty ? null : <>
            <ul className="space-y-3">
              {cart.items.map((item) => (
                <li key={item.dish_id} className="flex gap-3 rounded-xl border border-line p-3">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg">
                    <DishVisual cuisine={cuisine || "South Indian"} name={item.name} className="h-16" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
                        <p className="mt-1 text-sm text-muted">₹{item.unit_price} each</p>
                      </div>
                      <p className="text-sm font-semibold">₹{item.subtotal}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Button type="button" variant="ghost" className="h-9 w-9 px-0" disabled={busy} onClick={() => onQty(item.dish_id, item.quantity - 1)}>-</Button>
                        <span className="w-6 text-center text-sm">{item.quantity}</span>
                        <Button type="button" variant="ghost" className="h-9 w-9 px-0" disabled={busy} onClick={() => onQty(item.dish_id, item.quantity + 1)}>+</Button>
                      </div>
                      <button type="button" className="text-sm font-medium text-danger" disabled={busy} onClick={() => onRemove(item.dish_id)}>Remove</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="space-y-2 rounded-xl border border-line bg-ivory p-4 text-sm">
              <p className="flex justify-between"><span className="text-muted">Subtotal</span><span>₹{cart.total}</span></p>
              <p className="flex justify-between font-semibold"><span>Total</span><span>₹{cart.total}</span></p>
              {cart.eta_minutes != null && <p className="text-muted">About {cart.eta_minutes} min</p>}
            </div>
          </>}
          {notice && <Notice tone="success">{notice}</Notice>}
          {error && <Notice tone="error">{error}</Notice>}
          {cart?.validation && cart.validation !== "VALID" && cart.validation !== "EMPTY" && cart.validation !== "OVER_BUDGET" && (
            <Notice tone="error">{commerceMessage(cart.validation)}</Notice>
          )}
          {order && (
            <div className="rounded-xl border border-line bg-ivory p-4 text-sm">
              <div className="mb-3 flex items-center gap-3">
                <GenieStill pose={orderGeniePose(order.status)} className={`h-14 w-14 ${orderGenieMotion(order.status)}`} />
                <div>
                  <p className="font-semibold">Order {order.order_id}</p>
                  <p className="text-muted">{order.restaurant.name}</p>
                </div>
              </div>
              <OrderTracker status={order.status} orderId={order.order_id} compact />
            </div>
          )}
          {preview && !order && (
            <div className="rounded-xl border border-line bg-ivory p-4 text-sm">
              <div className="mb-2 flex items-center gap-3">
                <GenieStill pose="plate" className="h-14 w-14" />
                <p className="font-semibold">Order preview</p>
              </div>
              <p className="mt-2">Total ₹{preview.total} · about {preview.eta_minutes} min</p>
              <p className="mt-1 text-muted">{preview.delivery_address}</p>
              <p className="mt-2 text-muted">Review this preview, then confirm to place the order.</p>
            </div>
          )}
          {busy && <Spinner label="Updating your cart." />}
        </div>
        <div className="space-y-2 border-t border-line px-5 py-4">
          {!empty && !order && <Button type="button" variant="ghost" block disabled={busy} onClick={onClear}>Clear cart</Button>}
          {cart?.validation === "HIGH_VALUE_APPROVAL_REQUIRED" && !order && (
            <Button type="button" variant="ghost" block disabled={busy} onClick={onApprove}>I approve an order above ₹2,000</Button>
          )}
          {order ? (
            <Button type="button" block onClick={onClose}>Done</Button>
          ) : preview && onConfirm ? (
            <Button type="button" block disabled={busy} onClick={onConfirm}>Confirm order</Button>
          ) : (
            <Button type="button" block disabled={busy || empty} onClick={onPreview}>Preview order</Button>
          )}
        </div>
      </aside>
    </div>
  );
}

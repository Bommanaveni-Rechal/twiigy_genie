"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { Button, Notice, Spinner } from "@/components/ui";
import { Order, Receipt, api, token } from "@/lib/api";
import { commerceMessage } from "@/lib/commerce";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;

function orderDate(order: Order): string {
  const stamp = order.history?.[0]?.at;
  if (!stamp) return "Date unavailable";
  return new Date(stamp).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function stepLabel(step: string): string {
  return step.replaceAll("_", " ");
}

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [receipts, setReceipts] = useState<Record<string, Receipt>>({});

  async function load() {
    setOrders(await api<Order[]>("/api/orders"));
    setError("");
  }

  useEffect(() => {
    if (!token()) { router.replace("/login"); return; }
    load().catch((err) => setError(commerceMessage(err instanceof Error ? err.message : "Request failed"))).finally(() => setLoading(false));
    const timer = setInterval(() => load().catch(() => {}), 4000);
    return () => clearInterval(timer);
  }, [router]);

  async function cancel(orderId: string) {
    setBusyId(orderId);
    try {
      await api(`/api/orders/${orderId}/cancel`, { method: "POST" });
      await load();
    } catch (err) {
      setError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="min-h-screen bg-ivory font-sans text-ink">
      <AppNav />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-3xl font-semibold">My Orders</h1>
        <p className="mt-2 text-sm text-muted">Keep track of your food orders.</p>
        {loading && <div className="mt-6"><Spinner label="Loading your orders." /></div>}
        {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
        {!loading && orders.length === 0 && <p className="mt-6 rounded-xl border border-line bg-white p-6 text-sm text-muted">No orders yet.</p>}
        <div className="mt-6 space-y-4">
          {orders.map((order) => {
            const current = STEPS.indexOf(order.status as typeof STEPS[number]);
            return (
              <article key={order.order_id} className="rounded-xl border border-line bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">Order {order.order_id}</p>
                    <h2 className="mt-1 font-display text-xl font-semibold">{order.restaurant.name}</h2>
                    <p className="mt-1 text-sm text-muted">{orderDate(order)}</p>
                  </div>
                  <p className="rounded-full bg-mint px-3 py-1 text-sm font-semibold text-forest">{stepLabel(order.status)}</p>
                </div>
                {order.status !== "CANCELLED" && (
                  <ol className="mt-5 grid gap-3 sm:grid-cols-5">
                    {STEPS.map((step, index) => {
                      const completed = current > index;
                      const active = current === index;
                      return (
                        <li key={step} className="flex items-start gap-2 sm:flex-col sm:items-center sm:text-center">
                          <span className={`mt-0.5 h-3 w-3 shrink-0 rounded-full sm:mt-0 ${
                            completed ? "bg-leaf" : active ? "bg-forest ring-4 ring-mint" : "bg-line"
                          }`} />
                          <span className={`text-xs font-medium ${completed || active ? "text-forest" : "text-muted"}`}>
                            {stepLabel(step)}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
                {order.status === "CANCELLED" && <p className="mt-3 text-sm text-danger">This order was cancelled.</p>}
                <ul className="mt-4 space-y-1 text-sm">
                  {order.items.map((item, index) => (
                    <li key={`${item.dish_id ?? item.name}-${index}`} className="flex justify-between gap-3">
                      <span>{item.quantity} × {item.name}</span>
                      {item.subtotal != null && <span>₹{item.subtotal}</span>}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-sm font-semibold">Total ₹{order.total}</p>
                <p className="mt-1 text-sm text-muted">Home delivery · Estimated {order.eta_minutes} min{order.delivery_address ? ` · ${order.delivery_address}` : ""}</p>
                <Button type="button" variant="ghost" className="mt-3" onClick={async () => {
                  const receipt = await api<Receipt>(`/api/orders/${order.order_id}/receipt`);
                  setReceipts((rows) => ({ ...rows, [order.order_id]: receipt }));
                }}>Show receipt</Button>
                {receipts[order.order_id] && (
                  <div className="mt-3 rounded-xl border border-line bg-ivory p-3 text-sm">
                    <p>Subtotal ₹{receipts[order.order_id].subtotal} · Delivery ₹{receipts[order.order_id].delivery_fee} · Tax ₹{receipts[order.order_id].taxes}</p>
                    <p>Payment: {receipts[order.order_id].payment.status.replaceAll("_", " ")}</p>
                    <p className="text-muted">{receipts[order.order_id].payment.note}</p>
                    {receipts[order.order_id].notifications.map((row) => (
                      <p key={row.channel} className="text-muted">{row.channel}: {row.status.replaceAll("_", " ")}</p>
                    ))}
                  </div>
                )}
                {["PLACED", "ACCEPTED"].includes(order.status) && (
                  <Button type="button" variant="ghost" className="mt-3" disabled={busyId === order.order_id} onClick={() => cancel(order.order_id)}>
                    {busyId === order.order_id ? "Cancelling…" : "Cancel order"}
                  </Button>
                )}
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}

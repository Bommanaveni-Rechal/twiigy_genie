"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { FoodCard } from "@/components/FoodCard";
import { Button, Notice, Spinner } from "@/components/ui";
import { OrderTracker } from "@/components/OrderTracker";
import { ReceiptModal } from "@/components/ReceiptModal";
import { Order, Receipt, api, token } from "@/lib/api";
import { DishCard, commerceMessage } from "@/lib/commerce";
import { orderStatusLabel } from "@/lib/tracking";

function orderDate(order: Order): string {
  const stamp = order.history?.[0]?.at;
  if (!stamp) return "Date unavailable";
  return new Date(stamp).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function topCravings(dishes: DishCard[]): DishCard[] {
  const seen = new Set<string>();
  const picked: DishCard[] = [];
  for (const dish of dishes) {
    const key = dish.name.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(dish);
    if (picked.length === 2) break;
  }
  return picked.length > 0 ? picked : dishes.slice(0, 2);
}

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [cravings, setCravings] = useState<DishCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [addingId, setAddingId] = useState("");
  const [receipts, setReceipts] = useState<Record<string, Receipt>>({});
  const [openReceipt, setOpenReceipt] = useState<Receipt | null>(null);
  const [receiptBusy, setReceiptBusy] = useState("");
  const [ready, setReady] = useState(false);

  async function load() {
    setOrders(await api<Order[]>("/api/orders"));
    setError("");
  }

  async function loadCravings() {
    const hint = await api<{ dishes?: DishCard[] }>("/api/suggestions");
    setCravings(hint.dishes ?? []);
  }

  useEffect(() => {
    if (!token()) { router.replace("/login"); return; }
    setReady(true);
    Promise.all([load(), loadCravings()]).catch((err) => {
      if (err instanceof Error && err.message === "UNAUTHENTICATED") router.replace("/login");
      else setError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
    }).finally(() => setLoading(false));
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

  async function addCraving(dish: DishCard) {
    if (addingId) return;
    setAddingId(dish.id);
    setError("");
    setNotice("");
    try {
      await api("/api/cart/items", { method: "POST", json: { dish_id: dish.id, quantity: 1 } });
      setNotice(`${dish.name} added to your cart.`);
    } catch (err) {
      setError(commerceMessage(err instanceof Error ? err.message : "Could not add that dish."));
    }
    setAddingId("");
  }

  const suggestions = topCravings(cravings);

  if (!ready) return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Checking your account." /></main>;

  return (
    <div className="min-h-screen bg-ivory font-sans text-ink">
      <AppNav />
      <main className="page-shell pt-4 pb-24 lg:pt-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-forest sm:text-3xl">My Orders</h1>
          <p className="mt-2 text-sm text-muted">Track each order from placed to delivered.</p>
        </div>

        {loading && <div className="mt-6"><Spinner label="Loading your orders." /></div>}
        {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
        {notice && <p className="mt-4 text-sm text-forest">{notice}</p>}
        {!loading && orders.length === 0 && (
          <div className="mt-6 rounded-xl border border-line bg-white p-6 text-center">
            <p className="text-sm text-muted">No orders yet.</p>
          </div>
        )}
        <div className="mt-6 space-y-4">
          {orders.map((order) => {
            return (
              <article key={order.order_id} className="rounded-2xl border border-line bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="break-all text-xs font-semibold uppercase tracking-wide text-muted">Order {order.order_id}</p>
                    <h2 className="mt-1 font-display text-xl font-semibold">{order.restaurant.name}</h2>
                    <p className="mt-1 text-sm text-muted">{orderDate(order)}</p>
                  </div>
                  <p className="rounded-full bg-mint px-3 py-1 text-sm font-semibold text-forest">{orderStatusLabel(order.status)}</p>
                </div>
                <div className="mt-5">
                  <OrderTracker status={order.status} showCurrent={false} plain />
                </div>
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
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="ghost" disabled={receiptBusy === order.order_id} onClick={async () => {
                    setReceiptBusy(order.order_id);
                    try {
                      const cached = receipts[order.order_id];
                      const receipt = cached ?? await api<Receipt>(`/api/orders/${order.order_id}/receipt`);
                      setReceipts((rows) => ({ ...rows, [order.order_id]: receipt }));
                      setOpenReceipt(receipt);
                    } catch (err) {
                      setError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
                    } finally {
                      setReceiptBusy("");
                    }
                  }}>{receiptBusy === order.order_id ? "Opening receipt…" : "Show receipt"}</Button>
                  {["PLACED", "ACCEPTED"].includes(order.status) && (
                    <Button type="button" variant="ghost" disabled={busyId === order.order_id} onClick={() => cancel(order.order_id)}>
                      {busyId === order.order_id ? "Cancelling…" : "Cancel order"}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <section className="mt-8">
          <h2 className="font-display text-xl font-semibold">Your next craving</h2>
          <p className="mt-1 text-sm text-muted">Your top suggestions from diet, city, and what fits right now.</p>
          {suggestions.length > 0 ? (
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {suggestions.map((dish) => (
                <FoodCard
                  key={dish.id}
                  dish={dish}
                  adding={addingId === dish.id}
                  onOpen={() => router.push("/discover")}
                  onAdd={() => addCraving(dish)}
                />
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-xl border border-line bg-white p-4 text-sm text-muted">
              Your next craving will show here from your saved preferences.
            </p>
          )}
        </section>
      </main>
      {openReceipt && <ReceiptModal receipt={openReceipt} onClose={() => setOpenReceipt(null)} />}
    </div>
  );
}

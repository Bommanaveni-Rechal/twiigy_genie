"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { requestAddressPrompt } from "@/components/AddressGate";
import { AppNav } from "@/components/AppNav";
import { GenieStill, orderGenieMotion, orderGeniePose } from "@/components/GenieStill";
import { GroupCart, GroupMember } from "@/components/GroupFoodPicker";
import { OrderTracker } from "@/components/OrderTracker";
import { Button, Notice, Spinner } from "@/components/ui";
import { Order, Preview, api, token } from "@/lib/api";
import { commerceMessage } from "@/lib/commerce";
import { setActiveGroup } from "@/lib/groupSession";

function membersFromGroup(group: GroupCart): GroupMember[] {
  if (group.members?.length) return group.members.filter((row) => row.items.length > 0 || row.host);
  const byName = new Map<string, GroupMember>();
  for (const item of group.items) {
    const key = item.user_id || item.added_by;
    const row = byName.get(key) ?? { user_id: key, name: item.added_by, address: "", host: false, total: 0, items: [] };
    row.items.push(item);
    row.total += item.price * item.quantity;
    byName.set(key, row);
  }
  return [...byName.values()];
}

export default function GroupCartPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const [group, setGroup] = useState<GroupCart | null>(null);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function loadGroup() {
    const next = await api<GroupCart>("/api/groups/" + params.code);
    setGroup(next);
    setActiveGroup(next.code);
    setOpenIds((current) => {
      if (Object.keys(current).length) return current;
      const first = membersFromGroup(next)[0];
      return first ? { [first.user_id]: true } : {};
    });
    return next;
  }

  useEffect(() => {
    if (!token()) { router.replace("/login?next=" + encodeURIComponent("/group/" + params.code + "/cart")); return; }
    loadGroup().catch((err) => setError(commerceMessage(err instanceof Error ? err.message : "Group not found."))).finally(() => setLoading(false));
  }, [params.code, router]);

  useEffect(() => {
    if (!order || ["DELIVERED", "CANCELLED"].includes(order.status)) return;
    const timer = window.setInterval(() => {
      api<Order>(`/api/orders/${order.order_id}`).then(setOrder).catch(() => {});
    }, 4000);
    return () => window.clearInterval(timer);
  }, [order]);

  async function previewOrder(approve = false) {
    if (!group) return;
    setBusy(true);
    setError("");
    try {
      if (group.status !== "CHECKED_OUT") {
        await api(`/api/groups/${group.code}/checkout`, { method: "POST" });
        await loadGroup();
      }
      setPreview(await api<Preview>("/api/orders/preview", { method: "POST", json: { approve_high_value: approve } }));
    } catch (err) {
      const code = err instanceof Error ? err.message : "Could not preview this order.";
      if (code === "ADDRESS_REQUIRED") {
        requestAddressPrompt();
        setError("Add a delivery location before previewing an order.");
      } else setError(commerceMessage(code));
    }
    setBusy(false);
  }

  async function confirmOrder() {
    if (!preview) return;
    setBusy(true);
    setError("");
    try {
      setOrder(await api<Order>("/api/orders", { method: "POST", json: { confirmation_id: preview.confirmation_id } }));
      setPreview(null);
    } catch (err) {
      const code = err instanceof Error ? err.message : "Could not place this order.";
      if (code === "ADDRESS_REQUIRED") requestAddressPrompt();
      setError(commerceMessage(code));
    }
    setBusy(false);
  }

  if (loading) return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Loading combined cart." /></main>;

  const members = group ? membersFromGroup(group) : [];

  return (
    <div className="min-h-screen bg-ivory font-sans text-ink">
      <AppNav />
      <main className="page-shell-narrow space-y-5 py-6 pb-28 sm:py-8">
        <div className="flex items-start gap-3">
          <GenieStill pose="plate" className="h-[clamp(3.25rem,8vw,4rem)] w-[clamp(3.25rem,8vw,4rem)] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold text-forest sm:text-3xl">Combined cart</h1>
            <p className="mt-1 text-sm text-muted">
              {group ? `Group ${group.code}${group.restaurant ? ` · ${group.restaurant}` : ""}` : "Review what each friend added."}
            </p>
          </div>
        </div>

        {error && <Notice tone="error">{error}</Notice>}
        {!group && <Notice tone="error">{error || "Group not found or expired."}</Notice>}

        {group && members.length === 0 && (
          <section className="card p-5 text-sm text-muted">No items yet. Add food from the group order page.</section>
        )}

        {group && members.map((member) => {
          const open = Boolean(openIds[member.user_id]);
          const count = member.items.reduce((sum, item) => sum + item.quantity, 0);
          return (
            <section key={member.user_id} className="card overflow-hidden">
              <button
                type="button"
                className="flex w-full items-start justify-between gap-3 px-4 py-4 text-left sm:px-5"
                onClick={() => setOpenIds((current) => ({ ...current, [member.user_id]: !open }))}
                aria-expanded={open}
              >
                <div className="min-w-0">
                  <p className="truncate font-display text-lg font-semibold text-ink">
                    {member.name}{member.host ? " · Host" : ""}
                  </p>
                  <p className="mt-1 truncate text-xs text-muted">{member.address || "Address not added"}</p>
                  <p className="mt-2 text-sm text-muted">{count} item{count === 1 ? "" : "s"} · ₹{member.total}</p>
                </div>
                <span className="mt-1 shrink-0 text-lg text-forest" aria-hidden="true">{open ? "▴" : "▾"}</span>
              </button>
              {open && (
                <ul className="space-y-2 border-t border-line px-4 py-3 sm:px-5">
                  {member.items.length === 0 && <li className="text-sm text-muted">No items added yet.</li>}
                  {member.items.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block font-medium text-ink">{item.quantity} × {item.name}</span>
                        <span className="text-xs text-muted">₹{item.price} each</span>
                      </span>
                      <span className="shrink-0 font-semibold">₹{item.price * item.quantity}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}

        {group && (
          <section className="card space-y-3 p-5">
            <p className="flex justify-between text-sm"><span className="text-muted">Friends</span><span>{members.length}</span></p>
            <p className="flex justify-between font-semibold"><span>Combined total</span><span>₹{group.total}</span></p>
            {preview && !order && (
              <div className="rounded-xl border border-line bg-ivory p-4 text-sm">
                <p className="font-semibold">Order preview</p>
                <p className="mt-2">Total ₹{preview.total} · about {preview.eta_minutes} min</p>
                <p className="mt-1 text-muted">{preview.delivery_address}</p>
                <p className="mt-2 text-muted">Review this preview, then confirm to place the order.</p>
              </div>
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
            {group.host && !order && (
              preview ? (
                <Button type="button" block disabled={busy} onClick={confirmOrder}>Confirm order</Button>
              ) : (
                <>
                  <Button type="button" block disabled={busy || group.items.length === 0} onClick={() => previewOrder(false)}>
                    {busy ? "Preparing preview…" : "Preview order"}
                  </Button>
                  {error.includes("2,000") && (
                    <Button type="button" variant="ghost" block disabled={busy} onClick={() => previewOrder(true)}>
                      I approve an order above ₹2,000
                    </Button>
                  )}
                </>
              )
            )}
            {!group.host && !order && (
              <p className="text-sm text-muted">The host reviews this combined cart and places the order.</p>
            )}
            {order && <Button type="button" block onClick={() => router.push("/orders")}>View in My Orders</Button>}
          </section>
        )}
      </main>
    </div>
  );
}

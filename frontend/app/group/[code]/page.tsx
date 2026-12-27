"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { Button, Notice, Spinner } from "@/components/ui";
import { api, token } from "@/lib/api";

type Group = {
  code: string; host: boolean; restaurant: string | null; restaurant_id: string | null; share_path: string; expires_in_minutes: number; total: number;
  items: { id: number; name: string; quantity: number; added_by: string; dish_id: string; mine: boolean; price: number }[];
};
type Dish = { id: string; name: string; price: number; safe_for_you: boolean };
type Hit = { id: string; dishes: Dish[] };
type Menu = { dishes: Dish[] };

export default function GroupPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const [group, setGroup] = useState<Group | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [dishId, setDishId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  async function loadDishes(next: Group) {
    if (next.restaurant_id) {
      const menu = await api<Menu>(`/api/restaurants/${next.restaurant_id}/menu`);
      const safe = menu.dishes.filter((dish) => dish.safe_for_you);
      setDishes(safe);
      setDishId((current) => safe.some((dish) => dish.id === current) ? current : safe[0]?.id ?? "");
      return;
    }
    const rows = await api<Hit[]>("/api/restaurants");
    const safe = rows.flatMap((row) => row.dishes).filter((dish) => dish.safe_for_you);
    setDishes(safe);
    setDishId((current) => safe.some((dish) => dish.id === current) ? current : safe[0]?.id ?? "");
  }

  async function refresh() {
    const next = await api<Group>("/api/groups/" + params.code);
    setGroup(next);
    await loadDishes(next);
  }

  useEffect(() => {
    if (!token()) { router.replace("/login?next=" + encodeURIComponent("/group/" + params.code)); return; }
    refresh().catch((err) => setError(err instanceof Error ? err.message : "Group not found.")).finally(() => setLoading(false));
  }, [params.code, router]);

  if (loading) return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Loading group order." /></main>;
  if (!group) return <main className="p-4">Group not found or expired. <Link href="/group">Back</Link></main>;
  const share = typeof window === "undefined" ? group.share_path : window.location.origin + group.share_path;

  return (
    <div className="min-h-screen bg-ivory">
      <AppNav />
      <main className="mx-auto max-w-lg space-y-4 px-4 py-8">
        <h1 className="font-display text-3xl font-semibold">Group {group.code}</h1>
        <p className="text-sm text-muted">Each person can add or remove dishes that fit their own profile. Expires in {group.expires_in_minutes} min.</p>
        <div className="flex gap-2">
          <input className="input" readOnly value={share} />
          <Button variant="ghost" onClick={async () => {
            await navigator.clipboard.writeText(share);
            setCopied(true);
          }}>{copied ? "Copied" : "Copy link"}</Button>
        </div>
        {group.restaurant && <p className="text-sm">Restaurant: {group.restaurant}</p>}
        {error && <Notice tone="error">{error}</Notice>}
        <ul className="space-y-2 rounded-xl border border-line bg-white p-3 text-sm">
          {group.items.length === 0 && <li className="text-muted">No items yet.</li>}
          {group.items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2">
              <span>{item.quantity} × {item.name} · {item.added_by} · ₹{item.price * item.quantity}</span>
              {(item.mine || group.host) && <button className="text-forest" onClick={async () => {
                try {
                  const next = await api<Group>(`/api/groups/${group.code}/items/${item.id}`, { method: "DELETE" });
                  setGroup(next);
                  await loadDishes(next);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not remove that item.");
                }
              }}>Remove</button>}
            </li>
          ))}
        </ul>
        <p className="font-semibold">Combined total ₹{group.total}</p>
        <div className="flex gap-2">
          <select className="input" value={dishId} onChange={(event) => setDishId(event.target.value)}>
            {dishes.map((dish) => <option key={dish.id} value={dish.id}>{dish.name} · ₹{dish.price}</option>)}
          </select>
          <Button variant="ghost" disabled={!dishId} onClick={async () => {
            try {
              const next = await api<Group>(`/api/groups/${group.code}/items`, { method: "POST", json: { dish_id: dishId, quantity: 1 } });
              setGroup(next);
              await loadDishes(next);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not add that dish.");
            }
          }}>Add</Button>
        </div>
        {group.host && <Button onClick={async () => {
          try {
            await api(`/api/groups/${group.code}/checkout`, { method: "POST" });
            router.push("/");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Checkout failed.");
          }
        }}>Review combined cart</Button>}
        <button className="text-sm text-forest underline" onClick={() => refresh().catch(() => {})}>Refresh</button>
      </main>
    </div>
  );
}

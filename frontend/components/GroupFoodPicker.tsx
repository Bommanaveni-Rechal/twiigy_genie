"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { requestAddressPrompt } from "@/components/AddressGate";
import { DiscoverFiltersBar } from "@/components/DiscoverFilters";
import { DishDetail } from "@/components/DishDetail";
import { FoodCard } from "@/components/FoodCard";
import { Button, Notice } from "@/components/ui";
import { Me, api } from "@/lib/api";
import {
  DiscoverFilters, DishCard, EMPTY_FILTERS, activeFilterLabels, commerceMessage, flattenDishes, searchDiscover,
} from "@/lib/commerce";

export type GroupItem = {
  id: number; name: string; quantity: number; added_by: string; dish_id: string; mine: boolean; price: number; user_id?: string;
};

export type GroupMember = {
  user_id: string; name: string; address: string; host: boolean; total: number; items: GroupItem[];
};

export type GroupCart = {
  code: string; host: boolean; status?: string; restaurant: string | null; restaurant_id: string | null; share_path: string; expires_in_minutes: number; total: number;
  items: GroupItem[];
  members?: GroupMember[];
};

export function GroupFoodPicker({
  code, onGroup,
}: {
  code: string;
  onGroup?: (group: GroupCart) => void;
}) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [group, setGroup] = useState<GroupCart | null>(null);
  const [draftQuery, setDraftQuery] = useState("");
  const [query, setQuery] = useState("");
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [filters, setFilters] = useState<DiscoverFilters>(EMPTY_FILTERS);
  const [dishes, setDishes] = useState<DishCard[]>([]);
  const [suggested, setSuggested] = useState<DishCard[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [addingId, setAddingId] = useState("");
  const [selected, setSelected] = useState<DishCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const priceMax = me?.default_budget && me.default_budget > 100 ? me.default_budget : 800;
  const chips = activeFilterLabels(filters, cuisines, query);

  function applyGroup(next: GroupCart) {
    setGroup(next);
    onGroup?.(next);
  }

  async function refreshGroup() {
    applyGroup(await api<GroupCart>("/api/groups/" + code));
  }

  useEffect(() => {
    api<Me>("/api/me").then(setMe).catch(() => {});
    api<{ dishes?: DishCard[] }>("/api/suggestions").then((hint) => {
      if (hint.dishes) setSuggested(hint.dishes);
    }).catch(() => {});
    refreshGroup().catch((err) => setError(commerceMessage(err instanceof Error ? err.message : "Could not load this group.")));
    function onVoiceCart() { refreshGroup().catch(() => {}); }
    window.addEventListener("twiggy-voice-cart", onVoiceCart);
    return () => window.removeEventListener("twiggy-voice-cart", onVoiceCart);
  }, [code]);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(draftQuery.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [draftQuery]);

  useEffect(() => {
    let cancelled = false;
    setSearching(true);
    searchDiscover(filters, cuisines, query).then((rows) => {
      if (!cancelled) setDishes(flattenDishes(rows.filter((row) => row.is_open)));
    }).catch((err) => {
      if (!cancelled) setError(commerceMessage(err instanceof Error ? err.message : "Could not load dishes."));
    }).finally(() => { if (!cancelled) setSearching(false); });
    return () => { cancelled = true; };
  }, [filters, cuisines, query]);

  async function addDish(dish: DishCard) {
    if (addingId) return;
    setAddingId(dish.id);
    setError("");
    setNotice("");
    try {
      applyGroup(await api<GroupCart>(`/api/groups/${code}/items`, { method: "POST", json: { dish_id: dish.id, quantity: 1 } }));
      setNotice(`${dish.name} added to the group order.`);
      setSelected(null);
    } catch (err) {
      setError(commerceMessage(err instanceof Error ? err.message : "Could not add that dish."));
    }
    setAddingId("");
  }

  function applySearch(event: FormEvent) {
    event.preventDefault();
    setQuery(draftQuery.trim());
  }

  return (
    <div className="space-y-5 pb-20">
      {error && <Notice tone="error">{error}</Notice>}
      {notice && <p className="text-sm text-forest">{notice}</p>}

      <form className="flex items-center gap-2" onSubmit={applySearch}>
        <label className="relative block min-w-0 flex-1">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          </span>
          <input
            className="h-12 w-full rounded-xl border border-line bg-white py-3 pl-11 pr-16 text-sm outline-none focus:border-forest"
            placeholder="Search dishes, restaurants or cuisines..."
            value={draftQuery}
            onChange={(event) => setDraftQuery(event.target.value)}
            aria-label="Search dishes, restaurants or cuisines"
          />
        </label>
        <button
          type="button"
          className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl border ${filtersOpen || chips.length > 0 ? "border-forest bg-[#e7f6d8] text-forest" : "border-line bg-white text-ink hover:border-forest"}`}
          onClick={() => setFiltersOpen((open) => !open)}
          aria-label="Open filters"
          aria-expanded={filtersOpen}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
        </button>
      </form>
      {filtersOpen && (
        <div className="card p-4">
          <DiscoverFiltersBar filters={filters} cuisines={cuisines} priceMax={priceMax} onFilters={setFilters} onCuisines={setCuisines} />
        </div>
      )}
      {searching && <p className="text-sm text-muted" role="status">Searching dishes.</p>}

      <section>
        <h2 className="font-display text-xl font-semibold">Your next craving</h2>
        <p className="mt-1 text-sm text-muted">Based on your diet, city, and what fits right now.</p>
        {suggested.length > 0 ? (
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {suggested.slice(0, 4).map((dish) => (
              <FoodCard key={dish.id} dish={dish} adding={addingId === dish.id} onOpen={() => setSelected(dish)} onAdd={() => addDish(dish)} />
            ))}
          </div>
        ) : (
          <p className="mt-3 rounded-xl border border-line bg-white p-4 text-sm text-muted">
            Your next craving will show here from your saved preferences.
          </p>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">Dishes</h2>
          <p className="text-sm text-muted">{dishes.length} dishes</p>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {dishes.slice(0, 24).map((dish) => (
            <FoodCard key={dish.id + dish.restaurant_id} dish={dish} adding={addingId === dish.id} onOpen={() => setSelected(dish)} onAdd={() => addDish(dish)} />
          ))}
        </div>
      </section>

      {group && (
        <section id="group-cart" className="card space-y-3 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold">Group cart · {group.code}</h2>
            <Button type="button" variant="ghost" className="h-9 px-3" onClick={() => refreshGroup().catch(() => {})}>Refresh</Button>
          </div>
          {group.restaurant && <p className="text-sm">Restaurant: {group.restaurant}</p>}
          <ul className="space-y-2 text-sm">
            {group.items.length === 0 && <li className="text-muted">No items yet. Add food from the list above.</li>}
            {group.items.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-2 rounded-xl border border-line px-3 py-2">
                <span className="min-w-0 break-words">{item.quantity} × {item.name} · {item.added_by} · ₹{item.price * item.quantity}</span>
                {(item.mine || group.host) && (
                  <button
                    type="button"
                    className="text-sm font-medium text-danger"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        applyGroup(await api<GroupCart>(`/api/groups/${group.code}/items/${item.id}`, { method: "DELETE" }));
                      } catch (err) {
                        setError(commerceMessage(err instanceof Error ? err.message : "Could not remove that item."));
                      }
                      setBusy(false);
                    }}
                  >
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="font-semibold">Combined total ₹{group.total}</p>
          {group.host && (
            <Button
              type="button"
              block
              disabled={busy || group.items.length === 0}
              onClick={() => {
                if (!me?.address?.trim()) {
                  requestAddressPrompt();
                  setError("Add a delivery location before reviewing the combined cart.");
                  return;
                }
                router.push(`/group/${group.code}/cart`);
              }}
            >
              Review combined cart
            </Button>
          )}
        </section>
      )}

      <DishDetail dish={selected} adding={addingId === selected?.id} onClose={() => setSelected(null)} onAdd={() => selected && addDish(selected)} />
    </div>
  );
}

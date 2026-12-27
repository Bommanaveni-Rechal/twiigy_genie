"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { CartPanel } from "@/components/CartPanel";
import { CuisineCard } from "@/components/CuisineCard";
import { DiscoverFiltersBar } from "@/components/DiscoverFilters";
import { DishDetail } from "@/components/DishDetail";
import { FoodCard } from "@/components/FoodCard";
import { Button, Notice, Spinner } from "@/components/ui";
import { Cart, Me, Preview, api, token } from "@/lib/api";
import {
  CUISINES, DiscoverFilters, DishCard, EMPTY_FILTERS, activeFilterLabels, commerceMessage, flattenDishes, searchDiscover,
} from "@/lib/commerce";

export default function DiscoverPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [draftQuery, setDraftQuery] = useState("");
  const [query, setQuery] = useState("");
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [filters, setFilters] = useState<DiscoverFilters>(EMPTY_FILTERS);
  const [dishes, setDishes] = useState<DishCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState("");
  const [notice, setNotice] = useState("");
  const [addingId, setAddingId] = useState("");
  const [selected, setSelected] = useState<DishCard | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [suggestion, setSuggestion] = useState("");
  const [suggestedDishes, setSuggestedDishes] = useState<DishCard[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const cartCount = useMemo(() => cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0, [cart]);
  const priceMax = me?.default_budget && me.default_budget > 100 ? me.default_budget : 800;
  const chips = activeFilterLabels(filters, cuisines, query);

  async function refreshCart() {
    setCart(await api<Cart>("/api/cart"));
  }

  useEffect(() => {
    if (!token()) { router.replace("/login"); return; }
    Promise.all([
      api<Me>("/api/me"),
      api<Cart>("/api/cart"),
      api<{ meal: string; weather: { summary: string }; dishes?: DishCard[] }>("/api/suggestions").catch(() => null),
    ]).then(([profile, currentCart, hint]) => {
      setMe(profile);
      setCart(currentCart);
      if (hint) setSuggestion(`${hint.weather.summary} It is ${hint.meal} time.`);
      if (hint?.dishes) setSuggestedDishes(hint.dishes);
      setReady(true);
    }).catch(() => router.replace("/login"));
  }, [router]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setSearching(true);
    setError("");
    searchDiscover(filters, cuisines, query).then((rows) => {
      if (cancelled) return;
      setDishes(flattenDishes(rows.filter((row) => row.is_open)));
    }).catch((err) => {
      if (cancelled) return;
      setDishes([]);
      setError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
    }).finally(() => {
      if (!cancelled) {
        setLoading(false);
        setSearching(false);
      }
    });
    return () => { cancelled = true; };
  }, [ready, filters, cuisines, query]);

  function applySearch(event: FormEvent) {
    event.preventDefault();
    setQuery(draftQuery.trim());
  }

  function clearSearch() {
    setDraftQuery("");
    setQuery("");
  }

  function toggleCuisine(name: string) {
    setCuisines((current) => current.includes(name) ? current.filter((item) => item !== name) : [...current, name]);
  }

  function clearAll() {
    setDraftQuery("");
    setQuery("");
    setCuisines([]);
    setFilters(EMPTY_FILTERS);
  }

  async function addDish(dish: DishCard) {
    if (addingId) return;
    setAddingId(dish.id);
    setCartError("");
    setNotice("");
    try {
      const updated = await api<Cart>("/api/cart/items", { method: "POST", json: { dish_id: dish.id, quantity: 1 } });
      setCart(updated);
      setPreview(null);
      setNotice(`${dish.name} added to your cart.`);
      setCartOpen(true);
    } catch (err) {
      setCartError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
      setCartOpen(true);
    } finally {
      setAddingId("");
    }
  }

  async function changeQty(dishId: string, quantity: number) {
    setCartBusy(true);
    setCartError("");
    try {
      const updated = quantity <= 0
        ? await api<Cart>("/api/cart/items/" + dishId, { method: "DELETE" })
        : await api<Cart>("/api/cart/items/" + dishId, { method: "PATCH", json: { dish_id: dishId, quantity } });
      setCart(updated);
      setPreview(null);
    } catch (err) {
      setCartError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
      await refreshCart().catch(() => {});
    } finally {
      setCartBusy(false);
    }
  }

  async function previewOrder(approve = false) {
    setCartBusy(true);
    setCartError("");
    try {
      setPreview(await api<Preview>("/api/orders/preview", { method: "POST", json: { approve_high_value: approve } }));
      await refreshCart();
    } catch (err) {
      setPreview(null);
      setCartError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
      await refreshCart().catch(() => {});
    } finally {
      setCartBusy(false);
    }
  }

  if (!ready) return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Loading Discover." /></main>;

  return (
    <div className="min-h-screen overflow-x-hidden bg-ivory font-sans text-ink">
      <AppNav cartCount={cartCount} onCart={() => setCartOpen(true)} />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Discover something delicious.</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted sm:text-base">Explore meals that match your taste, mood and budget.</p>
        {me && <p className="mt-3 text-sm text-muted">{me.city} · {me.diet} · budget ₹{me.default_budget ?? "none"}</p>}
        {suggestion && <p className="mt-1 text-sm text-muted">{suggestion}</p>}
        {suggestedDishes.length > 0 && !query && cuisines.length === 0 && (
          <section className="mt-6">
            <h2 className="font-display text-xl font-semibold">Suggested for right now</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {suggestedDishes.slice(0, 3).map((dish) => (
                <FoodCard key={dish.id} dish={dish} adding={addingId === dish.id} onOpen={() => setSelected(dish)} onAdd={() => addDish(dish)} />
              ))}
            </div>
          </section>
        )}

        <form className="mt-6" onSubmit={applySearch}>
          <label className="relative block">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            </span>
            <input
              className="h-12 w-full rounded-xl border border-line bg-white py-3 pl-11 pr-28 text-sm outline-none focus:border-forest"
              placeholder="Search dishes, restaurants or cuisines..."
              value={draftQuery}
              onChange={(event) => setDraftQuery(event.target.value)}
            />
            <span className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
              {draftQuery && (
                <button type="button" className="h-8 rounded-lg px-2 text-sm font-medium text-muted hover:text-ink" onClick={clearSearch}>Clear</button>
              )}
              <Button type="submit" className="h-8 px-3">Search</Button>
            </span>
          </label>
          {searching && <p className="mt-2 text-sm text-muted" role="status">Searching dishes.</p>}
        </form>

        <section className="mt-8">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold">Explore cuisines</h2>
              <p className="mt-1 text-sm text-muted">Choose one or more cuisines from restaurants in your city.</p>
            </div>
            {cuisines.length > 0 && (
              <button type="button" className="text-sm font-medium text-forest" onClick={() => setCuisines([])}>Show all</button>
            )}
          </div>
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0">
            {CUISINES.map((item) => (
              <CuisineCard key={item} name={item} selected={cuisines.includes(item)} onClick={() => toggleCuisine(item)} />
            ))}
          </div>
        </section>

        <section className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" className="h-10 lg:hidden" onClick={() => setFiltersOpen(true)}>Filters</Button>
              {chips.map((label) => (
                <span key={label} className="rounded-full bg-mint px-3 py-1 text-xs font-medium text-forest">{label}</span>
              ))}
            </div>
            {chips.length > 0 && (
              <button type="button" className="text-sm font-medium text-forest" onClick={clearAll}>Clear all</button>
            )}
          </div>
          <div className="mt-4 hidden rounded-xl border border-line bg-white p-4 lg:block">
            <DiscoverFiltersBar filters={filters} cuisines={cuisines} priceMax={priceMax} onFilters={setFilters} onCuisines={setCuisines} />
          </div>
        </section>

        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">{query || cuisines.length ? "Search results" : "Popular dishes"}</h2>
            <p className="text-sm text-muted">{loading ? "" : `${dishes.length} dishes`}</p>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          {loading ? <Spinner label="Loading dishes from your city." /> : dishes.length === 0 ? (
            <p className="rounded-xl border border-line bg-white p-6 text-sm text-muted">
              {query ? "No dishes found for that search." : "No restaurants found for these filters."}
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {dishes.map((dish) => (
                <FoodCard
                  key={dish.id}
                  dish={dish}
                  adding={addingId === dish.id}
                  onOpen={() => setSelected(dish)}
                  onAdd={() => addDish(dish)}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {filtersOpen && (
        <div className="fixed inset-0 z-30 flex items-end bg-ink/30 lg:hidden">
          <button type="button" className="absolute inset-0" aria-label="Close filters" onClick={() => setFiltersOpen(false)} />
          <section className="relative z-10 max-h-[85vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Filters</h2>
              <button type="button" className="text-sm font-medium text-forest" onClick={() => setFiltersOpen(false)}>Done</button>
            </div>
            <DiscoverFiltersBar filters={filters} cuisines={cuisines} priceMax={priceMax} onFilters={setFilters} onCuisines={setCuisines} />
            <div className="mt-4 flex gap-2">
              <Button type="button" variant="ghost" block onClick={clearAll}>Clear all</Button>
              <Button type="button" block onClick={() => setFiltersOpen(false)}>Show dishes</Button>
            </div>
          </section>
        </div>
      )}

      <DishDetail dish={selected} adding={addingId === selected?.id} onClose={() => setSelected(null)} onAdd={() => selected && addDish(selected)} />
      <CartPanel
        open={cartOpen}
        cart={cart}
        preview={preview}
        busy={cartBusy}
        error={cartError}
        notice={notice}
        onClose={() => setCartOpen(false)}
        onQty={changeQty}
        onRemove={(dishId) => changeQty(dishId, 0)}
        onClear={async () => {
          setCartBusy(true);
          try {
            setCart(await api<Cart>("/api/cart", { method: "DELETE" }));
            setPreview(null);
            setNotice("");
          } catch (err) {
            setCartError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
          } finally {
            setCartBusy(false);
          }
        }}
        onPreview={() => previewOrder(false)}
        onApprove={() => previewOrder(true)}
      />
    </div>
  );
}

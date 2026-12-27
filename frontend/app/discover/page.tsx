"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { requestAddressPrompt } from "@/components/AddressGate";
import { AppNav } from "@/components/AppNav";
import { CartPanel } from "@/components/CartPanel";
import { GenieStill } from "@/components/GenieStill";
import { SparkleWriteIn } from "@/components/SparkleWriteIn";
import { DiscoverFiltersBar } from "@/components/DiscoverFilters";
import { DishDetail } from "@/components/DishDetail";
import { FoodCard } from "@/components/FoodCard";
import { BudgetToast, Button, Notice, Spinner } from "@/components/ui";
import { Cart, Me, Order, Preview, api, token } from "@/lib/api";
import {
  DiscoverFilters, DishCard, EMPTY_FILTERS, activeFilterLabels, commerceMessage, flattenDishes, searchDiscover,
} from "@/lib/commerce";
import { clearActiveGroup, setActiveGroup } from "@/lib/groupSession";

function mealLabel(meal: string) {
  if (meal === "evening snacks") return "It's snack time";
  if (meal === "late night") return "It's late night";
  return `It's ${meal} time`;
}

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
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [hooks, setHooks] = useState<string[]>([]);
  const [cravings, setCravings] = useState<string[]>([]);
  const [closer, setCloser] = useState("Let's find something delicious.");
  const [copyIndex, setCopyIndex] = useState(0);
  const [meal, setMeal] = useState("");
  const [temperature, setTemperature] = useState<number | null>(null);
  const [suggestedDishes, setSuggestedDishes] = useState<DishCard[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [budgetToast, setBudgetToast] = useState(false);
  const [groupCode, setGroupCode] = useState("");
  const [groupCount, setGroupCount] = useState(0);

  const cartCount = useMemo(() => groupCode ? groupCount : cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0, [cart, groupCode, groupCount]);
  const priceMax = me?.default_budget && me.default_budget > 100 ? me.default_budget : 800;
  const chips = activeFilterLabels(filters, cuisines, query);
  const greetingPhrases = [
    hooks[copyIndex % Math.max(hooks.length, 1)] || "What are you craving today?",
    meal ? `${mealLabel(meal)}!` : "It's dinner time!",
    cravings[copyIndex % Math.max(cravings.length, 1)] || closer,
  ];

  async function refreshCart() {
    setCart(await api<Cart>("/api/cart"));
  }

  async function refreshGroup(code = groupCode) {
    if (!code) return;
    const group = await api<{ items: { quantity: number }[] }>("/api/groups/" + code);
    setGroupCount(group.items.reduce((sum, item) => sum + item.quantity, 0));
  }

  useEffect(() => {
    if (!token()) { router.replace("/login"); return; }
    const fromUrl = new URLSearchParams(window.location.search).get("group");
    const activeGroup = (fromUrl || "").toUpperCase();
    if (activeGroup) {
      setActiveGroup(activeGroup);
      setGroupCode(activeGroup);
    }
    Promise.all([
      api<Me>("/api/me"),
      api<Cart>("/api/cart"),
      api<{ meal: string; weather: { summary: string; temperature_c?: number }; dishes?: DishCard[] }>("/api/suggestions").catch(() => null),
    ]).then(([profile, currentCart, hint]) => {
      setMe(profile);
      setCart(currentCart);
      if (hint?.dishes) setSuggestedDishes(hint.dishes);
      setMeal(hint?.meal || "");
      setTemperature(typeof hint?.weather.temperature_c === "number" ? hint.weather.temperature_c : null);
      setHooks([
        `Hunger called, ${profile.name.split(" ")[0]}. It wants company.`,
        `${profile.city} is hungry. You first.`,
        "Skip the what's-for-dinner debate.",
        "Your stomach just sent a reminder.",
        "One tap closer to a happy plate.",
      ]);
      setCravings([
        "What are you craving today?",
        "Something spicy, something cozy, or both?",
        "Tell us the craving. We'll find the plate.",
        "Go on, pick a craving.",
        `A ${profile.diet} craving sounds right.`,
      ]);
      setReady(true);
      if (activeGroup) refreshGroup(activeGroup).catch(() => {});
      api<{ hooks?: string[]; cravings?: string[]; closer?: string; meal: string; temperature_c?: number | null }>("/api/discover/headline").then((copy) => {
        if (copy.hooks?.length) setHooks(copy.hooks);
        if (copy.cravings?.length) setCravings(copy.cravings);
        if (copy.closer) setCloser(copy.closer);
        if (copy.meal) setMeal(copy.meal);
        if (typeof copy.temperature_c === "number") setTemperature(copy.temperature_c);
      }).catch(() => {});
    }).catch((err) => {
      if (err instanceof Error && err.message === "UNAUTHENTICATED") router.replace("/login");
      else {
        setError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
        setReady(true);
        setLoading(false);
      }
    });
  }, [router]);

  useEffect(() => {
    if (!budgetToast) return;
    const timer = window.setTimeout(() => setBudgetToast(false), 2800);
    return () => window.clearTimeout(timer);
  }, [budgetToast]);

  useEffect(() => {
    function onVoiceCart() {
      if (groupCode) refreshGroup().catch(() => {});
      else refreshCart().catch(() => {});
    }
    window.addEventListener("twiggy-voice-cart", onVoiceCart);
    return () => window.removeEventListener("twiggy-voice-cart", onVoiceCart);
  }, [groupCode]);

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

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(draftQuery.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [draftQuery]);

  function applySearch(event: FormEvent) {
    event.preventDefault();
    setQuery(draftQuery.trim());
  }

  function clearSearch() {
    setDraftQuery("");
    setQuery("");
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
      if (groupCode) {
        const group = await api<{ items: { quantity: number }[] }>(`/api/groups/${groupCode}/items`, { method: "POST", json: { dish_id: dish.id, quantity: 1 } });
        setGroupCount(group.items.reduce((sum, item) => sum + item.quantity, 0));
        setNotice(`${dish.name} added to the group order.`);
        setSelected(null);
        return;
      }
      const updated = await api<Cart>("/api/cart/items", { method: "POST", json: { dish_id: dish.id, quantity: 1 } });
      setCart(updated);
      setPreview(null);
      setPlacedOrder(null);
      setNotice(`${dish.name} added to your cart.`);
      setSelected(null);
      setCartOpen(true);
      if (updated.validation === "OVER_BUDGET") setBudgetToast(true);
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
      setPlacedOrder(null);
      if (updated.validation === "OVER_BUDGET") setBudgetToast(true);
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
    setPlacedOrder(null);
    try {
      setPreview(await api<Preview>("/api/orders/preview", { method: "POST", json: { approve_high_value: approve } }));
      await refreshCart();
    } catch (err) {
      setPreview(null);
      const code = err instanceof Error ? err.message : "Request failed";
      if (code === "ADDRESS_REQUIRED") requestAddressPrompt();
      setCartError(commerceMessage(code));
      await refreshCart().catch(() => {});
    } finally {
      setCartBusy(false);
    }
  }

  async function confirmOrder() {
    if (!preview) return;
    setCartBusy(true);
    setCartError("");
    try {
      const order = await api<Order>("/api/orders", { method: "POST", json: { confirmation_id: preview.confirmation_id } });
      setPlacedOrder(order);
      setPreview(null);
      setNotice("PLACED");
      await refreshCart();
    } catch (err) {
      const code = err instanceof Error ? err.message : "Request failed";
      if (code === "ADDRESS_REQUIRED") requestAddressPrompt();
      setCartError(commerceMessage(code));
    } finally {
      setCartBusy(false);
    }
  }

  useEffect(() => {
    if (hooks.length < 2) return;
    const timer = window.setInterval(() => setCopyIndex((current) => current + 1), 30000);
    return () => window.clearInterval(timer);
  }, [hooks.length]);

  useEffect(() => {
    if (!placedOrder || ["DELIVERED", "CANCELLED"].includes(placedOrder.status)) return;
    const timer = window.setInterval(() => {
      api<Order>(`/api/orders/${placedOrder.order_id}`).then(setPlacedOrder).catch(() => {});
    }, 4000);
    return () => window.clearInterval(timer);
  }, [placedOrder]);

  if (!ready) return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Loading Discover." /></main>;

  return (
    <div className="min-h-screen overflow-x-hidden bg-ivory font-sans text-ink">
      <AppNav cartCount={cartCount} onCart={() => groupCode ? router.push("/group/" + groupCode) : setCartOpen(true)} />
      <main className="page-shell py-6 pb-28 sm:py-8">
        {groupCode && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white px-4 py-3 text-sm">
            <p>Adding food to group <span className="font-semibold">{groupCode}</span>.</p>
            <div className="flex gap-3">
              <button type="button" className="font-medium text-forest" onClick={() => router.push("/group/" + groupCode)}>View group cart</button>
              <button type="button" className="text-muted" onClick={() => { clearActiveGroup(); setGroupCode(""); setGroupCount(0); router.replace("/discover"); }}>Leave group</button>
            </div>
          </div>
        )}
        {notice && groupCode && <p className="mb-3 text-sm text-forest">{notice}</p>}
        <div className="flex items-start gap-3">
          <GenieStill pose="wave" className="h-[clamp(3.25rem,8vw,4rem)] w-[clamp(3.25rem,8vw,4rem)] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-[clamp(1.35rem,4.5vw,2.25rem)] font-semibold tracking-tight text-forest">
              <SparkleWriteIn phrases={greetingPhrases} />
            </h1>
            {temperature != null && me && (
              <p className="mt-2 text-sm text-muted sm:text-base">It's {temperature}°C in {me.city}.</p>
            )}
            <p className="mt-2 text-sm text-muted">{closer}</p>
          </div>
        </div>

        <form className="mt-6 flex items-center gap-2" onSubmit={applySearch}>
          <label className="relative block min-w-0 flex-1">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            </span>
            <input
              className="h-12 w-full rounded-xl border border-line bg-white py-3 pl-11 pr-16 text-sm outline-none focus:border-forest"
              placeholder="Search dishes"
              value={draftQuery}
              onChange={(event) => setDraftQuery(event.target.value)}
              aria-label="Search dishes, restaurants or cuisines"
            />
            {draftQuery && (
              <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-muted hover:text-ink" onClick={clearSearch}>Clear</button>
            )}
          </label>
          <button
            type="button"
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl border ${filtersOpen || chips.length > 0 ? "border-forest bg-[#e7f6d8] text-forest" : "border-line bg-white text-ink hover:border-forest"}`}
            onClick={() => setFiltersOpen(true)}
            aria-label="Open filters"
            aria-expanded={filtersOpen}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
          </button>
        </form>
        {searching && <p className="mt-2 text-sm text-muted" role="status">Searching dishes.</p>}

        <section className="mt-6">
          <h2 className="font-display text-xl font-semibold">Your next craving</h2>
          <p className="mt-1 text-sm text-muted">Based on your diet, city, and what fits right now.</p>
          {suggestedDishes.length > 0 ? (
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {suggestedDishes.slice(0, 3).map((dish) => (
                <FoodCard key={dish.id} dish={dish} adding={addingId === dish.id} onOpen={() => setSelected(dish)} onAdd={() => addDish(dish)} />
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-xl border border-line bg-white p-4 text-sm text-muted">
              Your next craving will show here from your saved preferences.
            </p>
          )}
        </section>

        {chips.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {chips.map((label) => (
                <span key={label} className="rounded-full bg-mint px-3 py-1 text-xs font-medium text-forest">{label}</span>
              ))}
            </div>
            <button type="button" className="text-sm font-medium text-forest" onClick={clearAll}>Clear all</button>
          </div>
        )}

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
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/30 sm:items-center sm:p-4">
          <button type="button" className="absolute inset-0" aria-label="Close filters" onClick={() => setFiltersOpen(false)} />
          <section className="relative z-10 max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl border border-line bg-white p-4 sm:max-w-2xl sm:rounded-2xl sm:p-5">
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
        order={placedOrder}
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
            setPlacedOrder(null);
            setNotice("");
            setCartError("");
          } catch (err) {
            setCartError(commerceMessage(err instanceof Error ? err.message : "Request failed"));
          } finally {
            setCartBusy(false);
          }
        }}
        onPreview={() => previewOrder(false)}
        onApprove={() => previewOrder(true)}
        onConfirm={() => confirmOrder()}
      />
      <BudgetToast show={budgetToast} />
    </div>
  );
}

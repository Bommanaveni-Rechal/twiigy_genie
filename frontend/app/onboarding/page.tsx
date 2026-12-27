"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { GenieStill } from "@/components/GenieStill";
import { resolvedBudget } from "@/components/PreferenceFields";
import { Notice, Spinner } from "@/components/ui";
import { Me, api, clearToken, token } from "@/lib/api";
import { ALLERGENS, authMessage } from "@/lib/preferences";

const DIET_CARDS = [
  { id: "veg", title: "Vegetarian", hint: "No egg, meat or fish", image: "/cuisines/healthy.jpg" },
  { id: "eggetarian", title: "Eggetarian", hint: "Vegetarian food and eggs", image: "/cuisines/south-indian.jpg" },
  { id: "jain", title: "Jain", hint: "Jain-friendly dishes", image: "/cuisines/north-indian.jpg" },
  { id: "nonveg", title: "Non-vegetarian", hint: "Includes meat and eggs", image: "/cuisines/biryani.jpg" },
] as const;

const BUDGET_CARDS = [
  { id: "150", title: "₹150", hint: "Budget friendly" },
  { id: "300", title: "₹300", hint: "Everyday" },
  { id: "500", title: "₹500", hint: "Flexible" },
  { id: "1000", title: "₹1,000", hint: "Premium" },
] as const;

export default function OnboardingPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budgetChoice, setBudgetChoice] = useState("300");
  const [customBudget, setCustomBudget] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  function nextPath() {
    const next = new URLSearchParams(window.location.search).get("next");
    return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  }

  useEffect(() => {
    if (!token()) {
      router.replace("/login");
      return;
    }
    api<Me>("/api/me").then((profile) => {
      setMe(profile);
      setDiet(profile.diet || "veg");
      setAllergens(profile.allergens || []);
      if (profile.default_budget) {
        const known = BUDGET_CARDS.some((item) => item.id === String(profile.default_budget));
        setBudgetChoice(known ? String(profile.default_budget) : "custom");
        setCustomBudget(String(profile.default_budget));
      }
    }).catch((err) => {
      if (err instanceof Error && err.message === "UNAUTHENTICATED") {
        clearToken();
        router.replace("/login");
      } else {
        setError(authMessage(err instanceof Error ? err.message : "Request failed"));
      }
    }).finally(() => setLoading(false));
  }, [router]);

  function toggleAllergen(id: string) {
    setAllergens((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function save() {
    if (!me) return;
    const budget = resolvedBudget(budgetChoice, customBudget);
    if (!budget) {
      setError("Enter a budget above ₹0.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api<Me>("/api/me", {
        method: "PUT",
        json: {
          diet,
          city: me.city,
          allergens,
          address: me.address,
          default_budget: budget,
        },
      });
      setSaved(true);
      window.setTimeout(() => router.replace(nextPath()), 1200);
    } catch (err) {
      setError(authMessage(err instanceof Error ? err.message : "Request failed"));
      setBusy(false);
    }
  }

  if (loading) {
    return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Loading your preferences." /></main>;
  }

  if (saved) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f7f4ec] px-4 text-center font-sans text-ink">
        <div>
          <GenieStill pose="thumbs" className="mx-auto h-40 w-40" />
          <h1 className="mt-4 font-display text-3xl font-semibold">Preferences saved</h1>
          <p className="mt-2 text-sm text-muted">Genie will use these on every search and order.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f7f4ec] font-sans text-ink lg:h-screen lg:overflow-hidden">
      <div className="grid min-h-screen lg:h-screen lg:grid-cols-[38%_62%]">
        <aside className="onboard-hero relative lg:min-h-[320px] overflow-hidden px-[clamp(1rem,3vw,2.5rem)] py-6 text-white lg:min-h-screen lg:py-10">
          <div className="absolute inset-0 bg-[#0d3b2a]/55" />
          <div className="relative z-10 flex h-full min-h-0 flex-col justify-between lg:min-h-[calc(100vh-5rem)]">
            <p className="font-display text-lg font-semibold">Twiggy Genie</p>
            <GenieStill pose="wave" className="absolute right-0 top-0 mx-auto h-16 w-auto lg:static lg:h-64" />
            <div className="max-w-sm pr-12 lg:pr-0">
              <h1 className="font-display text-[clamp(1.4rem,3vw,3rem)] font-semibold leading-tight">
                Every taste <span className="text-[#b7e08a]">has a story!</span>
              </h1>
              <p className="mt-1 text-sm leading-5 text-white/90">Tell Genie what you love eating, and we’ll find dishes that match your preferences.</p>
            </div>
          </div>
        </aside>

        <section className="flex min-h-0 flex-col px-[clamp(0.75rem,3vw,2rem)] py-5 lg:overflow-y-auto lg:py-6">
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col rounded-[28px] bg-white p-4 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <p className="text-xs font-semibold tracking-[0.18em] text-muted">STEP 2 OF 5</p>
                <div className="flex flex-1 gap-1.5">
                  {[0, 1, 2, 3, 4].map((index) => (
                    <span key={index} className={`h-1.5 flex-1 rounded-full ${index < 2 ? "bg-forest" : "bg-line"}`} />
                  ))}
                </div>
              </div>
              <span className="rounded-full bg-mint px-3 py-1 text-xs font-semibold text-forest">40% completed</span>
            </div>

            <h2 className="mt-5 font-display text-[clamp(1.5rem,4.5vw,1.875rem)] font-semibold text-forest">What’s your food preference?</h2>
            <p className="mt-2 text-sm text-muted">Choose the option that best matches your diet. You can update this later.</p>

            <section className="mt-6">
              <SectionTitle number="1" title="Food preference" hint="Select your dietary preference." />
              <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
                {DIET_CARDS.map((card) => {
                  const selected = diet === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setDiet(card.id)}
                      aria-pressed={selected}
                      className={`relative rounded-2xl border p-3 text-left transition ${selected ? "border-leaf bg-mint" : "border-line bg-white hover:border-forest"}`}
                    >
                      {selected && <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-forest text-[10px] text-white">✓</span>}
                      <img src={card.image} alt="" className="mx-auto h-11 w-11 rounded-full object-cover" />
                      <span className="mt-2 block text-sm font-semibold">{card.title}</span>
                      <span className="mt-1 block text-xs text-muted">{card.hint}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="mt-6">
              <SectionTitle number="2" title="Allergies & ingredients to avoid" hint="Select every ingredient that could cause an allergic reaction." />
              <div className="mt-3 flex flex-wrap gap-2">
                <Chip selected={allergens.length === 0} label="None" onClick={() => setAllergens([])} />
                {ALLERGENS.map((item) => (
                  <Chip key={item.id} selected={allergens.includes(item.id)} label={item.label} onClick={() => toggleAllergen(item.id)} />
                ))}
              </div>
              <p className="mt-3 text-xs text-muted">All selected allergens must remain strict safety restrictions. Selecting None clears other selections.</p>
            </section>

            <section className="mt-6">
              <SectionTitle number="3" title="Your food budget" hint="Choose your usual spending limit per order." />
              <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5">
                {BUDGET_CARDS.map((card) => {
                  const selected = budgetChoice === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setBudgetChoice(card.id)}
                      aria-pressed={selected}
                      className={`relative rounded-2xl border px-2 py-3 text-left ${selected ? "border-leaf bg-mint" : "border-line bg-white hover:border-forest"}`}
                    >
                      {selected && <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-forest text-[10px] text-white">✓</span>}
                      <span className="block text-sm font-semibold">{card.title}</span>
                      <span className="mt-1 block text-xs text-muted">{card.hint}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setBudgetChoice("custom")}
                  aria-pressed={budgetChoice === "custom"}
                  className={`rounded-2xl border px-2 py-3 text-left ${budgetChoice === "custom" ? "border-leaf bg-mint" : "border-line bg-white hover:border-forest"}`}
                >
                  <span className="block text-sm font-semibold">Custom amount</span>
                  <span className="mt-1 block text-xs text-muted">Set your own</span>
                </button>
              </div>
              {budgetChoice === "custom" && (
                <label className="mt-3 block">
                  <span className="text-sm font-medium">Custom budget in ₹</span>
                  <input
                    type="number"
                    min={1}
                    value={customBudget}
                    onChange={(event) => setCustomBudget(event.target.value)}
                    className="mt-2 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-forest"
                  />
                </label>
              )}
            </section>

            {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}

            <div className="sticky bottom-0 z-10 mt-5 flex flex-wrap items-center gap-2 border-t border-line bg-white py-3">
              <button
                type="button"
                disabled={busy}
                onClick={save}
                className="flex h-12 flex-1 items-center justify-center rounded-xl bg-forest text-sm font-semibold text-white hover:bg-forestHover disabled:opacity-50"
              >
                {busy ? "Saving preferences…" : "Save preferences & continue →"}
              </button>
              <button type="button" className="min-h-11 px-2 text-sm font-medium text-forest" onClick={() => router.replace(nextPath())}>← Back</button>
              {busy && <Spinner label="Saving your food preferences." />}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function SectionTitle({ number, title, hint }: { number: string; title: string; hint: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-forest text-xs font-semibold text-white">{number}</span>
      <div>
        <h3 className="text-base font-semibold text-ink">{title}</h3>
        <p className="text-sm text-muted">{hint}</p>
      </div>
    </div>
  );
}

function Chip({ selected, label, onClick }: { selected: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`h-11 rounded-full border px-4 text-sm font-medium ${selected ? "border-forest bg-forest text-white" : "border-line bg-white text-ink hover:border-forest"}`}
    >
      {selected ? `✓ ${label}` : label}
    </button>
  );
}

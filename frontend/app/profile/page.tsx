"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AddressPicker } from "@/components/AddressPicker";
import { AppNav } from "@/components/AppNav";
import { GenieStill } from "@/components/GenieStill";
import { AllergenPicker, BudgetPicker, CityPicker, DietPicker, resolvedBudget } from "@/components/PreferenceFields";
import { Button, Notice, Spinner, TextInput } from "@/components/ui";
import { Me, api, token } from "@/lib/api";
import { searchPlaces } from "@/lib/geo";
import { authMessage, budgetChoice } from "@/lib/preferences";

export default function ProfilePage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [draft, setDraft] = useState<Me | null>(null);
  const [choice, setChoice] = useState("custom");
  const [custom, setCustom] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [budgetError, setBudgetError] = useState("");
  const [addressError, setAddressError] = useState("");

  useEffect(() => {
    if (!token()) { router.replace("/login"); return; }
    api<Me>("/api/me").then((profile) => {
      setMe(profile);
      setDraft(profile);
      setChoice(budgetChoice(profile.default_budget));
      setCustom(profile.default_budget ? String(profile.default_budget) : "");
    }).catch((err) => {
      if (err instanceof Error && err.message === "UNAUTHENTICATED") router.replace("/login");
      else setError(authMessage(err instanceof Error ? err.message : "Request failed"));
    }).finally(() => setLoading(false));
    function refresh() {
      api<Me>("/api/me").then((profile) => {
        setMe(profile);
        setDraft(profile);
        setChoice(budgetChoice(profile.default_budget));
        setCustom(profile.default_budget ? String(profile.default_budget) : "");
      }).catch(() => {});
    }
    window.addEventListener("twiggy-address-saved", refresh);
    return () => window.removeEventListener("twiggy-address-saved", refresh);
  }, [router]);

  function reset() {
    if (!me) return;
    setDraft(me);
    setChoice(budgetChoice(me.default_budget));
    setCustom(me.default_budget ? String(me.default_budget) : "");
    setError("");
    setSaved("");
    setBudgetError("");
    setAddressError("");
  }

  async function save() {
    if (!draft) return;
    setError("");
    setSaved("");
    if (!draft.name.trim()) {
      setError("Enter your name.");
      return;
    }
    if (!draft.address.trim()) {
      setAddressError("Search or pin a delivery address on the map.");
      return;
    }
    const budget = resolvedBudget(choice, custom);
    if (!budget) {
      setBudgetError("Enter a budget above ₹0.");
      return;
    }
    setSaving(true);
    try {
      let latitude = draft.latitude ?? null;
      let longitude = draft.longitude ?? null;
      let city = draft.city;
      let savedAddress = draft.address.trim();
      const addressChanged = savedAddress !== (me?.address || "").trim();
      const coordsChanged = latitude !== (me?.latitude ?? null) || longitude !== (me?.longitude ?? null);
      if (latitude == null || longitude == null || (addressChanged && !coordsChanged)) {
        const matches = await searchPlaces(savedAddress, draft.city);
        if (matches[0]) {
          latitude = matches[0].latitude;
          longitude = matches[0].longitude;
          savedAddress = matches[0].label || savedAddress;
          if (matches[0].city) city = matches[0].city;
        } else if (latitude == null || longitude == null) {
          setAddressError("Pick a matching OpenStreetMap result or pin the location on the map.");
          setSaving(false);
          return;
        }
      }
      const updated = await api<Me>("/api/me", {
        method: "PUT",
        json: {
          name: draft.name.trim(),
          diet: draft.diet,
          city,
          allergens: draft.allergens,
          address: savedAddress,
          latitude,
          longitude,
          default_budget: budget,
        },
      });
      setMe(updated);
      setDraft(updated);
      setChoice(budgetChoice(updated.default_budget));
      setCustom(updated.default_budget ? String(updated.default_budget) : "");
      setSaved("Saved.");
    } catch (err) {
      setError(authMessage(err instanceof Error ? err.message : "Request failed"));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <main className="grid min-h-screen place-items-center bg-ivory"><Spinner label="Loading your profile." /></main>;
  if (!draft) {
    return (
      <div className="min-h-screen bg-ivory">
        <AppNav />
        <main className="page-shell pt-4 pb-24 lg:pt-6">{error ? <Notice tone="error">{error}</Notice> : <Spinner label="Loading your profile." />}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ivory font-sans text-ink">
      <AppNav />
      <main className="page-shell pt-4 pb-24 lg:pt-6">
      <div>
        <header className="mb-5 flex items-start gap-3">
          <GenieStill pose={saved ? "thumbs" : "wave"} className="h-[clamp(3.25rem,8vw,4rem)] w-[clamp(3.25rem,8vw,4rem)] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold sm:text-3xl">Your Profile</h1>
            <p className="mt-2 text-sm text-muted">Manage your personal information and food preferences.</p>
          </div>
        </header>

        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <ProfileSection title="Personal information" description="Update your name, city, and address. Email stays the same." className="lg:row-span-3">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput label="Full name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              <TextInput label="Email" value={draft.email} readOnly />
            </div>
            <div className="mt-4">
              <p className="mb-3 text-sm font-medium">City</p>
              <CityPicker value={draft.city} onChange={(city) => setDraft({ ...draft, city, latitude: null, longitude: null })} />
            </div>
            <div className="mt-4">
              <AddressPicker
                city={draft.city}
                address={draft.address}
                latitude={draft.latitude ?? null}
                longitude={draft.longitude ?? null}
                error={addressError}
                onCity={(city) => setDraft((current) => current ? { ...current, city } : current)}
                onAddressText={(address) => { setDraft((current) => current ? { ...current, address } : current); setAddressError(""); }}
                onChange={(next) => {
                  setDraft((current) => current ? {
                    ...current,
                    address: next.address,
                    latitude: next.latitude,
                    longitude: next.longitude,
                    city: next.city || current.city,
                  } : current);
                  setAddressError("");
                }}
              />
            </div>
          </ProfileSection>

          <ProfileSection title="Dietary preferences" description="Genie uses this on every search and cart check.">
            <DietPicker value={draft.diet} onChange={(diet) => setDraft({ ...draft, diet })} />
          </ProfileSection>

          <ProfileSection title="Allergies and restrictions" description="Selected allergens stay blocked in search, cart, and checkout.">
            <AllergenPicker value={draft.allergens} onChange={(allergens) => setDraft({ ...draft, allergens })} />
          </ProfileSection>

          <ProfileSection title="Budget preferences" description="Default spend limit for a single order.">
            <BudgetPicker choice={choice} custom={custom} onChoice={setChoice} onCustom={setCustom} />
            {budgetError && <p className="mt-3 text-sm text-danger">{budgetError}</p>}
            {draft.default_budget != null && <p className="mt-3 text-sm text-muted">Current saved budget: ₹{draft.default_budget}</p>}
          </ProfileSection>
        </div>

        <div className="sticky bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-10 mt-4 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-line bg-white p-3 lg:bottom-3">
          {error && <Notice tone="error">{error}</Notice>}
          {saved && <Notice tone="success">{saved}</Notice>}
          <Button type="button" variant="ghost" onClick={reset}>Cancel</Button>
          <Button type="button" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save changes"}</Button>
        </div>
        {saving && <div className="mt-3 text-right"><Spinner label="Saving your profile." /></div>}
        {draft.usual_order && <p className="mt-6 text-sm text-muted">Usual order: {draft.usual_order.restaurant}</p>}
      </div>
      </main>
    </div>
  );
}

function ProfileSection({ title, description, children, className = "" }: {
  title: string; description: string; children: React.ReactNode; className?: string;
}) {
  return (
    <details open className={`group min-w-0 rounded-2xl border border-line bg-white p-4 sm:p-6 ${className}`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <span aria-hidden="true" className="text-forest group-open:rotate-180">&#8964;</span>
      </summary>
      <p className="mb-4 text-sm text-muted">{description}</p>
      {children}
    </details>
  );
}

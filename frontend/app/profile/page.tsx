"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AllergenPicker, BudgetPicker, CityPicker, DietPicker, resolvedBudget } from "@/components/PreferenceFields";
import { Button, Card, Notice, SectionHeading, Spinner, TextInput } from "@/components/ui";
import { Me, api, token } from "@/lib/api";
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
    }).catch(() => router.replace("/login")).finally(() => setLoading(false));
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
    if (!draft.address.trim()) {
      setAddressError("Enter a delivery address.");
      return;
    }
    const budget = resolvedBudget(choice, custom);
    if (!budget) {
      setBudgetError("Enter a budget above ₹0.");
      return;
    }
    setSaving(true);
    try {
      const updated = await api<Me>("/api/me", {
        method: "PUT",
        json: {
          diet: draft.diet,
          city: draft.city,
          allergens: draft.allergens,
          address: draft.address.trim(),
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
  if (!draft) return null;

  return (
    <main className="min-h-screen bg-ivory px-4 py-8 font-sans text-ink">
      <div className="mx-auto max-w-[900px]">
        <Link href="/" className="text-sm font-medium text-forest">Back to Genie</Link>
        <header className="mt-4 mb-8">
          <h1 className="font-display text-3xl font-semibold">Your Profile</h1>
          <p className="mt-2 text-sm text-muted">Manage your personal information and food preferences.</p>
        </header>

        <div className="space-y-4">
          <Card>
            <SectionHeading title="Personal information" description="Name and email come from your account. City and address can be updated." />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput label="Full name" value={draft.name} readOnly />
              <TextInput label="Email" value={draft.email} readOnly />
            </div>
            <div className="mt-4">
              <p className="mb-3 text-sm font-medium">City</p>
              <CityPicker value={draft.city} onChange={(city) => setDraft({ ...draft, city })} />
            </div>
            <div className="mt-4">
              <TextInput label="Delivery address" value={draft.address} error={addressError} onChange={(event) => { setDraft({ ...draft, address: event.target.value }); setAddressError(""); }} />
            </div>
          </Card>

          <Card>
            <SectionHeading title="Dietary preferences" description="Genie uses this on every search and cart check." />
            <DietPicker value={draft.diet} onChange={(diet) => setDraft({ ...draft, diet })} />
          </Card>

          <Card>
            <SectionHeading title="Allergies and restrictions" description="Selected allergens stay blocked in search, cart, and checkout." />
            <AllergenPicker value={draft.allergens} onChange={(allergens) => setDraft({ ...draft, allergens })} />
          </Card>

          <Card>
            <SectionHeading title="Budget preferences" description="Default spend limit for a single order." />
            <BudgetPicker choice={choice} custom={custom} onChoice={setChoice} onCustom={setCustom} />
            {budgetError && <p className="mt-3 text-sm text-danger">{budgetError}</p>}
            {draft.default_budget != null && <p className="mt-3 text-sm text-muted">Current saved budget: ₹{draft.default_budget}</p>}
          </Card>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          {error && <Notice tone="error">{error}</Notice>}
          {saved && <Notice tone="success">{saved}</Notice>}
          <Button type="button" variant="ghost" onClick={reset}>Cancel</Button>
          <Button type="button" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save changes"}</Button>
        </div>
        {saving && <div className="mt-3 text-right"><Spinner label="Saving your profile." /></div>}
        {draft.usual_order && <p className="mt-6 text-sm text-muted">Usual order: {draft.usual_order.restaurant}</p>}
      </div>
    </main>
  );
}

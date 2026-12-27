"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { AllergenPicker, BudgetPicker, CityPicker, DietPicker, resolvedBudget } from "@/components/PreferenceFields";
import { Button, Card, Notice, PasswordInput, Spinner, TextInput } from "@/components/ui";
import { api, setToken } from "@/lib/api";
import { authMessage } from "@/lib/preferences";

type Step = "account" | "diet" | "allergies" | "budget" | "delivery";
const STEPS: Step[] = ["account", "diet", "allergies", "budget", "delivery"];

export default function LoginPage() {
  const router = useRouter();
  const [signup, setSignup] = useState(false);
  const [step, setStep] = useState<Step>("account");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    diet: "veg",
    city: "Bengaluru",
    address: "",
    allergens: [] as string[],
    budgetChoice: "500",
    customBudget: "",
  });

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: "" }));
  }

  function validateAccount() {
    const next: Record<string, string> = {};
    if (signup && !form.name.trim()) next.name = "Enter your full name.";
    if (!form.email.trim()) next.email = "Enter your email.";
    if (!form.password) next.password = "Enter your password.";
    if (signup && form.password && form.password.length < 8) next.password = "Use at least 8 characters.";
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  function safeNext() {
    const next = new URLSearchParams(window.location.search).get("next");
    return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  }

  async function login(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!validateAccount()) return;
    setBusy(true);
    try {
      const result = await api<{ token: string }>("/api/auth/login", { method: "POST", json: { email: form.email, password: form.password } });
      setToken(result.token);
      router.replace(safeNext());
    } catch (err) {
      setError(authMessage(err instanceof Error ? err.message : "Request failed"));
    } finally {
      setBusy(false);
    }
  }

  async function createAccount() {
    setError("");
    if (!form.address.trim()) {
      setFieldErrors({ address: "Enter a delivery address." });
      return;
    }
    const budget = resolvedBudget(form.budgetChoice, form.customBudget);
    if (!budget) {
      setFieldErrors({ budget: "Enter a budget above ₹0." });
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ token: string }>("/api/auth/register", {
        method: "POST",
        json: {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          diet: form.diet,
          city: form.city,
          address: form.address.trim(),
          allergens: form.allergens,
          default_budget: budget,
        },
      });
      setToken(result.token);
      router.replace(safeNext());
    } catch (err) {
      setError(authMessage(err instanceof Error ? err.message : "Request failed"));
    } finally {
      setBusy(false);
    }
  }

  function nextStep() {
    setError("");
    if (step === "account" && !validateAccount()) return;
    if (step === "budget" && !resolvedBudget(form.budgetChoice, form.customBudget)) {
      setFieldErrors({ budget: "Enter a budget above ₹0." });
      return;
    }
    const index = STEPS.indexOf(step);
    if (index < STEPS.length - 1) setStep(STEPS[index + 1]);
  }

  const stepIndex = STEPS.indexOf(step);

  return (
    <main className="min-h-screen bg-ivory font-sans text-ink lg:grid lg:grid-cols-[45%_55%]">
      <aside className="bg-forest px-8 py-10 text-white lg:min-h-screen lg:px-12 lg:py-16">
        <p className="font-display text-lg font-semibold">Twiggy Genie</p>
        <h1 className="mt-10 max-w-sm font-display text-4xl font-semibold leading-tight">Your cravings, one conversation away.</h1>
        <p className="mt-4 max-w-sm text-sm leading-6 text-white/80">Sign in and Genie will use your diet, allergies, budget, and city before anything is added to the cart.</p>
      </aside>

      <section className="flex items-center justify-center px-4 py-10 lg:px-10">
        {!signup ? (
          <form onSubmit={login} className="w-full max-w-sm space-y-5">
            <div>
              <h2 className="font-display text-3xl font-semibold">Welcome back</h2>
              <p className="mt-2 text-sm text-muted">Sign in to continue to Twiggy Genie.</p>
            </div>
            <TextInput label="Email" type="email" value={form.email} error={fieldErrors.email} onChange={(event) => update("email", event.target.value)} autoComplete="username" />
            <PasswordInput label="Password" value={form.password} error={fieldErrors.password} visible={showPassword} onToggle={() => setShowPassword((value) => !value)} onChange={(event) => update("password", event.target.value)} autoComplete="current-password" />
            {error && <Notice tone="error">{error}</Notice>}
            <Button type="submit" block disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
            {busy && <Spinner label="Checking your account." />}
            <Button type="button" variant="text" onClick={() => { setSignup(true); setStep("account"); setError(""); }}>Create account</Button>
          </form>
        ) : (
          <div className="w-full max-w-[760px]">
            <div className="mb-6 flex items-center justify-between gap-3">
              <button type="button" className="text-sm font-medium text-forest" onClick={() => step === "account" ? setSignup(false) : setStep(STEPS[stepIndex - 1])}>Back</button>
              <p className="text-sm text-muted">Step {stepIndex + 1} of {STEPS.length}</p>
              {step === "allergies" ? <button type="button" className="text-sm font-medium text-forest" onClick={() => { update("allergens", []); nextStep(); }}>Skip</button> : <span />}
            </div>

            {step === "account" && (
              <Card className="space-y-4">
                <div>
                  <h2 className="font-display text-3xl font-semibold">Create account</h2>
                  <p className="mt-2 text-sm text-muted">Start with your account details.</p>
                </div>
                <TextInput label="Full name" value={form.name} error={fieldErrors.name} onChange={(event) => update("name", event.target.value)} />
                <TextInput label="Email" type="email" value={form.email} error={fieldErrors.email} onChange={(event) => update("email", event.target.value)} />
                <PasswordInput label="Password" value={form.password} error={fieldErrors.password} visible={showPassword} onToggle={() => setShowPassword((value) => !value)} onChange={(event) => update("password", event.target.value)} />
              </Card>
            )}

            {step === "diet" && (
              <div>
                <h2 className="font-display text-3xl font-semibold">What type of food do you prefer?</h2>
                <p className="mt-2 text-sm text-muted">Choose the option that matches your diet. You can update this later.</p>
                <div className="mt-6"><DietPicker value={form.diet} onChange={(value) => update("diet", value)} /></div>
              </div>
            )}

            {step === "allergies" && (
              <div>
                <h2 className="font-display text-3xl font-semibold">Are there any ingredients we should avoid?</h2>
                <p className="mt-2 text-sm text-muted">These are safety restrictions, not taste preferences.</p>
                <div className="mt-6"><AllergenPicker value={form.allergens} onChange={(value) => update("allergens", value)} /></div>
              </div>
            )}

            {step === "budget" && (
              <div>
                <h2 className="font-display text-3xl font-semibold">What is your usual food-ordering budget?</h2>
                <p className="mt-2 text-sm text-muted">Genie uses this as your default spend limit.</p>
                <div className="mt-6"><BudgetPicker choice={form.budgetChoice} custom={form.customBudget} onChoice={(value) => update("budgetChoice", value)} onCustom={(value) => update("customBudget", value)} /></div>
                {fieldErrors.budget && <p className="mt-3 text-sm text-danger">{fieldErrors.budget}</p>}
              </div>
            )}

            {step === "delivery" && (
              <div>
                <h2 className="font-display text-3xl font-semibold">Where should we deliver your food?</h2>
                <p className="mt-2 text-sm text-muted">City and full address are saved to your profile.</p>
                <div className="mt-6 space-y-4">
                  <CityPicker value={form.city} onChange={(value) => update("city", value)} />
                  <TextInput label="Full delivery address" value={form.address} error={fieldErrors.address} onChange={(event) => update("address", event.target.value)} />
                </div>
              </div>
            )}

            {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
            <div className="sticky bottom-0 mt-8 bg-ivory py-4">
              {step === "delivery" ? (
                <Button type="button" block disabled={busy} onClick={createAccount}>{busy ? "Creating account…" : "Save and continue"}</Button>
              ) : (
                <Button type="button" block onClick={nextStep}>Save and continue</Button>
              )}
              {busy && <div className="mt-3"><Spinner label="Creating your account." /></div>}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

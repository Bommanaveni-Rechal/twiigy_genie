"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Notice, PasswordInput, Spinner, TextInput } from "@/components/ui";
import { api, clearToken, setToken, token } from "@/lib/api";
import { authMessage } from "@/lib/preferences";

export default function LoginPage() {
  const router = useRouter();
  const [signup, setSignup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirm: "",
    terms: false,
  });

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: "" }));
  }

  function validateLogin() {
    const next: Record<string, string> = {};
    if (!form.email.trim()) next.email = "Enter your email.";
    if (!form.password) next.password = "Enter your password.";
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  function validateSignup() {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = "Enter your full name.";
    if (!form.email.trim()) next.email = "Enter your email.";
    if (!form.password) next.password = "Enter your password.";
    if (form.password && form.password.length < 8) next.password = "Use at least 8 characters.";
    if (!form.confirm) next.confirm = "Confirm your password.";
    if (form.password && form.confirm && form.password !== form.confirm) next.confirm = "Passwords do not match.";
    if (!form.terms) next.terms = "Agree to the terms to create an account.";
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  function safeNext() {
    const next = new URLSearchParams(window.location.search).get("next");
    return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  }

  useEffect(() => {
    if (!token()) return;
    api("/api/me").then(() => router.replace(safeNext())).catch(() => clearToken());
  }, [router]);

  async function login(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!validateLogin()) return;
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

  async function createAccount(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!validateSignup()) return;
    setBusy(true);
    try {
      const result = await api<{ token: string }>("/api/auth/register", {
        method: "POST",
        json: {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          diet: "veg",
          city: "Bengaluru",
          address: "",
          allergens: [],
          default_budget: 500,
        },
      });
      setToken(result.token);
      const next = safeNext();
      router.replace(next === "/" ? "/onboarding" : `/onboarding?next=${encodeURIComponent(next)}`);
    } catch (err) {
      setError(authMessage(err instanceof Error ? err.message : "Request failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-garden min-h-screen font-sans text-ink">
      <div className="page-shell grid lg:min-h-screen lg:grid-cols-[46%_54%]">
        <aside className="relative flex flex-col justify-between px-[clamp(1rem,3vw,2.5rem)] py-5 text-white lg:min-h-screen lg:py-12">
          <div>
            <p className="font-display text-lg font-semibold tracking-wide">Twiggy Genie</p>
            <h1 className="mt-2 max-w-sm pr-16 lg:pr-0 font-display text-[clamp(1.6rem,4.5vw,2.25rem)] font-semibold leading-tight lg:mt-12">
              {signup ? "Good food, great mood, better life." : "Your cravings. understood."}
            </h1>
            <p className="mt-2 max-w-sm text-sm leading-5 text-white/85">
              {signup ? "Create an account and Genie will help you order food that fits your taste." : "Tell Genie what you love. Discover food that fits your taste, dietary needs and budget."}
            </p>
            {signup && (
              <ul className="mt-6 hidden max-w-sm space-y-3 text-sm text-white/90 lg:block">
                <li>Diet and allergy checks before anything is added to the cart</li>
                <li>Budget-aware suggestions for your city</li>
                <li>Home delivery with a clear order preview</li>
              </ul>
            )}
          </div>
          <img
            src="/brand/genie-wave.png"
            alt="Twiggy Genie"
            className="auth-genie absolute right-2 top-2 mx-auto h-20 lg:static w-auto object-contain lg:mt-8 lg:h-[min(28vh,18rem)]"
          />
          <p className="mt-4 hidden text-sm text-white/80 lg:block">Good food. Smarter choices.</p>
        </aside>

        <section className="flex items-start justify-center px-[clamp(0.75rem,3vw,2.5rem)] py-5 lg:items-center lg:py-12">
          {!signup ? (
            <form onSubmit={login} className="w-full max-w-md space-y-4 rounded-[28px] border border-white/70 bg-white/90 p-4 shadow-lg backdrop-blur-sm sm:p-8">
              <div className="text-center">
                <h2 className="font-display text-3xl font-semibold text-forest">Welcome back!</h2>
                <p className="mt-2 text-sm text-muted">Your next delicious meal starts here.</p>
              </div>
              <TextInput label="Email address" type="email" value={form.email} error={fieldErrors.email} onChange={(event) => update("email", event.target.value)} autoComplete="username" placeholder="Enter your email address" />
              <PasswordInput label="Password" value={form.password} error={fieldErrors.password} visible={showPassword} onToggle={() => setShowPassword((value) => !value)} onChange={(event) => update("password", event.target.value)} autoComplete="current-password" placeholder="Enter your password" />
              {error && <Notice tone="error">{error}</Notice>}
              <Button type="submit" block disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
              {busy && <Spinner label="Checking your account." />}
              <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-muted">
                <span className="h-px flex-1 bg-line" />
                or
                <span className="h-px flex-1 bg-line" />
              </div>
              <Button type="button" variant="ghost" block onClick={() => { setSignup(true); setError(""); setFieldErrors({}); }}>Create your account</Button>
              <p className="text-center text-sm text-muted">New to Twiggy Genie? Create an account to get started.</p>
            </form>
          ) : (
            <form onSubmit={createAccount} className="w-full max-w-md space-y-4 rounded-[28px] border border-white/70 bg-white p-4 shadow-lg sm:p-8">
              <div>
                <h2 className="font-display text-3xl font-semibold text-ink">Create Your Account</h2>
                <p className="mt-2 text-sm text-muted">Join Twiggy Genie and start ordering with your preferences.</p>
              </div>
              <AuthField label="Full Name" value={form.name} error={fieldErrors.name} onChange={(value) => update("name", value)} placeholder="Full Name" autoComplete="name" />
              <AuthField label="Email Address" type="email" value={form.email} error={fieldErrors.email} onChange={(value) => update("email", value)} placeholder="Email Address" autoComplete="email" />
              <AuthPassword label="Password" value={form.password} error={fieldErrors.password} visible={showPassword} onToggle={() => setShowPassword((value) => !value)} onChange={(value) => update("password", value)} placeholder="Password" hint="Password must be at least 8 characters." autoComplete="new-password" />
              <AuthPassword label="Confirm Password" value={form.confirm} error={fieldErrors.confirm} visible={showConfirm} onToggle={() => setShowConfirm((value) => !value)} onChange={(value) => update("confirm", value)} placeholder="Confirm Password" autoComplete="new-password" />
              <label className="flex items-start gap-2 text-sm text-ink">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-forest" checked={form.terms} onChange={(event) => update("terms", event.target.checked)} />
                <span>I agree to the Terms of Service and Privacy Policy</span>
              </label>
              {fieldErrors.terms && <p className="text-sm text-danger">{fieldErrors.terms}</p>}
              {error && <Notice tone="error">{error}</Notice>}
              <Button type="submit" block disabled={busy} className="uppercase tracking-wide">{busy ? "Creating account…" : "Sign up"}</Button>
              {busy && <Spinner label="Creating your account." />}
              <p className="text-center text-sm text-muted">
                Already have an account?{" "}
                <button type="button" className="font-semibold text-forest" onClick={() => { setSignup(false); setError(""); setFieldErrors({}); }}>Sign in</button>
              </p>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}

function AuthField({
  label, value, error, onChange, placeholder, type = "text", autoComplete,
}: {
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={(event) => onChange(event.target.value)}
        className="h-12 w-full rounded-xl border border-line bg-white px-4 text-sm text-ink outline-none focus:border-forest"
      />
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </label>
  );
}

function AuthPassword({
  label, value, error, visible, onToggle, onChange, placeholder, hint, autoComplete,
}: {
  label: string;
  value: string;
  error?: string;
  visible: boolean;
  onToggle: () => void;
  onChange: (value: string) => void;
  placeholder: string;
  hint?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <span className="relative block">
        <input
          type={visible ? "text" : "password"}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          onChange={(event) => onChange(event.target.value)}
          className="h-12 w-full rounded-xl border border-line bg-white px-4 pr-16 text-sm text-ink outline-none focus:border-forest"
        />
        <button type="button" className="absolute inset-y-0 right-3 text-sm font-medium text-forest" onClick={onToggle}>
          {visible ? "Hide" : "Show"}
        </button>
      </span>
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p className="mt-1 text-sm text-danger">{error}</p>}
    </label>
  );
}

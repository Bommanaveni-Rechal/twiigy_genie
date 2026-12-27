"use client";

import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

export function Button({
  variant = "primary", block, className = "", ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "text"; block?: boolean }) {
  const styles = {
    primary: "bg-forest text-white hover:bg-forestHover disabled:opacity-50",
    ghost: "border border-line bg-white text-ink hover:bg-ivory disabled:opacity-50",
    text: "bg-transparent text-forest hover:text-forestHover",
  }[variant];
  return <button className={`inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold ${styles} ${block ? "w-full" : ""} ${className}`} {...props} />;
}

export function Label({ children }: { children: ReactNode }) {
  return <span className="text-sm font-medium text-ink">{children}</span>;
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-sm text-danger">{message}</p>;
}

export function TextInput({ label, error, className = "", ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return (
    <label className="flex flex-col gap-2">
      <Label>{label}</Label>
      <input className={`h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-forest ${className}`} {...props} />
      <FieldError message={error} />
    </label>
  );
}

export function PasswordInput({
  label, error, visible, onToggle, ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; visible: boolean; onToggle: () => void }) {
  return (
    <label className="flex flex-col gap-2">
      <Label>{label}</Label>
      <span className="flex gap-2">
        <input type={visible ? "text" : "password"} className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-forest" {...props} />
        <Button type="button" variant="ghost" onClick={onToggle}>{visible ? "Hide" : "Show"}</Button>
      </span>
      <FieldError message={error} />
    </label>
  );
}

export function SelectInput({ label, error, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <Label>{label}</Label>
      <select className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-forest" {...props}>{children}</select>
      <FieldError message={error} />
    </label>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`min-w-0 rounded-2xl border border-line bg-white p-4 sm:p-6 ${className}`}>{children}</section>;
}

export function SectionHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-4">
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      <p className="mt-1 text-sm text-muted">{description}</p>
    </div>
  );
}

export function Notice({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return <p className={`text-sm ${tone === "error" ? "text-danger" : "text-leaf"}`}>{children}</p>;
}

export function Spinner({ label }: { label: string }) {
  return <p className="text-sm text-muted" role="status">{label}</p>;
}

export function BudgetToast({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div role="status" className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-5 left-1/2 z-50 w-[min(22rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-center text-sm text-white shadow-lg">
      Cart is over your saved budget.
    </div>
  );
}

export function ChoiceCard({
  selected, title, hint, onClick,
}: { selected: boolean; title: string; hint?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`min-h-11 rounded-xl border px-3 py-2.5 text-left transition ${selected ? "border-leaf bg-mint" : "border-line bg-white hover:border-forest"}`}
    >
      <span className="block text-sm font-semibold text-ink">{title}</span>
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </button>
  );
}

export function Chip({ selected, label, onClick }: { selected: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`h-11 rounded-xl border px-3 text-sm font-medium ${selected ? "border-leaf bg-mint text-forest" : "border-line bg-white text-ink hover:border-forest"}`}
    >
      {label}
    </button>
  );
}

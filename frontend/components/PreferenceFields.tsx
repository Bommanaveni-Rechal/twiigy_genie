"use client";

import { ALLERGENS, BUDGETS, CITIES, DIETS } from "@/lib/preferences";
import { Chip, ChoiceCard, TextInput } from "./ui";
import { useMemo, useState } from "react";

export function DietPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {DIETS.map((diet) => (
        <ChoiceCard key={diet.id} selected={value === diet.id} title={diet.label} hint={diet.hint} onClick={() => onChange(diet.id)} />
      ))}
    </div>
  );
}

export function AllergenPicker({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  const [query, setQuery] = useState("");
  const options = useMemo(
    () => ALLERGENS.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase())),
    [query],
  );
  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  }
  return (
    <div className="space-y-4">
      <TextInput label="Search allergens" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Peanuts" />
      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <span>{value.length} selected</span>
        <button type="button" className="font-medium text-forest" onClick={() => onChange([])}>Clear all</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Chip selected={value.length === 0} label="None" onClick={() => onChange([])} />
        {options.map((item) => (
          <Chip key={item.id} selected={value.includes(item.id)} label={item.label} onClick={() => toggle(item.id)} />
        ))}
      </div>
      <p className="text-sm text-muted">Selected allergens are treated as safety restrictions. Matching dishes cannot be added to the cart.</p>
    </div>
  );
}

export function BudgetPicker({
  choice, custom, onChoice, onCustom,
}: { choice: string; custom: string; onChoice: (value: string) => void; onCustom: (value: string) => void }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {BUDGETS.map((item) => (
          <ChoiceCard key={item.id} selected={choice === item.id} title={item.label} hint={item.hint} onClick={() => onChoice(item.id)} />
        ))}
        <ChoiceCard selected={choice === "custom"} title="Custom" hint="Enter amount" onClick={() => onChoice("custom")} />
      </div>
      {choice === "custom" && (
        <TextInput label="Custom budget in ₹" type="number" min={1} value={custom} onChange={(event) => onCustom(event.target.value)} />
      )}
    </div>
  );
}

export function CityPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {CITIES.map((city) => (
        <ChoiceCard key={city} selected={value === city} title={city} onClick={() => onChange(city)} />
      ))}
    </div>
  );
}

export function resolvedBudget(choice: string, custom: string): number | null {
  if (choice === "custom") {
    const amount = Number(custom);
    return amount > 0 ? amount : null;
  }
  const amount = Number(choice);
  return amount > 0 ? amount : null;
}

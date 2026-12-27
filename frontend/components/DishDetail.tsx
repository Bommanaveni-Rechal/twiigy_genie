"use client";

import { DietMark } from "@/components/DietMark";
import { Button, Spinner } from "@/components/ui";
import { DishVisual } from "@/components/FoodCard";
import { DishCard } from "@/lib/commerce";
import { ALLERGENS } from "@/lib/preferences";

function allergenLabel(id: string): string {
  return ALLERGENS.find((item) => item.id === id)?.label ?? id.replaceAll("_", " ");
}

export function DishDetail({
  dish, adding, onClose, onAdd,
}: { dish: DishCard | null; adding: boolean; onClose: () => void; onAdd: () => void }) {
  if (!dish) return null;
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/30 p-3 sm:items-center sm:p-4">
      <button type="button" className="absolute inset-0" aria-label="Close dish details" onClick={onClose} />
      <section className="relative z-10 max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-xl border border-line bg-white">
        <DishVisual cuisine={dish.cuisine} name={dish.name} className="relative aspect-[16/10] h-auto w-full" />
        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words font-display text-[clamp(1.25rem,4vw,1.5rem)] font-semibold">{dish.name}</h2>
              <p className="mt-1 text-sm text-muted">{dish.restaurant_name} · {dish.cuisine}</p>
            </div>
            <DietMark vegType={dish.veg_type} className="mt-1 h-5 w-5" />
          </div>
          <p className="text-sm text-muted">Rating {dish.restaurant_rating} · {dish.eta_minutes} min · prep {dish.prep_minutes} min</p>
          <p className="text-sm text-muted">Spice level {dish.spice_level}{dish.jain_friendly ? " · Jain-friendly" : ""}</p>
          <p className="text-sm text-muted">{dish.allergens.length ? `Allergens: ${dish.allergens.map(allergenLabel).join(", ")}` : "No listed allergens"}</p>
          <p className="text-sm font-medium">{dish.restaurant_open ? "Restaurant is open" : "Restaurant is closed"}</p>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-lg font-semibold">₹{dish.price}</p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>Close</Button>
              <Button type="button" disabled={adding || !dish.restaurant_open} onClick={onAdd}>{adding ? "Adding…" : "Add"}</Button>
            </div>
          </div>
          {adding && <Spinner label="Adding this dish to your cart." />}
        </div>
      </section>
    </div>
  );
}

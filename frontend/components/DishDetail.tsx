"use client";

import { Button, Spinner } from "@/components/ui";
import { DishVisual } from "@/components/FoodCard";
import { DishCard, vegLabel } from "@/lib/commerce";

export function DishDetail({
  dish, adding, onClose, onAdd,
}: { dish: DishCard | null; adding: boolean; onClose: () => void; onAdd: () => void }) {
  if (!dish) return null;
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/30 p-4 sm:items-center">
      <button type="button" className="absolute inset-0" aria-label="Close dish details" onClick={onClose} />
      <section className="relative z-10 w-full max-w-lg overflow-hidden rounded-xl border border-line bg-white">
        <DishVisual cuisine={dish.cuisine} name={dish.name} className="h-48" />
        <div className="space-y-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-semibold">{dish.name}</h2>
              <p className="mt-1 text-sm text-muted">{dish.restaurant_name} · {dish.cuisine}</p>
            </div>
            <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${dish.veg_type === "veg" ? "border-leaf text-leaf" : "border-danger text-danger"}`}>
              {vegLabel(dish.veg_type)}
            </span>
          </div>
          <p className="text-sm text-muted">Rating {dish.restaurant_rating} · {dish.eta_minutes} min · prep {dish.prep_minutes} min</p>
          <p className="text-sm text-muted">Spice level {dish.spice_level}{dish.jain_friendly ? " · Jain-friendly" : ""}</p>
          <p className="text-sm text-muted">{dish.allergens.length ? `Allergens: ${dish.allergens.join(", ")}` : "No listed allergens"}</p>
          <p className="text-sm font-medium">{dish.restaurant_open ? "Restaurant is open" : "Restaurant is closed"}</p>
          <div className="flex items-center justify-between gap-3 pt-2">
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

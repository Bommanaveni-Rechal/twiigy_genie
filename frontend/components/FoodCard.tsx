"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { DishCard, cuisineImage, vegLabel } from "@/lib/commerce";

export function DishVisual({ cuisine, name, className = "h-40" }: { cuisine: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={`flex items-end bg-mint px-4 py-3 ${className}`}>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-forest">{cuisine}</p>
          <p className="mt-1 line-clamp-2 font-display text-base font-semibold text-ink">{name}</p>
        </div>
      </div>
    );
  }
  return (
    <div className={`relative overflow-hidden bg-mint ${className}`}>
      <img
        src={cuisineImage(cuisine)}
        alt={`${name}, ${cuisine}`}
        className="h-full w-full object-cover"
        onError={() => setFailed(true)}
      />
    </div>
  );
}

export function FoodCard({
  dish, adding, onOpen, onAdd,
}: { dish: DishCard; adding: boolean; onOpen: () => void; onAdd: () => void }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-white transition duration-200 hover:-translate-y-0.5 hover:shadow-sm">
      <button type="button" className="text-left" onClick={onOpen}>
        <DishVisual cuisine={dish.cuisine} name={dish.name} />
        <div className="space-y-1 px-4 pt-3">
          <div className="flex items-start justify-between gap-2">
            <h2 className="line-clamp-2 font-display text-base font-semibold text-ink">{dish.name}</h2>
            <span className={`mt-0.5 shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${dish.veg_type === "veg" ? "border-leaf text-leaf" : "border-danger text-danger"}`}>
              {vegLabel(dish.veg_type)}
            </span>
          </div>
          <p className="truncate text-sm text-muted">{dish.restaurant_name}</p>
          <p className="text-sm text-muted">{dish.cuisine} · {dish.restaurant_rating} · {dish.eta_minutes} min</p>
        </div>
      </button>
      <div className="mt-auto flex items-center justify-between gap-3 px-4 py-3">
        <p className="font-semibold text-ink">₹{dish.price}</p>
        <Button type="button" className="h-10 px-4" disabled={adding || !dish.restaurant_open} onClick={onAdd}>
          {adding ? "Adding…" : dish.restaurant_open ? "Add" : "Closed"}
        </Button>
      </div>
    </article>
  );
}

"use client";

import { useState } from "react";
import { DietMark } from "@/components/DietMark";
import { Button } from "@/components/ui";
import { DishCard, cuisineImage } from "@/lib/commerce";

export function DishVisual({ cuisine, name, className = "absolute inset-y-0 left-0 w-[32%] sm:relative sm:aspect-[16/9] sm:w-full" }: { cuisine: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const [fallback, setFallback] = useState(false);
  const combo = /^(Masala Dosa|Idli Sambar) \(Combo\)$/i.test(name);
  const slug = (combo ? name.replace(/[()]/g, "") : name.replace(/ \([^)]+\)$/, ""))
    .trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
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
    <div className={`overflow-hidden bg-mint ${className}`}>
      <img
        loading="lazy"
        src={fallback ? cuisineImage(cuisine) : `/dishes/${slug}.jpg`}
        alt={`${name}, ${cuisine}`}
        className="h-full w-full object-cover"
        onError={() => fallback ? setFailed(true) : setFallback(true)}
      />
    </div>
  );
}

export function FoodCard({
  dish, adding, onOpen, onAdd,
}: { dish: DishCard; adding: boolean; onOpen: () => void; onAdd: () => void }) {
  return (
    <article className="relative flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-white transition duration-200 hover:-translate-y-0.5 hover:shadow-sm">
      <button type="button" className="text-left max-sm:pl-[32%]" onClick={onOpen}>
        <DishVisual cuisine={dish.cuisine} name={dish.name} />
        <div className="space-y-1 px-3 pt-3 sm:px-4">
          <div className="flex items-start justify-between gap-2">
            <h2 className="line-clamp-2 font-display text-base font-semibold text-ink">{dish.name}</h2>
            <DietMark vegType={dish.veg_type} className="mt-0.5 h-4 w-4" />
          </div>
          <p className="truncate text-xs text-muted sm:text-sm">{dish.restaurant_name}</p>
          <p className="text-xs text-muted sm:text-sm">{dish.cuisine} · {dish.restaurant_rating} · {dish.eta_minutes} min</p>
        </div>
      </button>
      <div className="mt-auto flex items-center justify-between gap-2 px-3 py-2 max-sm:ml-[32%] sm:px-4 sm:py-3">
        <p className="font-semibold text-ink">₹{dish.price}</p>
        <Button type="button" className="min-w-16 px-3" disabled={adding || !dish.restaurant_open} onClick={onAdd}>
          {adding ? "Adding…" : dish.restaurant_open ? "Add" : "Closed"}
        </Button>
      </div>
    </article>
  );
}

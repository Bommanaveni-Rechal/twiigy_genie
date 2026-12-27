"use client";

import { useState } from "react";
import { cuisineImage } from "@/lib/commerce";

export function CuisineCard({
  name, selected, onClick,
}: { name: string; selected: boolean; onClick: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`group w-36 shrink-0 overflow-hidden rounded-xl border bg-white text-left transition duration-200 sm:w-auto ${
        selected ? "border-leaf ring-2 ring-leaf/30" : "border-line hover:border-forest hover:shadow-sm"
      }`}
    >
      <div className="relative h-24 overflow-hidden bg-mint">
        {!failed ? (
          <img
            src={cuisineImage(name)}
            alt={name}
            className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="flex h-full items-end px-3 py-2 text-xs font-medium uppercase tracking-wide text-forest">{name}</div>
        )}
        {selected && <span className="absolute right-2 top-2 rounded-full bg-forest px-2 py-0.5 text-[10px] font-semibold text-white">Selected</span>}
      </div>
      <p className={`px-3 py-2 text-sm font-semibold ${selected ? "text-forest" : "text-ink"}`}>{name}</p>
    </button>
  );
}

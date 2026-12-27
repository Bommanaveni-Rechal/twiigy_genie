"use client";

import { CuisineCard } from "@/components/CuisineCard";
import { DietMark } from "@/components/DietMark";
import { Chip } from "@/components/ui";
import { CUISINES, DiscoverFilters, DietFilter } from "@/lib/commerce";

const ETA_OPTIONS = [["", "Any"], ["20", "Under 20"], ["30", "Under 30"], ["45", "Under 45"]] as const;
const RATING_OPTIONS = [["", "Any rating"], ["4", "4.0+"], ["4.5", "4.5+"]] as const;

export function DiscoverFiltersBar({
  filters, cuisines, priceMax, onFilters, onCuisines,
}: {
  filters: DiscoverFilters;
  cuisines: string[];
  priceMax: number;
  onFilters: (next: DiscoverFilters) => void;
  onCuisines: (next: string[]) => void;
}) {
  const sliderValue = filters.maxPrice ? Number(filters.maxPrice) : priceMax;

  function toggleCuisine(name: string) {
    onCuisines(cuisines.includes(name) ? cuisines.filter((item) => item !== name) : [...cuisines, name]);
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Dietary</p>
        <div className="inline-flex rounded-xl border border-line bg-white p-1">
          {([["all", "All"], ["veg", "Veg"], ["nonveg", "Non-veg"]] as [DietFilter, string][]).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => onFilters({ ...filters, diet: value })}
              aria-label={label}
              className={`inline-flex h-9 items-center justify-center rounded-lg px-3 text-sm font-medium ${filters.diet === value ? "bg-forest text-white" : "text-ink hover:bg-ivory"}`}
            >
              {value === "all" ? label : <DietMark vegType={value === "veg" ? "veg" : "nonveg"} invert={filters.diet === value} />}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Cuisine</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {CUISINES.map((item) => (
            <CuisineCard key={item} name={item} selected={cuisines.includes(item)} onClick={() => toggleCuisine(item)} />
          ))}
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Price</p>
          <p className="text-sm text-ink">{filters.maxPrice ? `Under ₹${filters.maxPrice}` : "Any price"}</p>
        </div>
        <input
          type="range"
          min={100}
          max={priceMax}
          step={25}
          value={sliderValue}
          onChange={(event) => {
            const value = Number(event.target.value);
            onFilters({ ...filters, maxPrice: value >= priceMax ? "" : String(value) });
          }}
          className="h-2 w-full cursor-pointer"
          aria-label="Maximum dish price"
        />
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Delivery time</p>
        <div className="flex flex-wrap gap-2">
          {ETA_OPTIONS.map(([value, label]) => (
            <Chip key={label} selected={filters.maxEta === value} label={label} onClick={() => onFilters({ ...filters, maxEta: value })} />
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Rating</p>
        <div className="flex flex-wrap gap-2">
          {RATING_OPTIONS.map(([value, label]) => (
            <Chip key={label} selected={filters.minRating === value} label={label} onClick={() => onFilters({ ...filters, minRating: value })} />
          ))}
        </div>
      </div>
    </div>
  );
}

import { Dish, RestaurantHit, api } from "./api";

export const CUISINES = [
  "South Indian",
  "North Indian",
  "Chinese",
  "Street Food",
  "Healthy",
  "Desserts",
  "Biryani",
  "Seafood",
] as const;

export const CUISINE_IMAGES: Record<string, string> = {
  "South Indian": "/cuisines/south-indian.jpg",
  "North Indian": "/cuisines/north-indian.jpg",
  Chinese: "/cuisines/chinese.jpg",
  "Street Food": "/cuisines/street-food.jpg",
  Healthy: "/cuisines/healthy.jpg",
  Desserts: "/cuisines/desserts.jpg",
  Biryani: "/cuisines/biryani.jpg",
  Seafood: "/cuisines/seafood.jpg",
};

export type DietFilter = "all" | "veg" | "nonveg";

export type DiscoverFilters = {
  diet: DietFilter;
  maxEta: string;
  minRating: string;
  maxPrice: string;
};

export const EMPTY_FILTERS: DiscoverFilters = { diet: "all", maxEta: "", minRating: "", maxPrice: "" };

export type DishCard = Dish & {
  restaurant_name: string;
  cuisine: string;
  restaurant_rating: number;
  restaurant_open: boolean;
};

const MESSAGES: Record<string, string> = {
  DIET: "This dish does not match your diet.",
  ALLERGEN: "This dish contains an allergen from your profile.",
  ALLERGEN_UNKNOWN: "This dish has incomplete allergen information, so it cannot be added.",
  OVER_BUDGET: "This cart is over your saved budget.",
  MULTIPLE_RESTAURANTS: "Your cart already has items from another restaurant. Clear the cart to switch.",
  RESTAURANT_CLOSED: "This restaurant is closed.",
  ITEM_UNAVAILABLE: "This dish is unavailable.",
  DISH_NOT_FOUND: "That dish could not be found.",
  EMPTY_CART: "Your cart is empty.",
  ADDRESS_REQUIRED: "Add a delivery location before previewing an order.",
  MAP_LOOKUP_FAILED: "Could not look up that location on OpenStreetMap. Try again.",
  HIGH_VALUE_APPROVAL_REQUIRED: "This order is above ₹2,000 and needs your approval.",
  CONFIRMATION_NOT_FOUND: "Preview this order again before confirming.",
  CONFIRMATION_USED: "This preview was already used. Preview the order again.",
  CONFIRMATION_EXPIRED: "This preview expired. Preview the order again.",
  CART_CHANGED: "The cart changed after the preview. Preview the order again.",
  QUANTITY: "Choose a quantity between 1 and 20.",
  UNAUTHENTICATED: "Sign in again to continue.",
  GROUP_NOT_FOUND: "That group was not found.",
  GROUP_EXPIRED: "That group link has expired.",
  "Request failed": "Something went wrong. Try again.",
};

export function commerceMessage(code: string): string {
  return MESSAGES[code] ?? code;
}

export function vegLabel(vegType: string): string {
  if (vegType === "veg") return "Veg";
  if (vegType === "egg") return "Egg";
  return "Non-veg";
}

export function cuisineImage(cuisine: string): string {
  return CUISINE_IMAGES[cuisine] ?? "/cuisines/south-indian.jpg";
}

export function matchCuisineQuery(query: string): string | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  return CUISINES.find((item) => item.toLowerCase() === needle) ?? null;
}

export function queryString(filters: DiscoverFilters, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams(extra);
  if (filters.diet === "veg") params.set("veg", "true");
  if (filters.diet === "nonveg") params.set("veg", "false");
  if (filters.maxEta) params.set("max_eta", filters.maxEta);
  if (filters.minRating) params.set("min_rating", filters.minRating);
  if (filters.maxPrice) params.set("max_price", filters.maxPrice);
  return params.toString();
}

function mergeHits(groups: RestaurantHit[][]): RestaurantHit[] {
  const merged = new Map<string, RestaurantHit>();
  for (const rows of groups) {
    for (const row of rows) {
      const current = merged.get(row.id);
      if (!current) {
        merged.set(row.id, { ...row, dishes: [...row.dishes] });
        continue;
      }
      const seen = new Set(current.dishes.map((dish) => dish.id));
      current.dishes.push(...row.dishes.filter((dish) => !seen.has(dish.id)));
    }
  }
  return [...merged.values()].sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
}

export async function searchDiscover(filters: DiscoverFilters, cuisines: string[], q: string): Promise<RestaurantHit[]> {
  const cuisineQuery = matchCuisineQuery(q);
  const selected = cuisines.length ? cuisines : cuisineQuery ? [cuisineQuery] : [...CUISINES];
  const targets = cuisineQuery && cuisines.length
    ? selected.filter((item) => item === cuisineQuery)
    : selected;
  if (!targets.length) return [];
  const extra: Record<string, string> = {};
  if (q && !cuisineQuery) extra.q = q;
  if (targets.length === 1) {
    extra.cuisine = targets[0];
    return api<RestaurantHit[]>("/api/restaurants?" + queryString(filters, extra));
  }
  const groups = await Promise.all(
    targets.map((item) => api<RestaurantHit[]>("/api/restaurants?" + queryString(filters, { ...extra, cuisine: item }))),
  );
  return mergeHits(groups);
}

export function flattenDishes(rows: RestaurantHit[]): DishCard[] {
  return rows
    .flatMap((row) =>
      row.dishes.map((dish) => ({
        ...dish,
        restaurant_name: row.name,
        cuisine: row.cuisine,
        restaurant_rating: row.rating,
        restaurant_open: row.is_open,
      })),
    )
    .sort((a, b) => b.rating - a.rating || a.price - b.price);
}

export function activeFilterLabels(filters: DiscoverFilters, cuisines: string[], query: string): string[] {
  const labels: string[] = [];
  if (query) labels.push(`Search: ${query}`);
  if (filters.diet === "veg") labels.push("Vegetarian");
  if (filters.diet === "nonveg") labels.push("Non-vegetarian");
  cuisines.forEach((item) => labels.push(item));
  if (filters.maxPrice) labels.push(`Under ₹${filters.maxPrice}`);
  if (filters.maxEta) labels.push(`Under ${filters.maxEta} min`);
  if (filters.minRating) labels.push(`${filters.minRating}+ rating`);
  return labels;
}

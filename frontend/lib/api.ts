export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export function token(): string {
  return typeof window === "undefined" ? "" : localStorage.getItem("twiggy_token") ?? "";
}

export function setToken(value: string) {
  localStorage.setItem("twiggy_token", value);
}

export function clearToken() {
  localStorage.removeItem("twiggy_token");
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (token()) headers.Authorization = `Bearer ${token()}`;
  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(init.json);
  }
  let lastError = "Request failed";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(API + path, { ...init, headers });
      if ((response.status === 502 || response.status === 503) && attempt < 2) {
        lastError = "The server is waking up. Retrying.";
        await wait(1500 * (attempt + 1));
        continue;
      }
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) {
        if (token() && path !== "/api/auth/login") clearToken();
        throw new Error(body?.detail?.error ?? "UNAUTHENTICATED");
      }
      if (!response.ok) throw new Error(body?.detail?.error ?? "Request failed");
      return body as T;
    } catch (err) {
      if (err instanceof Error && err.message !== "Failed to fetch" && err.name !== "TypeError") throw err;
      lastError = "Could not reach the server. If the site just woke up, wait a minute and try again.";
      if (attempt < 2) {
        await wait(1500 * (attempt + 1));
        continue;
      }
    }
  }
  throw new Error(lastError);
}

export type Dish = {
  id: string;
  name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  rating: number;
  prep_minutes: number;
  restaurant_id: string;
  eta_minutes: number;
  safe_for_you: boolean;
};

export type RestaurantHit = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  eta_minutes: number;
  dishes: Dish[];
};

export type MenuResponse = {
  restaurant: { id: string; name: string; cuisine: string; rating: number; is_open: boolean };
  dishes: Dish[];
};

export type Cart = {
  cart_id: string;
  restaurant: { id?: string; name: string; cuisine?: string; rating?: number; is_open?: boolean } | null;
  items: { dish_id: string; name: string; quantity: number; unit_price: number; subtotal: number }[];
  total: number;
  delivery_fee?: number;
  taxes?: number;
  eta_minutes: number | null;
  validation: string;
};

export type Preview = Cart & { confirmation_id: string; delivery_address: string; expires_at?: string };
export type Order = {
  order_id: string;
  status: string;
  restaurant: { id?: string; name: string };
  items: { dish_id?: string; name: string; quantity: number; unit_price?: number; subtotal?: number }[];
  total: number;
  eta_minutes: number;
  delivery_address?: string;
  history?: { from: string | null; to: string; at: string }[];
};
export type Receipt = {
  order_id: string;
  status: string;
  restaurant: { id?: string; name: string };
  customer: { name: string; email: string };
  items: { dish_id?: string; name: string; quantity: number; unit_price?: number; subtotal?: number }[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  discounts: number;
  total: number;
  fulfilment: string;
  delivery_address: string;
  payment: { method: string | null; status: string; note: string };
  placed_at: string;
  eta_minutes: number;
  tracking: string;
  notifications: { channel: string; status: string; detail: string }[];
};

export type Me = {
  id: string;
  name: string;
  email: string;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  diet: string;
  allergens: string[];
  default_budget: number | null;
  usual_order: { restaurant: string } | null;
};

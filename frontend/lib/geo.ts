import { api } from "@/lib/api";

export type GeoPlace = {
  label: string;
  display_name: string;
  latitude: number;
  longitude: number;
  city: string | null;
};

export const CITY_CENTERS: Record<string, [number, number]> = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
};

export function cityCenter(city: string): [number, number] {
  return CITY_CENTERS[city] ?? CITY_CENTERS.Bengaluru;
}

export async function searchPlaces(query: string, city: string): Promise<GeoPlace[]> {
  const params = new URLSearchParams({ q: query, city });
  const body = await api<{ results: GeoPlace[] }>("/api/geo/search?" + params.toString());
  return body.results;
}

export async function reversePlace(latitude: number, longitude: number): Promise<GeoPlace> {
  const params = new URLSearchParams({ lat: String(latitude), lng: String(longitude) });
  return api<GeoPlace>("/api/geo/reverse?" + params.toString());
}

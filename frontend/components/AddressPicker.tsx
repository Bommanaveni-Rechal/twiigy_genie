"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { cityCenter, GeoPlace, reversePlace, searchPlaces } from "@/lib/geo";

const AddressMap = dynamic(() => import("@/components/AddressMap"), {
  ssr: false,
  loading: () => <div className="grid h-56 place-items-center rounded-xl border border-line bg-mint text-sm text-muted">Loading OpenStreetMap…</div>,
});

export function AddressPicker({
  city,
  address,
  latitude,
  longitude,
  error,
  onCity,
  onAddressText,
  onChange,
}: {
  city: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  error?: string;
  onCity?: (city: string) => void;
  onAddressText?: (address: string) => void;
  onChange: (next: { address: string; latitude: number; longitude: number; city?: string | null }) => void;
}) {
  const fallback = cityCenter(city);
  const lat = latitude ?? fallback[0];
  const lng = longitude ?? fallback[1];
  const [query, setQuery] = useState(address);
  const [results, setResults] = useState<GeoPlace[]>([]);
  const [busy, setBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const allowSearch = useRef(false);

  useEffect(() => {
    setQuery(address);
  }, [address]);

  useEffect(() => {
    if (!allowSearch.current) {
      setResults([]);
      return;
    }
    const needle = query.trim();
    if (needle.length < 3) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setBusy(true);
      searchPlaces(needle, city).then((rows) => {
        setResults(rows);
        setLookupError(rows.length ? "" : "No matching OpenStreetMap places found.");
      }).catch(() => {
        setResults([]);
        setLookupError("Could not search OpenStreetMap. Try again.");
      }).finally(() => setBusy(false));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [query, city]);

  function applyPlace(place: GeoPlace) {
    allowSearch.current = false;
    setQuery(place.label);
    setResults([]);
    setLookupError("");
    if (place.city && onCity) onCity(place.city);
    onChange({ address: place.label, latitude: place.latitude, longitude: place.longitude, city: place.city });
  }

  async function pickPoint(nextLat: number, nextLng: number) {
    setBusy(true);
    setLookupError("");
    try {
      applyPlace(await reversePlace(nextLat, nextLng));
    } catch {
      setLookupError("Could not read that map location. Try another pin.");
      onChange({ address: address || `${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}`, latitude: nextLat, longitude: nextLng });
    } finally {
      setBusy(false);
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLookupError("This browser cannot share your current location.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (position) => { void pickPoint(position.coords.latitude, position.coords.longitude); },
      () => {
        setBusy(false);
        setLookupError("Allow location access, or search and pin the address on the map.");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-sm font-medium text-ink">Delivery address</span>
        <span className="relative mt-2 block">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-forest" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          </span>
          <input
            className="h-12 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-sm outline-none focus:border-forest"
            value={query}
            onChange={(event) => {
              const value = event.target.value;
              allowSearch.current = true;
              setQuery(value);
              setLookupError("");
              onAddressText?.(value);
            }}
            placeholder="Search with OpenStreetMap"
            autoComplete="street-address"
            aria-label="Search delivery address"
          />
        </span>
      </label>
      {results.length > 0 && (
        <ul className="max-h-40 overflow-y-auto rounded-xl border border-line bg-white">
          {results.map((place) => (
            <li key={`${place.latitude}-${place.longitude}-${place.label}`}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-ivory"
                onClick={() => applyPlace(place)}
              >
                {place.display_name || place.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">Search, tap the map, or drag the pin. Map data from OpenStreetMap.</p>
        <button type="button" className="text-sm font-medium text-forest" onClick={useCurrentLocation}>Use current location</button>
      </div>
      <AddressMap latitude={lat} longitude={lng} onPick={(nextLat, nextLng) => { void pickPoint(nextLat, nextLng); }} />
      {busy && <p className="text-sm text-muted" role="status">Looking up this location on OpenStreetMap.</p>}
      {(error || lookupError) && <p className="text-sm text-danger">{error || lookupError}</p>}
    </div>
  );
}

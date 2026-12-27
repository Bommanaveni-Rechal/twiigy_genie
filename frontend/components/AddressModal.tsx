"use client";

import { FormEvent, useState } from "react";
import { AddressPicker } from "@/components/AddressPicker";
import { GenieStill } from "@/components/GenieStill";
import { Me, api } from "@/lib/api";
import { searchPlaces } from "@/lib/geo";
import { CITIES, authMessage } from "@/lib/preferences";

export function AddressModal({
  me,
  onSaved,
  onClose,
}: {
  me: Me;
  onSaved: (profile: Me) => void;
  onClose: () => void;
}) {
  const [city, setCity] = useState(me.city || "Bengaluru");
  const [address, setAddress] = useState(me.address || "");
  const [latitude, setLatitude] = useState<number | null>(me.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(me.longitude ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    const nextAddress = address.trim();
    if (!nextAddress) {
      setError("Search or pin a delivery address on the map.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let nextLat = latitude;
      let nextLng = longitude;
      let nextCity = city;
      let savedAddress = nextAddress;
      const addressChanged = nextAddress !== (me.address || "").trim();
      const coordsChanged = nextLat !== (me.latitude ?? null) || nextLng !== (me.longitude ?? null);
      if (nextLat == null || nextLng == null || (addressChanged && !coordsChanged)) {
        const matches = await searchPlaces(nextAddress, city);
        if (matches[0]) {
          nextLat = matches[0].latitude;
          nextLng = matches[0].longitude;
          savedAddress = matches[0].label || nextAddress;
          if (matches[0].city) nextCity = matches[0].city;
        } else if (nextLat == null || nextLng == null) {
          setError("Pick a matching OpenStreetMap result or pin the location on the map.");
          setBusy(false);
          return;
        }
      }
      const updated = await api<Me>("/api/me", {
        method: "PUT",
        json: {
          diet: me.diet,
          city: nextCity,
          allergens: me.allergens,
          address: savedAddress,
          latitude: nextLat,
          longitude: nextLng,
          default_budget: me.default_budget,
        },
      });
      onSaved(updated);
    } catch (err) {
      setError(authMessage(err instanceof Error ? err.message : "Request failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 px-3 py-4 sm:items-center sm:px-4 sm:py-6">
      <div className="relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-[28px] bg-white p-4 shadow-xl sm:p-7">
        <button
          type="button"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-lg text-muted hover:bg-ivory"
          aria-label="Close delivery location"
          onClick={onClose}
        >
          ×
        </button>
        <div className="flex items-center gap-4">
          <div className="relative h-16 w-16 shrink-0">
            <GenieStill pose="wave" className="h-full w-full" />
            <span className="absolute -right-1 bottom-1 grid h-7 w-7 place-items-center rounded-full bg-[#e24b4b] text-white shadow-md" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z" /></svg>
            </span>
          </div>
          <div>
            <p className="text-sm font-medium text-muted">Welcome to Twiggy Genie</p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-ink">Where should we deliver?</h2>
            <p className="mt-1 text-sm leading-6 text-muted">Search OpenStreetMap or pin your delivery location.</p>
          </div>
        </div>
        <form className="mt-5" onSubmit={save}>
          <label className="block">
            <span className="text-sm font-medium text-ink">Select your city</span>
            <span className="relative mt-2 block">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-forest" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5z" /></svg>
              </span>
              <select
                className="h-12 w-full appearance-none rounded-xl border border-line bg-white pl-10 pr-10 text-sm outline-none focus:border-forest"
                value={city}
                onChange={(event) => {
                  setCity(event.target.value);
                  setLatitude(null);
                  setLongitude(null);
                }}
              >
                {CITIES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true">▾</span>
            </span>
          </label>

          <div className="mt-4">
            <AddressPicker
              city={city}
              address={address}
              latitude={latitude}
              longitude={longitude}
              error={error}
              onCity={setCity}
              onAddressText={setAddress}
              onChange={(next) => {
                setAddress(next.address);
                setLatitude(next.latitude);
                setLongitude(next.longitude);
                setError("");
              }}
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="mt-5 flex h-12 w-full items-center justify-center rounded-xl bg-forest text-sm font-semibold text-white hover:bg-forestHover disabled:opacity-50"
          >
            {busy ? "Saving delivery location…" : "Save delivery location →"}
          </button>
          <p className="mt-3 text-center text-xs text-muted">You can change your address anytime from your profile.</p>
        </form>
      </div>
    </div>
  );
}

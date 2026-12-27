"use client";

import { useEffect, useState } from "react";
import { AddressModal } from "@/components/AddressModal";
import { Me, api, token } from "@/lib/api";

const DISMISS_KEY = "twiggy_address_prompt_dismissed";

export function requestAddressPrompt() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(DISMISS_KEY);
  window.dispatchEvent(new Event("twiggy-need-address"));
}

export function AddressGate() {
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!token()) return;
    api<Me>("/api/me").then((profile) => {
      setMe(profile);
      const dismissed = sessionStorage.getItem(DISMISS_KEY) === "1";
      setOpen(!profile.address.trim() && !dismissed);
    }).catch(() => {});

    function reopen() {
      api<Me>("/api/me").then((profile) => {
        setMe(profile);
        setOpen(true);
      }).catch(() => {});
    }
    window.addEventListener("twiggy-need-address", reopen);
    return () => window.removeEventListener("twiggy-need-address", reopen);
  }, []);

  if (!open || !me) return null;
  return (
    <AddressModal
      me={me}
      onSaved={(profile) => {
        setMe(profile);
        setOpen(false);
        sessionStorage.removeItem(DISMISS_KEY);
        window.dispatchEvent(new Event("twiggy-address-saved"));
      }}
      onClose={() => {
        sessionStorage.setItem(DISMISS_KEY, "1");
        setOpen(false);
      }}
    />
  );
}

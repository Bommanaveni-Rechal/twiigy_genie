"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AddressGate, requestAddressPrompt } from "@/components/AddressGate";
import { DiscoverVoice } from "@/components/DiscoverVoice";
import { Cart, Me, api, clearToken, token } from "@/lib/api";
import { getActiveGroup } from "@/lib/groupSession";

const LINKS = [
  { href: "/", label: "Genie", short: "Genie", icon: GenieIcon },
  { href: "/discover", label: "Discover", short: "Discover", icon: SearchIcon },
  { href: "/orders", label: "Orders", short: "Orders", icon: OrdersIcon },
  { href: "/group", label: "Group Order", short: "Group Order", icon: GroupIcon },
];

export function AppNav({ cartCount, onCart }: { cartCount?: number; onCart?: () => void }) {
  const path = usePathname();
  const router = useRouter();
  const [voiceSlot, setVoiceSlot] = useState<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [count, setCount] = useState(cartCount ?? 0);
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [groupCode, setGroupCode] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => { if (cartCount != null) setCount(cartCount); }, [cartCount]);

  useEffect(() => {
    setSignedIn(Boolean(token()));
    const match = path.match(/^\/group\/([^/]+)/);
    if (match && match[1] !== "cart") setGroupCode(match[1].toUpperCase());
    else if (path === "/group") setGroupCode(getActiveGroup());
    else if (path === "/discover") setGroupCode((new URLSearchParams(window.location.search).get("group") || "").toUpperCase());
    else setGroupCode("");
    function syncGroup() {
      const match = path.match(/^\/group\/([^/]+)/);
      if (match && match[1] !== "cart") setGroupCode(match[1].toUpperCase());
      else if (path === "/group") setGroupCode(getActiveGroup());
      else if (path === "/discover") setGroupCode((new URLSearchParams(window.location.search).get("group") || "").toUpperCase());
      else setGroupCode("");
    }
    window.addEventListener("twiggy-group-changed", syncGroup);
    return () => window.removeEventListener("twiggy-group-changed", syncGroup);
  }, [path]);

  useEffect(() => {
    if (!token()) return;
    function loadProfile() {
      api<Me>("/api/me").then((profile) => {
        setMe(profile);
        setName(profile.name);
      }).catch(() => {});
    }
    function loadCount() {
      if (groupCode) {
        api<{ items: { quantity: number }[] }>("/api/groups/" + groupCode).then((group) => {
          setCount(group.items.reduce((sum, item) => sum + item.quantity, 0));
        }).catch(() => {});
        return;
      }
      if (cartCount != null) return;
      api<Cart>("/api/cart").then((cart) => {
        setCount(cart.items.reduce((sum, item) => sum + item.quantity, 0));
      }).catch(() => {});
    }
    loadProfile();
    loadCount();
    window.addEventListener("twiggy-address-saved", loadProfile);
    window.addEventListener("twiggy-voice-cart", loadCount);
    return () => {
      window.removeEventListener("twiggy-address-saved", loadProfile);
      window.removeEventListener("twiggy-voice-cart", loadCount);
    };
  }, [cartCount, path, groupCode]);

  useEffect(() => {
    function close(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setEditingName(false);
        setError("");
      }
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function openCart() {
    if (onCart) onCart();
    else if (groupCode) router.push("/group/" + groupCode + "/cart");
    else router.push("/?cart=1");
  }

  async function saveName(event: FormEvent) {
    event.preventDefault();
    if (!me || !name.trim()) {
      setError("Enter your name.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const updated = await api<Me>("/api/me", {
        method: "PUT",
        json: {
          name: name.trim(),
          diet: me.diet,
          city: me.city,
          allergens: me.allergens,
          address: me.address,
          default_budget: me.default_budget,
        },
      });
      setMe(updated);
      setName(updated.name);
      setEditingName(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your name.");
    }
    setSaving(false);
  }

  return (
    <>
      <AddressGate />
      <header className="sticky top-0 z-20 pt-[clamp(0.5rem,1.5vw,0.75rem)]">
        <div className="page-shell rounded-[28px] border border-[#e4efd8] bg-white/95 px-2 py-2 shadow-sm backdrop-blur sm:px-3">
          <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 pr-1 lg:max-w-[13rem] lg:flex-none">
            <Link href="/" aria-label="Twiggy Genie" className="shrink-0">
              <img src="/brand/genie-wave.png" alt="" className="h-9 w-9 object-contain" />
            </Link>
            <div className="min-w-0">
              <Link href="/" className="block whitespace-nowrap font-display text-sm font-semibold leading-tight text-forest">Twiggy Genie</Link>
              <button
                type="button"
                className="-mb-3 flex h-11 max-w-full items-start gap-1 pt-1 text-left text-xs leading-tight text-muted hover:text-forest"
                onClick={() => requestAddressPrompt()}
                aria-label="Change delivery address"
              >
                <PinIcon />
                <span className="truncate">{me?.address?.trim() || me?.city || "Add address"}</span>
              </button>
            </div>
          </div>
          <nav className="hidden min-w-0 flex-1 items-center justify-center gap-1 lg:flex">
            {LINKS.map((link) => {
              const active = link.href === "/" ? path === "/" : path === link.href || path.startsWith(link.href + "/");
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-2 text-sm font-medium ${active ? "bg-[#e7f6d8] text-forest" : "text-ink/80 hover:bg-[#f4f0e4]"}`}
                >
                  <Icon />
                  <span className="whitespace-nowrap">{link.label}</span>
                </Link>
              );
            })}
          </nav>
          <div ref={setVoiceSlot} className="hidden lg:block" />
          <button type="button" className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full text-forest hover:bg-[#f4f0e4]" onClick={openCart} aria-label="Open cart">
            <CartIcon />
            {count > 0 && <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#e24b4b] px-1 text-[10px] font-semibold text-white">{count}</span>}
          </button>
          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              className="flex items-center gap-1 rounded-full py-1 pl-1 pr-2 hover:bg-[#f4f0e4]"
              onClick={() => setOpen((value) => !value)}
              aria-label="Open profile menu"
              aria-expanded={open}
            >
              <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e7f6d8] text-sm font-semibold text-forest">
                {(me?.name || "U").slice(0, 1).toUpperCase()}
              </span>
              <span className="text-muted">▾</span>
            </button>
            {open && (
              <div className="absolute right-0 mt-2 w-[min(16rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-white p-3 shadow-lg">
                <div className="border-b border-line px-2 pb-3">
                  <p className="truncate text-sm font-semibold text-ink">{me?.name || "Your profile"}</p>
                  <p className="truncate text-xs text-muted">{me?.email}</p>
                </div>
                {editingName ? (
                  <form className="mt-3 space-y-2 px-1" onSubmit={saveName}>
                    <input className="h-10 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-forest" value={name} onChange={(event) => setName(event.target.value)} aria-label="Edit name" />
                    {error && <p className="text-xs text-danger">{error}</p>}
                    <div className="flex gap-2">
                      <button type="submit" className="rounded-full bg-forest px-3 py-1 text-xs font-semibold text-white" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
                      <button type="button" className="text-xs text-muted" onClick={() => { setEditingName(false); setName(me?.name || ""); setError(""); }}>Cancel</button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-2 space-y-1">
                    <button type="button" className="flex w-full items-center gap-2 min-h-11 rounded-xl px-2 py-2 text-left text-sm hover:bg-[#f4f0e4]" onClick={() => setEditingName(true)}>Edit name</button>
                    <Link href="/profile" className="flex w-full items-center gap-2 min-h-11 rounded-xl px-2 py-2 text-sm hover:bg-[#f4f0e4]" onClick={() => setOpen(false)}>Preferences</Link>
                    <button type="button" className="flex w-full items-center gap-2 min-h-11 rounded-xl px-2 py-2 text-left text-sm hover:bg-[#f4f0e4]" onClick={() => { setOpen(false); requestAddressPrompt(); }}>Address</button>
                    <button type="button" className="flex w-full items-center gap-2 min-h-11 rounded-xl px-2 py-2 text-left text-sm hover:bg-[#f4f0e4]" onClick={() => { clearToken(); router.replace("/login"); }}>Sign Out</button>
                  </div>
                )}
              </div>
            )}
          </div>
          </div>
        </div>
      </header>
      <div className="mobile-dock fixed inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-line bg-white px-2 pt-2 shadow-[0_-4px_16px_rgba(23,76,60,0.06)] lg:contents">
          <nav aria-label="Main navigation" className="grid min-w-0 flex-1 grid-cols-[1fr_1fr_1fr_1.3fr] gap-1 sm:grid-cols-4 lg:hidden">
            {LINKS.map((link) => {
              const active = link.href === "/" ? path === "/" : path === link.href || path.startsWith(link.href + "/");
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center justify-center h-14 gap-1 rounded-2xl [&_svg]:h-5 [&_svg]:w-5 text-[11px] min-[360px]:text-xs font-medium ${active ? "bg-[#e7f6d8] text-forest" : "text-ink/80 hover:bg-[#f4f0e4]"}`}
                >
                  <span className="grid h-6 place-items-center"><Icon /></span>
                  <span className="leading-3 sm:whitespace-nowrap">{link.short}</span>
                </Link>
              );
            })}
          </nav>
      {signedIn && (
        <DiscoverVoice
          groupCode={groupCode || undefined}
          cartCount={count}
          onCart={openCart}
          desktopSlot={voiceSlot}
          onChanged={() => {
            if (groupCode) {
              api<{ items: { quantity: number }[] }>("/api/groups/" + groupCode).then((group) => {
                setCount(group.items.reduce((sum, item) => sum + item.quantity, 0));
              }).catch(() => {});
            } else {
              api<Cart>("/api/cart").then((cart) => {
                setCount(cart.items.reduce((sum, item) => sum + item.quantity, 0));
              }).catch(() => {});
            }
          }}
        />
      )}
      </div>
    </>
  );
}

function GenieIcon() {
  return <img src="/brand/genie-wave.png" alt="" className="h-6 w-6 scale-150 object-contain lg:h-4 lg:w-4" />;
}
function SearchIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6" /><path d="m20 20-3.5-3.5" /></svg>;
}
function OrdersIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M7 4h10v16H7z" /><path d="M9 8h6M9 12h6M9 16h4" /></svg>;
}
function GroupIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="9" cy="9" r="2.5" /><circle cx="16" cy="10" r="2" /><path d="M4.5 18c.8-2.4 2.6-3.6 4.5-3.6s3.7 1.2 4.5 3.6" /><path d="M14 14.8c1.5.2 2.8 1.2 3.5 3.2" /></svg>;
}
function CartIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 7h15l-1.4 8.2a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.6L5.2 4H3" /><circle cx="10" cy="20" r="1.3" /><circle cx="17" cy="20" r="1.3" /></svg>;
}
function PinIcon() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" /><circle cx="12" cy="10" r="2.2" /></svg>;
}

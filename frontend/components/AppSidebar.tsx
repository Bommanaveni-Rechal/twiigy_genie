"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AddressGate } from "@/components/AddressGate";
import { clearToken } from "@/lib/api";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/orders", label: "My Orders" },
  { href: "/discover", label: "Discover" },
  { href: "/profile", label: "Profile" },
  { href: "/group", label: "Group" },
];

export function AppSidebar({
  cartCount, onCart, userName,
}: {
  cartCount?: number;
  onCart?: () => void;
  userName?: string;
}) {
  const path = usePathname();
  const router = useRouter();
  return (
    <>
      <AddressGate />
      <aside className="flex w-full shrink-0 flex-col bg-forest text-white lg:h-screen lg:w-[92px]">
        <div className="flex items-center justify-between gap-3 px-4 py-4 lg:flex-col lg:px-3 lg:py-5">
          <Link href="/" className="flex flex-col items-center gap-1 text-center">
            <img src="/brand/genie-call-icon.png" alt="" className="h-10 w-10 object-contain" />
            <span className="font-display text-[11px] font-semibold leading-tight">Twiggy Genie</span>
          </Link>
          <div className="flex items-center gap-2 lg:hidden">
            {onCart && (
              <button type="button" className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold" onClick={onCart}>
                Cart{cartCount ? ` · ${cartCount}` : ""}
              </button>
            )}
            <button type="button" className="text-xs text-white/80" onClick={() => { clearToken(); router.replace("/login"); }}>Sign out</button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:mt-4 lg:flex-1 lg:flex-col lg:overflow-visible lg:px-2">
          {LINKS.map((link) => {
            const active = path === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium lg:px-2 lg:text-center lg:text-[11px] ${active ? "bg-[#b7e08a] text-forest" : "text-white/85 hover:bg-white/10"}`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto hidden px-3 pb-5 text-center lg:block">
          <p className="text-[11px] leading-4 text-white/70">Good Food.<br />Good Mood!</p>
          {userName && <p className="mt-3 truncate text-[11px] text-white/80">{userName}</p>}
          {onCart && (
            <button type="button" className="mt-3 w-full rounded-xl bg-white/15 px-2 py-2 text-[11px] font-semibold" onClick={onCart}>
              Cart{cartCount ? ` · ${cartCount}` : ""}
            </button>
          )}
          <button type="button" className="mt-2 text-[11px] text-white/70 hover:text-white" onClick={() => { clearToken(); router.replace("/login"); }}>
            Sign out
          </button>
        </div>
      </aside>
    </>
  );
}

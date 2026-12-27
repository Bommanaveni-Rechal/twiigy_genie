"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearToken } from "@/lib/api";

const LINKS = [
  { href: "/", label: "Genie" },
  { href: "/discover", label: "Discover" },
  { href: "/orders", label: "My orders" },
  { href: "/profile", label: "Profile" },
  { href: "/group", label: "Group" },
];

export function AppNav({ cartCount, onCart }: { cartCount?: number; onCart?: () => void }) {
  const path = usePathname();
  const router = useRouter();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="font-display text-lg font-semibold text-forest">Twiggy Genie</Link>
        <nav className="flex max-w-full flex-wrap items-center gap-2 text-sm sm:gap-3">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className={path === link.href ? "font-semibold text-forest" : "text-muted hover:text-ink"}>
              {link.label}
            </Link>
          ))}
          {onCart && (
            <button
              type="button"
              className="inline-flex h-10 items-center rounded-xl bg-forest px-3 text-sm font-semibold text-white hover:bg-forestHover"
              onClick={onCart}
            >
              Cart{cartCount ? ` · ${cartCount}` : ""}
            </button>
          )}
          <button type="button" className="text-muted hover:text-ink" onClick={() => { clearToken(); router.replace("/login"); }}>Sign out</button>
        </nav>
      </div>
    </header>
  );
}

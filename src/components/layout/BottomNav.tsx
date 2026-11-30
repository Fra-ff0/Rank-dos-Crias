"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Award, Trophy } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Ranking", icon: Trophy },
  { href: "/feed", label: "Feed", icon: Activity },
  { href: "/hall", label: "Hall", icon: Award },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  const [pendingNav, setPendingNav] = useState<{
    href: string;
    from: string;
  } | null>(null);

  const activeHref =
    pendingNav && pendingNav.from === pathname ? pendingNav.href : pathname;

  const isNavigatingTo = (href: string) =>
    Boolean(pendingNav && pendingNav.from === pathname && pendingNav.href === href);

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-30 pb-safe bg-zinc-950/90 backdrop-blur-xl border-t border-white/10"
    >
      <div className="mx-auto grid max-w-lg grid-cols-3 gap-2 px-3 py-2">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = activeHref === href;
          const pending = isNavigatingTo(href);

          return (
            <Link
              key={href}
              href={href}
              prefetch={true}
              onClick={() => {
                if (href !== pathname) {
                  setPendingNav({ href, from: pathname });
                }
              }}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl px-2 transition-all select-none active:scale-95 ${
                active
                  ? "bg-emerald-500/18 text-emerald-300 border border-emerald-400/35"
                  : "text-zinc-300 hover:bg-white/5 hover:text-zinc-100 border border-transparent"
              }`}
            >
              <Icon
                className={`h-5 w-5 ${pending ? "animate-pulse" : ""}`}
                aria-hidden="true"
              />
              <span className="text-[11px] font-semibold">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

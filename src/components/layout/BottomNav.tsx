"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Award, Trophy } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Ranking", icon: Trophy, ready: true },
  { href: "/feed", label: "Feed", icon: Activity, ready: true },
  { href: "/hall", label: "Hall", icon: Award, ready: true },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-30 pb-safe bg-zinc-950/85 backdrop-blur-xl border-t border-white/10"
    >
      <div className="mx-auto grid max-w-lg grid-cols-3 gap-2 px-3 py-2">
        {NAV_ITEMS.map(({ href, label, icon: Icon, ready }) => {
          const active = pathname === href;
          if (!ready) {
            return (
              <span
                key={href}
                aria-disabled="true"
                title={`${label} será habilitado na Fase 4`}
                className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl px-2 text-zinc-500 opacity-60 select-none"
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="text-[11px] font-medium">{label}</span>
              </span>
            );
          }

          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl px-2 transition-colors select-none active:scale-[0.97] ${
                active
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/25"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

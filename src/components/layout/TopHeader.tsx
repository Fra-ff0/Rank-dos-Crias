"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, ShieldCheck, Zap } from "lucide-react";
import { NotificationsBell } from "@/components/layout/NotificationsBell";
import { ResenhometroLogo } from "@/components/ui/ResenhometroLogo";
import type { RealtimeConnectionStatus } from "@/hooks/useRealtimeRanking";

interface TopHeaderProps {
  groupName?: string;
  seasonName?: string;
  votingLocked?: boolean;
  doublePointsActive?: boolean;
  showAdminShortcut?: boolean;
  realtimeStatus?: RealtimeConnectionStatus;
}

export function TopHeader({
  groupName = "RESENHOMETRO",
  seasonName = "Temporada 1",
  votingLocked = false,
  doublePointsActive = false,
  showAdminShortcut = false,
  realtimeStatus = "live",
}: TopHeaderProps) {
  const pathname = usePathname();
  const isReconnecting = realtimeStatus === "reconnecting";
  const isAdminRoute = pathname.startsWith("/admin");

  return (
    <header className="fixed inset-x-0 top-0 z-30 pt-safe bg-zinc-950/80 backdrop-blur-xl border-b border-white/10">
      <div className="mx-auto flex h-14 max-w-lg items-center justify-between gap-3 px-4">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/25 text-zinc-100">
            <ResenhometroLogo className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-50">
              {groupName}
            </h1>
            <p className="truncate text-[11px] font-medium text-zinc-400">
              {seasonName}
            </p>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              isReconnecting
                ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                : "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isReconnecting ? "bg-amber-400 animate-pulse" : "bg-emerald-400"
              }`}
            />
            {isReconnecting ? "Sincronizando" : "Ao vivo"}
          </span>

          <NotificationsBell />

          {showAdminShortcut && (
            <Link
              href={isAdminRoute ? "/" : "/admin"}
              aria-current={isAdminRoute ? "page" : undefined}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors active:scale-[0.98] ${
                isAdminRoute
                  ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
                  : "border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
              }`}
            >
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>ADM</span>
            </Link>
          )}
        </div>
      </div>

      {votingLocked && (
        <div className="border-t border-amber-500/25 bg-amber-500/15 px-4 py-2 text-center text-xs font-medium text-amber-200">
          <span className="inline-flex items-center justify-center gap-1.5">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Votações pausadas temporariamente pelo ADM
          </span>
        </div>
      )}

      {doublePointsActive && (
        <div className="border-t border-emerald-500/30 bg-emerald-500/15 px-4 py-2 text-center text-xs font-semibold text-emerald-200">
          <span className="inline-flex items-center justify-center gap-1.5">
            <Zap className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
            Modo Resenha em Dobro ativo (2× nos votos)
          </span>
        </div>
      )}
    </header>
  );
}

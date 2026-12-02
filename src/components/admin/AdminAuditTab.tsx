"use client";

import {
  AlertTriangle,
  Award,
  History,
  KeyRound,
  Megaphone,
  RefreshCw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TimerReset,
  Trash2,
  Trophy,
  UserCog,
  VolumeX,
} from "lucide-react";
import { formatRelativeTimePtBR } from "@/lib/time";
import type { AdminAuditLog } from "@/types/database";

interface AdminAuditTabProps {
  logs: AdminAuditLog[];
  nowMs: number;
  refreshing: boolean;
  onRefresh: () => void;
}

function getActionMeta(action: string) {
  switch (action) {
    case "score_adjusted":
      return {
        label: "Ajuste",
        Icon: SlidersHorizontal,
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
      };
    case "vote_revoked":
      return {
        label: "Moderação",
        Icon: Trash2,
        badgeClass: "border-amber-400/30 bg-amber-500/15 text-amber-300",
      };
    case "member_muted":
    case "member_unmuted":
      return {
        label: "Castigo",
        Icon: VolumeX,
        badgeClass: "border-red-400/30 bg-red-500/15 text-red-300",
      };
    case "cooldown_reset_global":
    case "cooldown_reset_member":
      return {
        label: "Recarga",
        Icon: TimerReset,
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
      };
    case "member_password_reset":
      return {
        label: "Senha",
        Icon: KeyRound,
        badgeClass: "border-violet-400/30 bg-violet-500/15 text-violet-300",
      };
    case "member_deleted":
    case "member_suspended":
      return {
        label: "Conta",
        Icon: AlertTriangle,
        badgeClass: "border-red-400/30 bg-red-500/15 text-red-300",
      };
    case "member_role_changed":
    case "member_reactivated":
    case "member_profile_updated":
      return {
        label: "Membro",
        Icon: UserCog,
        badgeClass: "border-white/15 bg-white/10 text-zinc-200",
      };
    case "season_closed":
    case "season_renamed":
    case "season_reset":
    case "season_deleted":
      return {
        label: "Temporada",
        Icon: Trophy,
        badgeClass: "border-amber-400/30 bg-amber-500/15 text-amber-300",
      };
    case "settings_updated":
      return {
        label: "Regras",
        Icon: Settings2,
        badgeClass: "border-emerald-400/25 bg-emerald-500/10 text-emerald-300",
      };
    case "badge_granted":
    case "badge_revoked":
      return {
        label: "Medalha",
        Icon: Award,
        badgeClass: "border-violet-400/30 bg-violet-500/15 text-violet-300",
      };
    case "featured_vote_updated":
      return {
        label: "Destaque",
        Icon: Sparkles,
        badgeClass: "border-amber-400/30 bg-amber-500/15 text-amber-300",
      };
    default:
      return {
        label: "ADM",
        Icon: ShieldCheck,
        badgeClass: "border-white/15 bg-white/10 text-zinc-300",
      };
  }
}

export function AdminAuditTab({
  logs,
  nowMs,
  refreshing,
  onRefresh,
}: AdminAuditTabProps) {
  return (
    <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
            <History className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Log de Auditoria ADM
          </h3>
          <p className="mt-0.5 text-xs text-zinc-400">
            Histórico transparente de ações administrativas ({logs.length})
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Atualizar auditoria"
          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-white/10 bg-white/5 px-3 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/10 active:scale-[0.98] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-emerald-400" : ""}`}
            aria-hidden="true"
          />
          Atualizar
        </button>
      </div>

      {logs.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-zinc-950/60 p-6 text-center">
          <Megaphone className="h-6 w-6 text-zinc-500" aria-hidden="true" />
          <p className="text-sm font-semibold text-zinc-200">
            Nenhuma ação registrada ainda
          </p>
          <p className="text-xs text-zinc-400">
            Alterações de regras, ajustes, castigos e moderação aparecerão aqui.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {logs.map((item) => {
            const { label, Icon, badgeClass } = getActionMeta(item.action);
            const timeLabel = formatRelativeTimePtBR(item.created_at, nowMs);

            return (
              <li
                key={item.id}
                className="rounded-2xl border border-white/8 bg-zinc-950/75 px-3.5 py-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${badgeClass}`}
                  >
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    {label}
                  </span>
                  <span className="tabular-nums text-[11px] text-zinc-400">
                    {timeLabel}
                  </span>
                </div>

                <p className="mt-1.5 text-xs leading-relaxed text-zinc-100">
                  {item.summary}
                </p>

                <p className="mt-1 text-[11px] text-zinc-400">
                  Por <strong className="font-semibold text-zinc-300">{item.actor_name}</strong>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

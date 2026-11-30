"use client";

import { motion } from "framer-motion";
import { BarChart3, Clock, Crown, Flame } from "lucide-react";
import { formatRemainingSeconds } from "@/lib/errors";
import type { LeaderboardEntry } from "@/types/database";

interface ParticipantRowProps {
  entry: LeaderboardEntry;
  isSelf: boolean;
  isLeader: boolean;
  isLanterna: boolean;
  cooldownSeconds: number;
  isPulsing: boolean;
  onSelect: (entry: LeaderboardEntry) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function ParticipantRow({
  entry,
  isSelf,
  isLeader,
  isLanterna,
  cooldownSeconds,
  isPulsing,
  onSelect,
}: ParticipantRowProps) {
  const inCooldown = !isSelf && cooldownSeconds > 0;
  const formattedScore =
    entry.total_score > 0 ? `+${entry.total_score}` : `${entry.total_score}`;

  const rowClasses = isLeader
    ? "border-amber-400/35 bg-gradient-to-r from-amber-500/12 via-zinc-900/85 to-zinc-900/85"
    : isSelf
      ? "border-emerald-400/25 bg-emerald-500/8"
      : "border-white/10 bg-zinc-900/75 hover:bg-zinc-900";

  return (
    <motion.button
      layout="position"
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      type="button"
      onClick={() => onSelect(entry)}
      className={`flex min-h-[68px] w-full cursor-pointer items-center justify-between gap-3 rounded-3xl border px-3.5 py-2.5 text-left transition-colors select-none active:scale-[0.985] ${rowClasses}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        {/* Posição */}
        <div className="flex w-7 shrink-0 flex-col items-center justify-center">
          {isLeader ? (
            <Crown className="h-5 w-5 text-amber-400" aria-label="1º lugar" />
          ) : (
            <span className="tabular-nums text-sm font-bold text-zinc-400">
              #{entry.rank_position}
            </span>
          )}
        </div>

        {/* Avatar circular */}
        <div
          className={`relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border ${
            isLeader
              ? "border-amber-400/60 bg-amber-500/15"
              : isSelf
                ? "border-emerald-400/50 bg-emerald-500/15"
                : "border-white/15 bg-zinc-800"
          }`}
        >
          {entry.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={entry.avatar_url}
              alt={entry.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-xs font-bold tracking-wide text-zinc-200">
              {getInitials(entry.name)}
            </span>
          )}
        </div>

        {/* Nome + Badges */}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-zinc-50">
              {entry.name}
            </span>
            {isSelf && (
              <span className="shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                Você
              </span>
            )}
            {isLanterna && !isLeader && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                <Flame className="h-3 w-3" aria-hidden="true" />
                Lanterna
              </span>
            )}
          </div>

          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-400">
            {isSelf ? (
              <span className="inline-flex items-center gap-1 text-emerald-300/90">
                <BarChart3 className="h-3 w-3" aria-hidden="true" />
                Toque p/ ver suas estatísticas
              </span>
            ) : inCooldown ? (
              <span className="tabular-nums inline-flex items-center gap-1 font-medium text-amber-300">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Aguarde {formatRemainingSeconds(cooldownSeconds)}
              </span>
            ) : (
              <span>Toque para votar</span>
            )}
          </div>
        </div>
      </div>

      {/* Pontuação Total */}
      <motion.div
        animate={isPulsing ? { scale: [1, 1.18, 1] } : { scale: 1 }}
        transition={{ duration: 0.32 }}
        className={`shrink-0 rounded-2xl px-3 py-1.5 tabular-nums text-base font-bold ${
          entry.total_score > 0
            ? "bg-emerald-500/12 text-emerald-300"
            : entry.total_score < 0
              ? "bg-red-500/12 text-red-300"
              : "bg-white/5 text-zinc-300"
        }`}
      >
        {formattedScore}
      </motion.div>
    </motion.button>
  );
}

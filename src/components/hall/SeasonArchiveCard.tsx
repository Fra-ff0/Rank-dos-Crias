"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Award, Calendar, ChevronDown, Crown, Flame, Medal, Share2 } from "lucide-react";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { triggerHaptic } from "@/lib/haptic";
import { shareRankingCard } from "@/lib/shareCard";
import type { LeaderboardEntry, Season } from "@/types/database";

interface SeasonArchiveCardProps {
  season: Season;
  groupName?: string;
}

function formatDateBr(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
}

function formatScore(score: number): string {
  return score > 0 ? `+${score}` : `${score}`;
}

function PodiumBadge({ entry, position }: { entry: LeaderboardEntry; position: number }) {
  const styles =
    position === 1
      ? {
          border: "border-amber-400/40 bg-amber-500/12",
          iconColor: "text-amber-400",
          Icon: Crown,
          label: "1º Lugar",
        }
      : position === 2
        ? {
            border: "border-zinc-300/30 bg-zinc-400/10",
            iconColor: "text-zinc-300",
            Icon: Medal,
            label: "2º Lugar",
          }
        : {
            border: "border-orange-400/30 bg-orange-500/10",
            iconColor: "text-orange-400",
            Icon: Award,
            label: "3º Lugar",
          };

  const Icon = styles.Icon;

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${styles.border}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/25">
          <Icon className={`h-4 w-4 ${styles.iconColor}`} aria-label={styles.label} />
        </div>

        <UserAvatar
          src={entry.avatar_url}
          name={entry.name}
          sizeClassName="h-10 w-10"
        />

        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-50">{entry.name}</p>
          <p className="tabular-nums text-[11px] text-zinc-400">
            {styles.label} · {entry.max_votes_received} máx / {entry.min_votes_received} mín
          </p>
        </div>
      </div>

      <span className="tabular-nums shrink-0 rounded-xl bg-black/30 px-2.5 py-1 text-sm font-bold text-zinc-100">
        {formatScore(entry.total_score)}
      </span>
    </div>
  );
}

export function SeasonArchiveCard({
  season,
  groupName = "RESENHOMETRO",
}: SeasonArchiveCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const snapshot = season.final_standings_json;

  if (!snapshot) {
    return null;
  }

  async function handleSharePodium() {
    if (!snapshot || sharing) return;
    setSharing(true);
    setShareNote(null);
    triggerHaptic(18);
    try {
      const method = await shareRankingCard({
        groupName,
        seasonName: season.name,
        standings: snapshot.standings,
        lanterna: snapshot.lanterna,
        appUrl: window.location.origin,
      });
      if (method === "download") {
        setShareNote("Card baixado e resumo copiado para o WhatsApp!");
        setTimeout(() => setShareNote(null), 3000);
      }
    } catch {
      // Usuário cancelou ou navegador bloqueou share
    } finally {
      setSharing(false);
    }
  }

  return (
    <article className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4 backdrop-blur-xl">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-zinc-50">{season.name}</h3>
          <p className="mt-0.5 flex items-center gap-1.5 tabular-nums text-[11px] text-zinc-400">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {formatDateBr(season.started_at)} → {formatDateBr(season.ended_at)}
            </span>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="tabular-nums rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-300">
            {snapshot.total_votes} votos
          </span>
          <button
            type="button"
            onClick={handleSharePodium}
            disabled={sharing}
            aria-label={`Compartilhar pódio da ${season.name}`}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl border border-emerald-400/25 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20 active:scale-95 disabled:opacity-50"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {shareNote && (
        <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-200">
          {shareNote}
        </p>
      )}

      {/* Pódio */}
      {snapshot.podium.length > 0 && (
        <div className="space-y-2">
          {snapshot.podium.map((entry, idx) => (
            <PodiumBadge key={entry.profile_id} entry={entry} position={idx + 1} />
          ))}
        </div>
      )}

      {/* Lanterna */}
      {snapshot.lanterna && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-500/25 bg-red-500/10 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Flame className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-red-300">
                Lanterna (#{snapshot.lanterna.rank_position})
              </p>
              <p className="truncate text-sm font-semibold text-zinc-100">
                {snapshot.lanterna.name}
              </p>
            </div>
          </div>
          <span className="tabular-nums shrink-0 rounded-xl bg-red-950/50 px-2.5 py-1 text-sm font-bold text-red-300">
            {formatScore(snapshot.lanterna.total_score)}
          </span>
        </div>
      )}

      {/* Classificação completa expansível */}
      {snapshot.standings.length > 3 && (
        <div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/5 text-xs font-semibold text-zinc-300 hover:bg-white/10"
          >
            <span>
              {expanded
                ? "Ocultar classificação completa"
                : `Ver classificação completa (${snapshot.standings.length})`}
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${
                expanded ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          <AnimatePresence>
            {expanded && (
              <motion.ul
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-2.5 space-y-1.5 overflow-hidden"
              >
                {snapshot.standings.map((row) => (
                  <li
                    key={row.profile_id}
                    className="flex items-center justify-between rounded-xl border border-white/5 bg-zinc-950/70 px-3 py-2 text-xs"
                  >
                    <span className="truncate text-zinc-200">
                      <span className="tabular-nums mr-2 font-bold text-zinc-400">
                        #{row.rank_position}
                      </span>
                      {row.name}
                    </span>
                    <span className="tabular-nums font-bold text-zinc-200">
                      {formatScore(row.total_score)}
                    </span>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      )}
    </article>
  );
}

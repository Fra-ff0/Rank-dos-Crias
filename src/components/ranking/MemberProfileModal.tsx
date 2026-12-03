"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Award,
  Flame,
  Loader2,
  MessageSquareQuote,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { BadgesGrid } from "@/components/ranking/BadgesGrid";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { formatRemainingSeconds, parseRpcError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import { formatRelativeTimePtBR } from "@/lib/time";
import type {
  LeaderboardEntry,
  MemberProfileStats,
  VoteWeight,
} from "@/types/database";

interface MemberProfileModalProps {
  target: LeaderboardEntry | null;
  seasonId: number;
  weights: VoteWeight[];
  cooldownSeconds: number;
  votingLocked: boolean;
  onClose: () => void;
  onVoteNow: (entry: LeaderboardEntry) => void;
}

export function MemberProfileModal({
  target,
  seasonId,
  weights,
  cooldownSeconds,
  votingLocked,
  onClose,
  onVoteNow,
}: MemberProfileModalProps) {
  const [statsResult, setStatsResult] = useState<{
    key: string;
    data: MemberProfileStats | null;
    error: string | null;
  }>({ key: "", data: null, error: null });
  const [nowMs, setNowMs] = useState(0);

  const requestKey = target ? `${target.profile_id}:${seasonId}` : "";
  const loading = Boolean(target) && statsResult.key !== requestKey;
  const stats = statsResult.key === requestKey ? statsResult.data : null;
  const statsError = statsResult.key === requestKey ? statsResult.error : null;

  useEffect(() => {
    if (!target) return;
    let active = true;
    const key = `${target.profile_id}:${seasonId}`;

    const loadStats = async () => {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("get_member_profile_stats", {
        p_target_id: target.profile_id,
        p_season_id: seasonId,
      });
      if (!active) return;
      setStatsResult({
        key,
        data: error ? null : ((data as unknown as MemberProfileStats) ?? null),
        error: error ? parseRpcError(error).message : null,
      });
      setNowMs(Date.now());
    };

    void loadStats();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [target, seasonId, onClose]);

  const weightColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of weights) {
      map.set(w.key, w.color);
    }
    return map;
  }, [weights]);

  const distributionRows = useMemo(() => {
    const items = stats?.distribution ?? [];
    const maxCount = items.reduce((acc, item) => Math.max(acc, item.count), 0);
    return items.map((item) => ({
      ...item,
      color: weightColorMap.get(item.weight_key) ?? "#94A3B8",
      pct: maxCount > 0 ? Math.max(10, Math.round((item.count / maxCount) * 100)) : 0,
    }));
  }, [stats?.distribution, weightColorMap]);

  return (
    <AnimatePresence>
      {target && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-profile-title"
        >
          <motion.button
            type="button"
            aria-label="Fechar perfil do participante"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
          />

          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-x border-white/12 bg-zinc-900/95 px-5 pt-3 pb-6 pb-safe backdrop-blur-2xl"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />

            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar
                  src={target.avatar_url}
                  name={target.name}
                  sizeClassName="h-14 w-14"
                  textClassName="text-base font-bold text-zinc-200"
                />
                <div className="min-w-0">
                  <h2
                    id="member-profile-title"
                    className="truncate text-lg font-bold text-zinc-50"
                  >
                    {target.name}
                  </h2>
                  <p className="tabular-nums text-xs text-zinc-400">
                    Posição #{target.rank_position} ·{" "}
                    <strong className="text-zinc-200">
                      {target.total_score > 0
                        ? `+${target.total_score}`
                        : target.total_score}{" "}
                      pts
                    </strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Ação rápida: votar no participante */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onVoteNow(target);
              }}
              disabled={votingLocked || cooldownSeconds > 0}
              className="mb-4 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-400"
            >
              <Flame className="h-4 w-4" aria-hidden="true" />
              <span>
                {votingLocked
                  ? "Votações pausadas pelo ADM"
                  : cooldownSeconds > 0
                    ? `Aguarde ${formatRemainingSeconds(cooldownSeconds)} para votar`
                    : `Votar em ${target.name}`}
              </span>
            </button>

            {loading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-zinc-400">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-400" aria-hidden="true" />
                <p className="text-xs">Carregando perfil e medalhas...</p>
              </div>
            ) : statsError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/15 p-3.5 text-xs leading-relaxed text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                <span>{statsError}</span>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Resumo numérico */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-3 text-center">
                    <p className="text-[11px] font-medium text-zinc-400">Recebidos</p>
                    <p className="tabular-nums mt-0.5 text-lg font-extrabold text-zinc-100">
                      {target.total_votes_received}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-3 text-center">
                    <p className="text-[11px] font-medium text-zinc-400">Votos dados</p>
                    <p className="tabular-nums mt-0.5 text-lg font-extrabold text-emerald-300">
                      {stats?.votes_cast_count ?? 0}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-3 text-center">
                    <p className="text-[11px] font-medium text-zinc-400">Máx / Mín</p>
                    <p className="tabular-nums mt-0.5 text-sm font-bold text-zinc-200">
                      {target.max_votes_received} / {target.min_votes_received}
                    </p>
                  </div>
                </div>

                {/* Medalhas & Títulos permanentes */}
                <div className="rounded-3xl border border-white/10 bg-zinc-950/55 p-3.5">
                  <div className="mb-2.5 flex items-center gap-2">
                    <Award className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    <p className="text-xs font-semibold text-zinc-200">
                      Medalhas & Títulos
                    </p>
                  </div>
                  <BadgesGrid
                    autoBadges={stats?.auto_badges ?? []}
                    customBadges={stats?.custom_badges ?? []}
                  />
                </div>

                {/* Rivalidades */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/8 p-3">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                      <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                      Fã #1
                    </p>
                    {stats?.top_fan ? (
                      <div className="mt-2 flex items-center gap-2">
                        <UserAvatar
                          src={stats.top_fan.avatar_url}
                          name={stats.top_fan.name}
                          sizeClassName="h-8 w-8"
                          textClassName="text-[10px] font-bold text-emerald-200"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-zinc-100">
                            {stats.top_fan.name}
                          </p>
                          <p className="tabular-nums text-[11px] text-emerald-300">
                            +{stats.top_fan.total_points} pts
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-zinc-400">Sem fã ainda</p>
                    )}
                  </div>

                  <div className="rounded-2xl border border-red-500/20 bg-red-500/8 p-3">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-red-300">
                      <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                      Hater #1
                    </p>
                    {stats?.top_hater ? (
                      <div className="mt-2 flex items-center gap-2">
                        <UserAvatar
                          src={stats.top_hater.avatar_url}
                          name={stats.top_hater.name}
                          sizeClassName="h-8 w-8"
                          textClassName="text-[10px] font-bold text-red-200"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-zinc-100">
                            {stats.top_hater.name}
                          </p>
                          <p className="tabular-nums text-[11px] text-red-300">
                            {stats.top_hater.total_points} pts
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-zinc-400">Sem hater ainda</p>
                    )}
                  </div>
                </div>

                {/* Distribuição */}
                {distributionRows.length > 0 && (
                  <div className="rounded-3xl border border-white/10 bg-zinc-950/60 p-3.5">
                    <p className="mb-2.5 text-xs font-semibold text-zinc-200">
                      Distribuição de notas recebidas
                    </p>
                    <div className="space-y-2">
                      {distributionRows.map((row) => (
                        <div
                          key={`${row.weight_key}-${row.value}`}
                          className="space-y-1"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-zinc-300">
                              {row.label} ({row.value > 0 ? `+${row.value}` : row.value})
                            </span>
                            <span className="tabular-nums font-bold text-zinc-200">
                              {row.count}
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-white/5">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${row.pct}%`,
                                backgroundColor: row.color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Últimas avaliações recebidas */}
                {stats && stats.recent_received_votes.length > 0 && (
                  <div className="rounded-3xl border border-white/10 bg-zinc-950/60 p-3.5">
                    <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                      <MessageSquareQuote className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      Últimas avaliações recebidas
                    </p>
                    <ul className="space-y-2">
                      {stats.recent_received_votes.map((rv) => (
                        <li
                          key={rv.id}
                          className="rounded-2xl border border-white/8 bg-zinc-900/70 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-zinc-200">
                              {rv.is_adm_adjustment ? "Ajuste ADM" : rv.voter_name}
                            </span>
                            <span
                              className={`tabular-nums font-bold ${
                                rv.value >= 0 ? "text-emerald-300" : "text-red-300"
                              }`}
                            >
                              {rv.value > 0 ? `+${rv.value}` : rv.value} ({rv.label})
                            </span>
                          </div>
                          {rv.note && (
                            <p className="mt-1 text-zinc-300">“{rv.note}”</p>
                          )}
                          <p className="mt-0.5 tabular-nums text-[10px] text-zinc-500">
                            {formatRelativeTimePtBR(
                              rv.created_at,
                              nowMs || Date.parse(rv.created_at)
                            )}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

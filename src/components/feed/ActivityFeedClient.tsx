"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Loader2,
  MessageSquareQuote,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useRealtimeRanking } from "@/hooks/useRealtimeRanking";
import { parseRpcError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/haptic";
import { createClient } from "@/lib/supabase/client";
import { formatRelativeTimePtBR } from "@/lib/time";
import type { Profile, PublicAppSettings, Season, Vote } from "@/types/database";

type FeedFilter = "all" | "active" | "revoked";

interface ActivityFeedClientProps {
  currentUserProfile: Profile;
  initialSeason: Season;
  initialSettings: PublicAppSettings;
  initialVotes: Vote[];
  initialProfiles: Profile[];
  initialServerNow: string;
}

function getFallbackColorByValue(value: number): string {
  if (value >= 3) return "#10B981";
  if (value > 0) return "#84CC16";
  if (value === 0) return "#94A3B8";
  if (value > -3) return "#F59E0B";
  return "#EF4444";
}

export function ActivityFeedClient({
  currentUserProfile,
  initialSeason,
  initialSettings,
  initialVotes,
  initialProfiles,
  initialServerNow,
}: ActivityFeedClientProps) {
  const [season, setSeason] = useState<Season>(initialSeason);
  const [settings, setSettings] = useState<PublicAppSettings>(initialSettings);
  const [votes, setVotes] = useState<Vote[]>(initialVotes);
  const [profiles, setProfiles] = useState<Profile[]>(initialProfiles);
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [nowMs, setNowMs] = useState<number>(() => Date.parse(initialServerNow));

  const [pendingRevokeVote, setPendingRevokeVote] = useState<Vote | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [banner, setBanner] = useState<{ type: "error" | "success"; text: string } | null>(null);

  const pullStartYRef = useRef<number | null>(null);

  const isModerator =
    currentUserProfile.role === "adm" || currentUserProfile.role === "co_adm";

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const showBanner = useCallback((type: "error" | "success", text: string) => {
    setBanner({ type, text });
    setTimeout(() => {
      setBanner((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  }, []);

  const syncFeed = useCallback(async () => {
    const supabase = createClient();

    const [settingsRes, seasonRes, profilesRes] = await Promise.all([
      supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
      supabase.from("profiles").select("*").order("name", { ascending: true }),
    ]);

    if (settingsRes.data) setSettings(settingsRes.data);
    const activeSeason = seasonRes.data ?? season;
    if (seasonRes.data) setSeason(seasonRes.data);
    if (profilesRes.data) setProfiles(profilesRes.data);

    const { data: latestVotes } = await supabase
      .from("votes")
      .select("*")
      .eq("season_id", activeSeason.id)
      .order("created_at", { ascending: false })
      .limit(80);

    if (latestVotes) {
      setVotes(latestVotes);
      setNowMs(Date.now());
    }
  }, [season]);

  const { status: realtimeStatus } = useRealtimeRanking({ onSyncNeeded: syncFeed });

  const handleManualRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    triggerHaptic(12);
    try {
      await syncFeed();
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, syncFeed]);

  function handleTouchStart(e: React.TouchEvent) {
    if (window.scrollY <= 0 && e.touches.length === 1) {
      pullStartYRef.current = e.touches[0].clientY;
    } else {
      pullStartYRef.current = null;
    }
  }

  function handleTouchMove(e: React.TouchEvent) {
    if (pullStartYRef.current === null || window.scrollY > 0) return;
    const delta = e.touches[0].clientY - pullStartYRef.current;
    if (delta > 0) {
      setPullDistance(Math.min(72, Math.round(delta * 0.45)));
    }
  }

  function handleTouchEnd() {
    if (pullDistance >= 52) {
      void handleManualRefresh();
    }
    pullStartYRef.current = null;
    setPullDistance(0);
  }

  const profileMap = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const p of profiles) {
      map.set(p.id, p);
    }
    return map;
  }, [profiles]);

  const weightColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of settings.weights_json) {
      map.set(w.key, w.color);
    }
    return map;
  }, [settings.weights_json]);

  const filteredVotes = useMemo(() => {
    if (filter === "active") return votes.filter((v) => !v.is_revoked);
    if (filter === "revoked") return votes.filter((v) => v.is_revoked);
    return votes;
  }, [votes, filter]);

  async function handleConfirmRevoke() {
    if (!pendingRevokeVote) return;
    const vote = pendingRevokeVote;
    setRevokingId(vote.id);
    triggerHaptic(20);

    setVotes((prev) =>
      prev.map((item) =>
        item.id === vote.id
          ? {
              ...item,
              is_revoked: true,
              revoked_by: currentUserProfile.id,
              revoked_reason: "adm_moderation",
            }
          : item
      )
    );
    setPendingRevokeVote(null);

    const supabase = createClient();
    const { error } = await supabase.rpc("adm_revoke_vote", { p_vote_id: vote.id });
    setRevokingId(null);

    if (error) {
      showBanner("error", parseRpcError(error).message);
      await syncFeed();
      return;
    }

    showBanner("success", "Voto anulado e placar recalculado.");
  }

  return (
    <AppShell
      groupName={settings.group_name}
      seasonName={season.name}
      votingLocked={settings.voting_locked}
      doublePointsActive={settings.double_points_active}
      showAdminShortcut={isModerator}
      realtimeStatus={realtimeStatus}
    >
      <div
        className="space-y-4"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {pullDistance > 14 && (
          <div className="flex items-center justify-center gap-2 py-1 text-xs font-medium text-emerald-300">
            <RefreshCw
              className={`h-3.5 w-3.5 ${pullDistance >= 52 ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>
              {pullDistance >= 52 ? "Solte para atualizar" : "Puxe para atualizar"}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight text-zinc-50">
              Feed Público
            </h2>
            <p className="text-xs text-zinc-400">
              Últimos votos da {season.name} em tempo real
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isModerator && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Moderação
              </span>
            )}
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              aria-label="Atualizar feed"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300 transition-colors hover:bg-white/10 active:scale-95 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin text-emerald-400" : ""}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* Filtros táteis */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "all", label: "Todos" },
              { id: "active", label: "Válidos" },
              { id: "revoked", label: "Anulados" },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-11 cursor-pointer rounded-2xl border text-xs font-semibold transition-colors active:scale-[0.98] ${
                  active
                    ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                    : "border-white/10 bg-zinc-900/70 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <AnimatePresence>
          {banner && (
            <motion.div
              role={banner.type === "error" ? "alert" : "status"}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${
                banner.type === "error"
                  ? "border-red-500/30 bg-red-500/15 text-red-200"
                  : "border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
              }`}
            >
              {banner.type === "error" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              )}
              <span>{banner.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {filteredVotes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-3xl border border-white/10 bg-zinc-900/60 p-8 text-center">
            <Activity className="h-7 w-7 text-zinc-500" aria-hidden="true" />
            <p className="text-sm font-semibold text-zinc-200">
              Nenhuma atividade por aqui ainda
            </p>
            <p className="text-xs text-zinc-400">
              Assim que alguém votar no ranking, o registro aparece aqui na hora.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {filteredVotes.map((vote) => {
              const voter = profileMap.get(vote.voter_id);
              const target = profileMap.get(vote.target_id);
              const voterName = voter?.name ?? "Cria";
              const targetName = target?.name ?? "Cria";
              const scoreColor =
                weightColorMap.get(vote.weight_key) ??
                getFallbackColorByValue(vote.value);
              const formattedScore =
                vote.value > 0 ? `+${vote.value}` : `${vote.value}`;
              const relativeTime = formatRelativeTimePtBR(vote.created_at, nowMs);

              return (
                <li
                  key={vote.id}
                  className={`flex items-start justify-between gap-3 rounded-3xl border px-3.5 py-3 transition-opacity ${
                    vote.is_revoked
                      ? "border-white/5 bg-zinc-950/60 opacity-55"
                      : "border-white/10 bg-zinc-900/75"
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <UserAvatar
                      src={voter?.avatar_url}
                      name={voterName}
                      sizeClassName="h-10 w-10"
                      textClassName="text-[11px] font-bold text-zinc-200"
                    />

                    <div className="min-w-0">
                      {vote.is_adm_adjustment ? (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            Ajuste ADM
                          </span>
                          <p className="text-sm leading-snug text-zinc-200">
                            <strong className="font-semibold text-zinc-50">
                              {voterName}
                            </strong>{" "}
                            aplicou{" "}
                            <span
                              className={`tabular-nums inline-flex items-center rounded-lg px-1.5 py-0.5 text-xs font-bold ${
                                vote.is_revoked ? "line-through" : ""
                              }`}
                              style={{
                                color: scoreColor,
                                backgroundColor: `${scoreColor}20`,
                              }}
                            >
                              {formattedScore}
                            </span>{" "}
                            em{" "}
                            <strong className="font-semibold text-zinc-50">
                              {targetName}
                            </strong>
                          </p>
                        </div>
                      ) : (
                        <p className="text-sm leading-snug text-zinc-200">
                          <strong className="font-semibold text-zinc-50">
                            {voterName}
                          </strong>{" "}
                          deu{" "}
                          <span
                            className={`tabular-nums inline-flex items-center rounded-lg px-1.5 py-0.5 text-xs font-bold ${
                              vote.is_revoked ? "line-through" : ""
                            }`}
                            style={{
                              color: scoreColor,
                              backgroundColor: `${scoreColor}20`,
                            }}
                          >
                            {formattedScore}
                          </span>{" "}
                          para{" "}
                          <strong className="font-semibold text-zinc-50">
                            {targetName}
                          </strong>
                        </p>
                      )}

                      {vote.note && (
                        <p className="mt-1.5 inline-flex max-w-full items-start gap-1.5 rounded-xl border border-white/8 bg-zinc-950/70 px-2.5 py-1.5 text-xs text-zinc-300">
                          <MessageSquareQuote
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400"
                            aria-hidden="true"
                          />
                          <span className="break-words">“{vote.note}”</span>
                        </p>
                      )}

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                        <span>{vote.label}</span>
                        <span>·</span>
                        <span className="tabular-nums">{relativeTime}</span>
                        {vote.is_revoked && (
                          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                            {vote.revoked_reason === "self_undo"
                              ? "Desfeito pelo eleitor"
                              : vote.revoked_reason === "adm_season_reset"
                                ? "Placar zerado pelo ADM"
                                : "Anulado pelo ADM"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isModerator && !vote.is_revoked && (
                    <button
                      type="button"
                      onClick={() => setPendingRevokeVote(vote)}
                      disabled={revokingId === vote.id}
                      aria-label={`Anular voto de ${voterName} para ${targetName}`}
                      className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-red-500/25 bg-red-500/10 text-red-300 transition-colors hover:bg-red-500/20 active:scale-95 disabled:opacity-50"
                    >
                      {revokingId === vote.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Gaveta de confirmação de anulação */}
      <AnimatePresence>
        {pendingRevokeVote && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="revoke-dialog-title"
          >
            <motion.button
              type="button"
              aria-label="Cancelar anulação"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPendingRevokeVote(null)}
              className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            />

            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
              className="relative z-10 w-full max-w-lg rounded-t-3xl border-t border-x border-white/12 bg-zinc-900/95 px-5 pt-3 pb-6 pb-safe backdrop-blur-2xl"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />

              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 id="revoke-dialog-title" className="text-base font-bold text-zinc-50">
                    Anular este voto?
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    O placar será recalculado automaticamente para todo o grupo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingRevokeVote(null)}
                  aria-label="Fechar"
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="mb-4 rounded-2xl border border-white/10 bg-zinc-950/75 p-3.5 text-sm text-zinc-200">
                <strong>
                  {profileMap.get(pendingRevokeVote.voter_id)?.name ?? "Cria"}
                </strong>{" "}
                deu{" "}
                <span className="tabular-nums font-bold">
                  {pendingRevokeVote.value > 0
                    ? `+${pendingRevokeVote.value}`
                    : pendingRevokeVote.value}
                </span>{" "}
                ({pendingRevokeVote.label}) para{" "}
                <strong>
                  {profileMap.get(pendingRevokeVote.target_id)?.name ?? "Cria"}
                </strong>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingRevokeVote(null)}
                  className="min-h-12 cursor-pointer rounded-2xl border border-white/10 bg-white/5 text-sm font-semibold text-zinc-200 hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRevoke}
                  className="min-h-12 cursor-pointer rounded-2xl bg-red-500 text-sm font-bold text-zinc-950 transition-transform active:scale-[0.98]"
                >
                  Confirmar anulação
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}

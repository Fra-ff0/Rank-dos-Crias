"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Crown,
  KeyRound,
  Lock,
  Megaphone,
  RefreshCw,
  Share2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { MemberProfileModal } from "@/components/ranking/MemberProfileModal";
import { MyStatsModal } from "@/components/ranking/MyStatsModal";
import { ParticipantRow } from "@/components/ranking/ParticipantRow";
import { UndoVoteToast, type UndoToastState } from "@/components/ranking/UndoVoteToast";
import { VoteBottomSheet } from "@/components/ranking/VoteBottomSheet";
import { useCooldownTimers, type RecentVoteTiming } from "@/hooks/useCooldownTimers";
import { useRealtimeRanking } from "@/hooks/useRealtimeRanking";
import { formatRemainingSeconds, parseRpcError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/haptic";
import { sortLeaderboard } from "@/lib/ranking";
import { shareRankingCard } from "@/lib/shareCard";
import { createClient } from "@/lib/supabase/client";
import { shareWeeklySummaryCard } from "@/lib/weeklySummaryCard";
import type {
  CastVoteResponse,
  LeaderboardEntry,
  MemberProfileStats,
  MySeasonStats,
  Profile,
  PublicAppSettings,
  Season,
  VoteWeight,
  WeeklySummary,
} from "@/types/database";

interface RankingClientProps {
  currentUserProfile: Profile;
  initialSeason: Season;
  initialSettings: PublicAppSettings;
  initialLeaderboard: LeaderboardEntry[];
  initialMyRecentVotes: RecentVoteTiming[];
  initialVotesCastCount: number;
  initialMyStats: MySeasonStats | null;
  initialMyProfileStats?: MemberProfileStats | null;
  initialServerNow: string;
}

interface ActivePendingVote {
  clientKey: string;
  targetId: string;
  previousScore: number;
  deltaMax: number;
  deltaMin: number;
  isExtreme: boolean;
  realVoteId: string | null;
  undoRequestedEarly: boolean;
  settled: boolean;
}

export function RankingClient({
  currentUserProfile,
  initialSeason,
  initialSettings,
  initialLeaderboard,
  initialMyRecentVotes,
  initialVotesCastCount,
  initialMyStats,
  initialMyProfileStats = null,
  initialServerNow,
}: RankingClientProps) {
  const [myProfile, setMyProfile] = useState<Profile>(currentUserProfile);
  const [season, setSeason] = useState<Season>(initialSeason);
  const [settings, setSettings] = useState<PublicAppSettings>(initialSettings);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() =>
    sortLeaderboard(initialLeaderboard)
  );
  const [votesCastCount, setVotesCastCount] = useState<number>(initialVotesCastCount);
  const [myStats, setMyStats] = useState<MySeasonStats | null>(initialMyStats);
  const [myProfileStats, setMyProfileStats] = useState<MemberProfileStats | null>(
    initialMyProfileStats
  );
  const [todayExtremesUsed, setTodayExtremesUsed] = useState<number>(
    initialMyStats?.today_extremes_used ?? 0
  );

  const [selectedTarget, setSelectedTarget] = useState<LeaderboardEntry | null>(null);
  const [profileTarget, setProfileTarget] = useState<LeaderboardEntry | null>(null);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [pulsingTargetId, setPulsingTargetId] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [leaderBannerName, setLeaderBannerName] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.parse(initialServerNow));

  const mutedUntilMs = myProfile.voting_muted_until
    ? Date.parse(myProfile.voting_muted_until)
    : 0;
  const mutedRemainingSeconds =
    mutedUntilMs > nowMs ? Math.ceil((mutedUntilMs - nowMs) / 1000) : 0;

  useEffect(() => {
    if (!mutedUntilMs || mutedRemainingSeconds <= 0) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [mutedUntilMs, mutedRemainingSeconds]);

  const activeVoteRef = useRef<ActivePendingVote | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pullStartYRef = useRef<number | null>(null);

  const initialLeaderId = sortLeaderboard(initialLeaderboard)[0]?.profile_id ?? null;
  const previousLeaderIdRef = useRef<string | null>(initialLeaderId);

  const {
    rehydrateFromVotes,
    setTargetCooldown,
    setTargetCooldownSeconds,
    clearTargetCooldown,
    getRemainingSeconds,
  } = useCooldownTimers(
    initialMyRecentVotes,
    settings.cooldown_seconds,
    initialServerNow
  );

  const showErrorBanner = useCallback((message: string) => {
    setFeedbackError(message);
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    errorTimerRef.current = setTimeout(() => {
      setFeedbackError(null);
    }, 3500);
  }, []);

  const showStatusNotice = useCallback((message: string) => {
    setStatusNotice(message);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setStatusNotice(null);
    }, 3000);
  }, []);

  const checkLeaderTransition = useCallback((sorted: LeaderboardEntry[]) => {
    const top = sorted[0];
    if (!top) return;

    const prevId = previousLeaderIdRef.current;
    previousLeaderIdRef.current = top.profile_id;

    if (prevId && top.profile_id !== prevId && top.total_score > 0) {
      triggerHaptic([20, 40, 25]);
      setLeaderBannerName(top.name);
      if (leaderTimerRef.current) clearTimeout(leaderTimerRef.current);
      leaderTimerRef.current = setTimeout(() => {
        setLeaderBannerName(null);
      }, 3600);
    }
  }, []);

  const triggerScorePulse = useCallback((targetId: string) => {
    setPulsingTargetId(targetId);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = setTimeout(() => {
      setPulsingTargetId(null);
    }, 450);
  }, []);

  const dismissUndoToast = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoToast(null);
  }, []);

  const syncAll = useCallback(async () => {
    const supabase = createClient();

    const [settingsRes, seasonRes, profileRes] = await Promise.all([
      supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
      supabase.from("profiles").select("*").eq("id", currentUserProfile.id).maybeSingle(),
    ]);

    if (profileRes.data) setMyProfile(profileRes.data);

    const nextSettings = settingsRes.data ?? settings;
    const nextSeason = seasonRes.data ?? season;
    const nextProfile = profileRes.data ?? myProfile;

    if (settingsRes.data) setSettings(settingsRes.data);
    if (seasonRes.data) setSeason(seasonRes.data);
    if (profileRes.data) setMyProfile(profileRes.data);

    const baseLookbackMs =
      Date.now() - Math.max(nextSettings.cooldown_seconds, 60) * 1000;
    const globalResetMs = nextSettings.global_cooldown_reset_at
      ? new Date(nextSettings.global_cooldown_reset_at).getTime()
      : 0;
    const userResetMs = nextProfile.cooldown_reset_at
      ? new Date(nextProfile.cooldown_reset_at).getTime()
      : 0;
    const lookbackIso = new Date(
      Math.max(baseLookbackMs, globalResetMs, userResetMs)
    ).toISOString();

    const [lbRes, recentVotesRes, castCountRes, statsRes] = await Promise.all([
      supabase.rpc("get_season_leaderboard", { p_season_id: nextSeason.id }),
      supabase
        .from("votes")
        .select("target_id, created_at")
        .eq("voter_id", currentUserProfile.id)
        .eq("is_revoked", false)
        .eq("is_adm_adjustment", false)
        .gt("created_at", lookbackIso)
        .order("created_at", { ascending: false }),
      supabase
        .from("votes")
        .select("id", { count: "exact", head: true })
        .eq("season_id", nextSeason.id)
        .eq("voter_id", currentUserProfile.id)
        .eq("is_revoked", false)
        .eq("is_adm_adjustment", false),
      supabase.rpc("get_member_profile_stats", {
        p_target_id: currentUserProfile.id,
        p_season_id: nextSeason.id,
      }),
    ]);

    if (lbRes.data) {
      const sorted = sortLeaderboard(lbRes.data);
      setLeaderboard(sorted);
      checkLeaderTransition(sorted);
    }
    if (recentVotesRes.data) {
      rehydrateFromVotes(
        recentVotesRes.data,
        nextSettings.cooldown_seconds,
        new Date().toISOString()
      );
    }
    if (typeof castCountRes.count === "number") {
      setVotesCastCount(castCountRes.count);
    }
    if (statsRes.data) {
      const parsed = statsRes.data as unknown as MemberProfileStats;
      setMyProfileStats(parsed);
      setMyStats({
        top_fan: parsed.top_fan,
        top_hater: parsed.top_hater,
        distribution: parsed.distribution,
        today_extremes_used: parsed.today_extremes_used,
      });
      setTodayExtremesUsed(parsed.today_extremes_used ?? 0);
    }
  }, [
    checkLeaderTransition,
    currentUserProfile.id,
    myProfile,
    rehydrateFromVotes,
    season,
    settings,
  ]);

  const { status: realtimeStatus } = useRealtimeRanking({ onSyncNeeded: syncAll });

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      if (leaderTimerRef.current) clearTimeout(leaderTimerRef.current);
    };
  }, []);

  const handleManualRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    triggerHaptic(12);
    try {
      await syncAll();
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, syncAll]);

  const handleShareCard = useCallback(async () => {
    if (sharing || leaderboard.length === 0) return;
    setSharing(true);
    setShareMenuOpen(false);
    triggerHaptic(18);
    try {
      const lanterna =
        leaderboard.length >= 2 ? leaderboard[leaderboard.length - 1] : null;
      const method = await shareRankingCard({
        groupName: settings.group_name,
        seasonName: season.name,
        standings: leaderboard,
        lanterna,
        appUrl: window.location.origin,
      });
      if (method === "download") {
        showStatusNotice("Card baixado e texto copiado para colar no WhatsApp!");
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      showErrorBanner("Não foi possível gerar o card de compartilhamento.");
    } finally {
      setSharing(false);
    }
  }, [
    leaderboard,
    season.name,
    settings.group_name,
    sharing,
    showErrorBanner,
    showStatusNotice,
  ]);

  const handleShareWeeklySummary = useCallback(async () => {
    if (sharing) return;
    setSharing(true);
    setShareMenuOpen(false);
    triggerHaptic(18);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("get_weekly_summary", {});
      if (error || !data) {
        throw new Error(error ? parseRpcError(error).message : "Falha ao carregar resumo.");
      }

      const method = await shareWeeklySummaryCard({
        groupName: settings.group_name,
        summary: data as unknown as WeeklySummary,
        appUrl: window.location.origin,
      });

      if (method === "download") {
        showStatusNotice("Resumo da semana baixado e texto copiado para o WhatsApp!");
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      showErrorBanner("Não foi possível gerar o Resumo da Semana.");
    } finally {
      setSharing(false);
    }
  }, [settings.group_name, sharing, showErrorBanner, showStatusNotice]);

  const weights = settings.weights_json;

  const { maxWeightVal, minWeightVal } = useMemo(() => {
    if (!weights.length) return { maxWeightVal: 0, minWeightVal: 0 };
    const values = weights.map((w) => w.value);
    return {
      maxWeightVal: Math.max(...values),
      minWeightVal: Math.min(...values),
    };
  }, [weights]);

  const myEntry = useMemo(
    () => leaderboard.find((e) => e.profile_id === currentUserProfile.id) ?? null,
    [leaderboard, currentUserProfile.id]
  );

  const handleRowSelect = useCallback(
    (entry: LeaderboardEntry) => {
      if (entry.profile_id === currentUserProfile.id) {
        setStatsModalOpen(true);
        void syncAll();
        return;
      }

      if (mutedRemainingSeconds > 0) {
        triggerHaptic(15);
        showErrorBanner(
          `Você está de castigo na votação por mais ${formatRemainingSeconds(mutedRemainingSeconds)}.`
        );
        return;
      }

      if (settings.voting_locked) {
        triggerHaptic(15);
        showErrorBanner("As votações estão pausadas pelo ADM no momento.");
        return;
      }

      const remaining = getRemainingSeconds(entry.profile_id);
      if (remaining > 0) {
        triggerHaptic(15);
        showErrorBanner(
          `Aguarde ${formatRemainingSeconds(remaining)} para votar em ${entry.name} de novo.`
        );
        return;
      }

      setSelectedTarget(entry);
    },
    [
      currentUserProfile.id,
      getRemainingSeconds,
      mutedRemainingSeconds,
      settings.voting_locked,
      showErrorBanner,
      syncAll,
    ]
  );

  const applyOptimisticUpdate = useCallback(
    (
      targetId: string,
      nextScore: number,
      deltaMax: number,
      deltaMin: number,
      deltaVotesCount: number
    ) => {
      setLeaderboard((prev) => {
        const sorted = sortLeaderboard(
          prev.map((item) =>
            item.profile_id === targetId
              ? {
                  ...item,
                  total_score: settings.allow_negative_scores
                    ? nextScore
                    : Math.max(0, nextScore),
                  max_votes_received: Math.max(0, item.max_votes_received + deltaMax),
                  min_votes_received: Math.max(0, item.min_votes_received + deltaMin),
                  total_votes_received: Math.max(
                    0,
                    item.total_votes_received + deltaVotesCount
                  ),
                }
              : item
          )
        );
        checkLeaderTransition(sorted);
        return sorted;
      });
    },
    [checkLeaderTransition, settings.allow_negative_scores]
  );

  const executeUndoRpc = useCallback(
    async (voteId: string) => {
      const supabase = createClient();
      const { error } = await supabase.rpc("undo_own_vote", { p_vote_id: voteId });
      if (error) {
        showErrorBanner(parseRpcError(error).message);
        await syncAll();
      }
    },
    [showErrorBanner, syncAll]
  );

  const handleUndo = useCallback(async () => {
    const pending = activeVoteRef.current;
    if (!pending) return;

    triggerHaptic(15);
    dismissUndoToast();

    applyOptimisticUpdate(
      pending.targetId,
      pending.previousScore,
      -pending.deltaMax,
      -pending.deltaMin,
      -1
    );
    setVotesCastCount((c) => Math.max(0, c - 1));
    if (pending.isExtreme) {
      setTodayExtremesUsed((u) => Math.max(0, u - 1));
    }
    clearTargetCooldown(pending.targetId);

    if (pending.realVoteId) {
      activeVoteRef.current = null;
      await executeUndoRpc(pending.realVoteId);
    } else {
      pending.undoRequestedEarly = true;
    }
  }, [applyOptimisticUpdate, clearTargetCooldown, dismissUndoToast, executeUndoRpc]);

  const handleSelectWeight = useCallback(
    async (weight: VoteWeight, note: string) => {
      const target = selectedTarget;
      if (!target) return;

      const deltaMax =
        maxWeightVal !== minWeightVal && weight.value === maxWeightVal ? 1 : 0;
      const deltaMin =
        maxWeightVal !== minWeightVal && weight.value === minWeightVal ? 1 : 0;
      const isExtreme = deltaMax === 1 || deltaMin === 1;
      const effectiveValue = settings.double_points_active
        ? weight.value * 2
        : weight.value;
      const clientKey = `${target.profile_id}-${Date.now()}`;
      const previousScore = target.total_score;
      const rawNextScore = previousScore + effectiveValue;
      const nextScore = settings.allow_negative_scores
        ? rawNextScore
        : Math.max(0, rawNextScore);

      // 1. Feedback tátil + fecha Bottom Sheet imediatamente
      triggerHaptic(25);
      setSelectedTarget(null);
      setFeedbackError(null);

      // 2. Atualização otimista do placar + pulso visual + cooldown local
      applyOptimisticUpdate(target.profile_id, nextScore, deltaMax, deltaMin, 1);
      setVotesCastCount((c) => c + 1);
      if (isExtreme) {
        setTodayExtremesUsed((u) => u + 1);
      }
      triggerScorePulse(target.profile_id);

      if (settings.cooldown_seconds > 0) {
        setTargetCooldownSeconds(target.profile_id, settings.cooldown_seconds);
      }

      const pendingRecord: ActivePendingVote = {
        clientKey,
        targetId: target.profile_id,
        previousScore,
        deltaMax,
        deltaMin,
        isExtreme,
        realVoteId: null,
        undoRequestedEarly: false,
        settled: false,
      };
      activeVoteRef.current = pendingRecord;

      // 3. Toast de Desfazer por 5 segundos
      dismissUndoToast();
      setUndoToast({
        clientKey,
        targetName: target.name,
        label: settings.double_points_active ? `${weight.label} (2×)` : weight.label,
        value: effectiveValue,
        color: weight.color,
      });
      undoTimerRef.current = setTimeout(() => {
        setUndoToast((curr) => (curr?.clientKey === clientKey ? null : curr));
        if (activeVoteRef.current?.clientKey === clientKey && activeVoteRef.current.settled) {
          activeVoteRef.current = null;
        }
      }, 5000);

      // 4. Chamada autoritativa ao PostgreSQL (RPC cast_vote)
      const supabase = createClient();
      const { data, error } = await supabase.rpc("cast_vote", {
        p_target_id: target.profile_id,
        p_weight_key: weight.key,
        p_note: note ? note : null,
      });

      pendingRecord.settled = true;

      if (error || !data) {
        if (!pendingRecord.undoRequestedEarly) {
          applyOptimisticUpdate(
            target.profile_id,
            previousScore,
            -deltaMax,
            -deltaMin,
            -1
          );
          setVotesCastCount((c) => Math.max(0, c - 1));
          if (isExtreme) {
            setTodayExtremesUsed((u) => Math.max(0, u - 1));
          }
          clearTargetCooldown(target.profile_id);
        }
        if (activeVoteRef.current?.clientKey === clientKey) {
          activeVoteRef.current = null;
          dismissUndoToast();
        }

        const parsed = parseRpcError(error);
        if (parsed.code === "COOLDOWN_ACTIVE" && parsed.remainingSeconds) {
          setTargetCooldownSeconds(target.profile_id, parsed.remainingSeconds);
        }
        showErrorBanner(parsed.message);
        void syncAll();
        return;
      }

      const response = data as unknown as CastVoteResponse;
      pendingRecord.realVoteId = response.vote.id;

      if (pendingRecord.undoRequestedEarly) {
        activeVoteRef.current = null;
        await executeUndoRpc(response.vote.id);
        return;
      }

      if (response.cooldown_seconds > 0) {
        setTargetCooldown(
          target.profile_id,
          response.cooldown_ends_at,
          response.server_now
        );
      }
    },
    [
      applyOptimisticUpdate,
      clearTargetCooldown,
      dismissUndoToast,
      executeUndoRpc,
      maxWeightVal,
      minWeightVal,
      selectedTarget,
      setTargetCooldown,
      setTargetCooldownSeconds,
      settings.allow_negative_scores,
      settings.cooldown_seconds,
      settings.double_points_active,
      showErrorBanner,
      syncAll,
      triggerScorePulse,
    ]
  );

  // Pull-to-refresh simples e fluido no topo da tela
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

  const isAdmOrCoAdm =
    myProfile.role === "adm" || myProfile.role === "co_adm";

  const announcement = settings.announcement_text?.trim() ?? "";

  return (
    <AppShell
      groupName={settings.group_name}
      seasonName={season.name}
      votingLocked={settings.voting_locked}
      doublePointsActive={settings.double_points_active}
      showAdminShortcut={isAdmOrCoAdm}
      realtimeStatus={realtimeStatus}
    >
      <div
        className="space-y-3"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Indicador visual do pull-to-refresh */}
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

        {/* Mural / Aviso fixo do ADM */}
        {announcement && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-400/30 bg-emerald-500/12 px-3.5 py-2.5 text-xs text-emerald-100">
            <Megaphone
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Mural do ADM
              </p>
              <p className="mt-0.5 leading-snug break-words">{announcement}</p>
            </div>
          </div>
        )}

        {/* Alerta de castigo ativo */}
        {mutedRemainingSeconds > 0 && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-200"
          >
            <Lock className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span className="tabular-nums">
              Você está de castigo na votação por mais{" "}
              <strong>{formatRemainingSeconds(mutedRemainingSeconds)}</strong>.
            </span>
          </div>
        )}

        {/* Barra utilitária: Compartilhar placar + Atualizar */}
        <div className="flex items-center justify-between gap-2">
          <span className="tabular-nums text-xs font-medium text-zinc-400">
            {leaderboard.length}{" "}
            {leaderboard.length === 1 ? "participante" : "participantes"}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setShareMenuOpen(true);
              }}
              disabled={sharing || leaderboard.length === 0}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-2xl border border-emerald-400/25 bg-emerald-500/12 px-3 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20 active:scale-95 disabled:opacity-50"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{sharing ? "Gerando..." : "Compartilhar"}</span>
            </button>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              aria-label="Atualizar ranking"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300 transition-colors hover:bg-white/10 active:scale-95 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin text-emerald-400" : ""}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* Celebração na troca de líder (#1) */}
        <AnimatePresence>
          {leaderBannerName && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              className="flex items-center gap-2.5 rounded-2xl border border-amber-400/40 bg-gradient-to-r from-amber-500/20 to-amber-500/5 px-3.5 py-2.5 text-xs font-semibold text-amber-200"
            >
              <Crown className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>
                Novo líder! <strong className="text-zinc-50">{leaderBannerName}</strong>{" "}
                assumiu o #1!
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {statusNotice && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-medium text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{statusNotice}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {feedbackError && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              <span>{feedbackError}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {leaderboard.length <= 1 && (
          <div className="rounded-3xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-xs text-zinc-200">
            <div className="flex items-center gap-2 font-semibold text-emerald-300">
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Chame os crias para o grupo</span>
            </div>
            <p className="mt-1 leading-relaxed text-zinc-300">
              Você ainda é o único participante ativo. Compartilhe o link do app e o{" "}
              <span className="inline-flex items-center gap-1 font-semibold text-zinc-100">
                <KeyRound className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                código de convite
              </span>{" "}
              para começar a votação!
            </p>
          </div>
        )}

        <LayoutGroup>
          <div className="space-y-2.5">
            {leaderboard.map((entry, idx) => (
              <ParticipantRow
                key={entry.profile_id}
                entry={entry}
                isSelf={entry.profile_id === currentUserProfile.id}
                isLeader={idx === 0 && leaderboard.length > 0}
                isLanterna={leaderboard.length >= 2 && idx === leaderboard.length - 1}
                cooldownSeconds={getRemainingSeconds(entry.profile_id)}
                isPulsing={pulsingTargetId === entry.profile_id}
                onSelect={handleRowSelect}
                onOpenProfile={setProfileTarget}
              />
            ))}
          </div>
        </LayoutGroup>
      </div>

      {/* Gaveta de escolha de compartilhamento (WhatsApp) */}
      <AnimatePresence>
        {shareMenuOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-menu-title"
          >
            <motion.button
              type="button"
              aria-label="Fechar compartilhamento"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShareMenuOpen(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
              className="relative z-10 w-full max-w-lg space-y-3 rounded-t-3xl border-t border-x border-white/12 bg-zinc-900/95 px-4 pt-3 pb-6 pb-safe backdrop-blur-2xl"
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-white/20" />
              <div className="flex items-center justify-between gap-2">
                <h3
                  id="share-menu-title"
                  className="text-base font-bold text-zinc-50"
                >
                  Compartilhar no WhatsApp
                </h3>
                <button
                  type="button"
                  onClick={() => setShareMenuOpen(false)}
                  aria-label="Fechar"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleShareCard()}
                  className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-left hover:bg-emerald-500/15 active:scale-[0.98]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                    <Trophy className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-zinc-100">
                      Placar Geral da Temporada
                    </p>
                    <p className="text-xs text-zinc-400">
                      Top 3 + Lanterna de {season.name}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void handleShareWeeklySummary()}
                  className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-left hover:bg-amber-500/15 active:scale-[0.98]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                    <CalendarDays className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-zinc-100">
                      Resumo da Semana (últimos 7 dias)
                    </p>
                    <p className="text-xs text-zinc-400">
                      MVP, Zicado da semana, mais votou e melhor resenha
                    </p>
                  </div>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <VoteBottomSheet
        target={selectedTarget}
        weights={weights}
        votingLocked={settings.voting_locked}
        doublePointsActive={settings.double_points_active}
        requireNoteOnExtreme={settings.require_note_on_extreme}
        mutedRemainingSeconds={mutedRemainingSeconds}
        dailyExtremeLimit={settings.daily_extreme_limit}
        todayExtremesUsed={todayExtremesUsed}
        onClose={() => setSelectedTarget(null)}
        onSelectWeight={handleSelectWeight}
      />

      <MemberProfileModal
        target={profileTarget}
        seasonId={season.id}
        weights={weights}
        cooldownSeconds={
          profileTarget ? getRemainingSeconds(profileTarget.profile_id) : 0
        }
        votingLocked={settings.voting_locked}
        onClose={() => setProfileTarget(null)}
        onVoteNow={(entry) => handleRowSelect(entry)}
      />

      <UndoVoteToast toast={undoToast} onUndo={handleUndo} />

      <MyStatsModal
        open={statsModalOpen}
        profile={myProfile}
        entry={myEntry}
        votesCastCount={votesCastCount}
        weights={weights}
        stats={myStats}
        autoBadges={myProfileStats?.auto_badges ?? []}
        customBadges={myProfileStats?.custom_badges ?? []}
        onClose={() => setStatsModalOpen(false)}
        onProfileUpdated={(updated) => {
          setMyProfile(updated);
          void syncAll();
        }}
      />
    </AppShell>
  );
}

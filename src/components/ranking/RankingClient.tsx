"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { AlertCircle, KeyRound, Users } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { MyStatsModal } from "@/components/ranking/MyStatsModal";
import { ParticipantRow } from "@/components/ranking/ParticipantRow";
import { UndoVoteToast, type UndoToastState } from "@/components/ranking/UndoVoteToast";
import { VoteBottomSheet } from "@/components/ranking/VoteBottomSheet";
import { useCooldownTimers, type RecentVoteTiming } from "@/hooks/useCooldownTimers";
import { useRealtimeRanking } from "@/hooks/useRealtimeRanking";
import { formatRemainingSeconds, parseRpcError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/haptic";
import { sortLeaderboard } from "@/lib/ranking";
import { createClient } from "@/lib/supabase/client";
import type {
  CastVoteResponse,
  LeaderboardEntry,
  Profile,
  PublicAppSettings,
  Season,
  VoteWeight,
} from "@/types/database";

interface RankingClientProps {
  currentUserProfile: Profile;
  initialSeason: Season;
  initialSettings: PublicAppSettings;
  initialLeaderboard: LeaderboardEntry[];
  initialMyRecentVotes: RecentVoteTiming[];
  initialVotesCastCount: number;
  initialServerNow: string;
}

interface ActivePendingVote {
  clientKey: string;
  targetId: string;
  previousScore: number;
  deltaMax: number;
  deltaMin: number;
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
  initialServerNow,
}: RankingClientProps) {
  const [myProfile, setMyProfile] = useState<Profile>(currentUserProfile);
  const [season, setSeason] = useState<Season>(initialSeason);
  const [settings, setSettings] = useState<PublicAppSettings>(initialSettings);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() =>
    sortLeaderboard(initialLeaderboard)
  );
  const [votesCastCount, setVotesCastCount] = useState<number>(initialVotesCastCount);

  const [selectedTarget, setSelectedTarget] = useState<LeaderboardEntry | null>(null);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [pulsingTargetId, setPulsingTargetId] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const activeVoteRef = useRef<ActivePendingVote | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

    if (settingsRes.data) setSettings(settingsRes.data);
    if (seasonRes.data) setSeason(seasonRes.data);

    const lookbackIso = new Date(
      Date.now() - Math.max(nextSettings.cooldown_seconds, 60) * 1000
    ).toISOString();

    const [lbRes, recentVotesRes, castCountRes] = await Promise.all([
      supabase.rpc("get_season_leaderboard", { p_season_id: nextSeason.id }),
      supabase
        .from("votes")
        .select("target_id, created_at")
        .eq("voter_id", currentUserProfile.id)
        .eq("is_revoked", false)
        .gte("created_at", lookbackIso)
        .order("created_at", { ascending: false }),
      supabase
        .from("votes")
        .select("id", { count: "exact", head: true })
        .eq("season_id", nextSeason.id)
        .eq("voter_id", currentUserProfile.id)
        .eq("is_revoked", false),
    ]);

    if (lbRes.data) {
      setLeaderboard(sortLeaderboard(lbRes.data));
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
  }, [currentUserProfile.id, rehydrateFromVotes, season, settings]);

  const { status: realtimeStatus } = useRealtimeRanking({ onSyncNeeded: syncAll });

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    };
  }, []);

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
    [currentUserProfile.id, getRemainingSeconds, settings.voting_locked, showErrorBanner]
  );

  const applyOptimisticUpdate = useCallback(
    (
      targetId: string,
      nextScore: number,
      deltaMax: number,
      deltaMin: number,
      deltaVotesCount: number
    ) => {
      setLeaderboard((prev) =>
        sortLeaderboard(
          prev.map((item) =>
            item.profile_id === targetId
              ? {
                  ...item,
                  total_score: Math.max(0, nextScore),
                  max_votes_received: Math.max(0, item.max_votes_received + deltaMax),
                  min_votes_received: Math.max(0, item.min_votes_received + deltaMin),
                  total_votes_received: Math.max(
                    0,
                    item.total_votes_received + deltaVotesCount
                  ),
                }
              : item
          )
        )
      );
    },
    []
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

    // Restaura pontuação anterior exata (respeitando piso 0) e libera cooldown
    applyOptimisticUpdate(
      pending.targetId,
      pending.previousScore,
      -pending.deltaMax,
      -pending.deltaMin,
      -1
    );
    setVotesCastCount((c) => Math.max(0, c - 1));
    clearTargetCooldown(pending.targetId);

    if (pending.realVoteId) {
      activeVoteRef.current = null;
      await executeUndoRpc(pending.realVoteId);
    } else {
      // cast_vote ainda em voo: marca para desfazer assim que retornar o ID real
      pending.undoRequestedEarly = true;
    }
  }, [applyOptimisticUpdate, clearTargetCooldown, dismissUndoToast, executeUndoRpc]);

  const handleSelectWeight = useCallback(
    async (weight: VoteWeight) => {
      const target = selectedTarget;
      if (!target) return;

      const deltaMax =
        maxWeightVal !== minWeightVal && weight.value === maxWeightVal ? 1 : 0;
      const deltaMin =
        maxWeightVal !== minWeightVal && weight.value === minWeightVal ? 1 : 0;
      const clientKey = `${target.profile_id}-${Date.now()}`;
      const previousScore = target.total_score;
      const nextScore = Math.max(0, previousScore + weight.value);

      // 1. Feedback tátil + fecha Bottom Sheet imediatamente
      triggerHaptic(25);
      setSelectedTarget(null);
      setFeedbackError(null);

      // 2. Atualização otimista do placar (piso 0) + pulso visual + cooldown local
      applyOptimisticUpdate(target.profile_id, nextScore, deltaMax, deltaMin, 1);
      setVotesCastCount((c) => c + 1);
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
        label: weight.label,
        value: weight.value,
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
      });

      pendingRecord.settled = true;

      if (error || !data) {
        // Rollback completo caso o banco bloqueie (cooldown, cota diária, trava global, etc.)
        if (!pendingRecord.undoRequestedEarly) {
          applyOptimisticUpdate(
            target.profile_id,
            previousScore,
            -deltaMax,
            -deltaMin,
            -1
          );
          setVotesCastCount((c) => Math.max(0, c - 1));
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

      // Se o usuário tocou em "Desfazer" antes do retorno da RPC, executa undo agora
      if (pendingRecord.undoRequestedEarly) {
        activeVoteRef.current = null;
        await executeUndoRpc(response.vote.id);
        return;
      }

      // Sincroniza fim do cooldown com o relógio oficial do servidor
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
      settings.cooldown_seconds,
      showErrorBanner,
      syncAll,
      triggerScorePulse,
    ]
  );

  const isAdmOrCoAdm =
    myProfile.role === "adm" || myProfile.role === "co_adm";

  return (
    <AppShell
      groupName={settings.group_name}
      seasonName={season.name}
      votingLocked={settings.voting_locked}
      showAdminShortcut={isAdmOrCoAdm}
      realtimeStatus={realtimeStatus}
    >
      <div className="space-y-3">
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
              />
            ))}
          </div>
        </LayoutGroup>
      </div>

      <VoteBottomSheet
        target={selectedTarget}
        weights={weights}
        votingLocked={settings.voting_locked}
        onClose={() => setSelectedTarget(null)}
        onSelectWeight={handleSelectWeight}
      />

      <UndoVoteToast toast={undoToast} onUndo={handleUndo} />

      <MyStatsModal
        open={statsModalOpen}
        profile={myProfile}
        entry={myEntry}
        votesCastCount={votesCastCount}
        onClose={() => setStatsModalOpen(false)}
        onProfileUpdated={(updated) => {
          setMyProfile(updated);
          void syncAll();
        }}
      />
    </AppShell>
  );
}

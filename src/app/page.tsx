import { redirect } from "next/navigation";
import { RankingClient } from "@/components/ranking/RankingClient";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_WEIGHTS,
  type MemberProfileStats,
  type MySeasonStats,
} from "@/types/database";

export const dynamic = "force-dynamic";

async function loadInitialRankingData() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const nowMs = Date.now();
  const serverNowIso = new Date(nowMs).toISOString();

  const [profileRes, settingsRes, seasonRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
  ]);

  const profile = profileRes.data;
  if (!profile) {
    redirect("/onboarding");
  }

  if (!profile.is_active) {
    redirect("/onboarding?suspended=1");
  }

  const settings = settingsRes.data ?? {
    id: 1,
    group_name: "RESENHOMETRO",
    weights_json: DEFAULT_WEIGHTS,
    cooldown_seconds: 180,
    daily_extreme_limit: 0,
    voting_locked: false,
    double_points_active: false,
    signups_locked: false,
    allow_negative_scores: false,
    require_note_on_extreme: false,
    announcement_text: null,
    global_cooldown_reset_at: null,
    featured_vote_id: null,
    featured_vote_at: null,
    updated_at: serverNowIso,
  };

  const season = seasonRes.data ?? {
    id: 1,
    name: "Temporada 1",
    is_active: true,
    started_at: serverNowIso,
    ended_at: null,
    final_standings_json: null,
  };

  const baseLookbackMs = nowMs - Math.max(settings.cooldown_seconds, 60) * 1000;
  const globalResetMs = settings.global_cooldown_reset_at
    ? new Date(settings.global_cooldown_reset_at).getTime()
    : 0;
  const userResetMs = profile.cooldown_reset_at
    ? new Date(profile.cooldown_reset_at).getTime()
    : 0;
  const effectiveLookbackMs = Math.max(baseLookbackMs, globalResetMs, userResetMs);
  const lookbackIso = new Date(effectiveLookbackMs).toISOString();

  const [leaderboardRes, recentVotesRes, castCountRes, myProfileStatsRes] =
    await Promise.all([
      supabase.rpc("get_season_leaderboard", { p_season_id: season.id }),
      supabase
        .from("votes")
        .select("target_id, created_at")
        .eq("voter_id", profile.id)
        .eq("is_revoked", false)
        .eq("is_adm_adjustment", false)
        .gt("created_at", lookbackIso)
        .order("created_at", { ascending: false }),
      supabase
        .from("votes")
        .select("id", { count: "exact", head: true })
        .eq("season_id", season.id)
        .eq("voter_id", profile.id)
        .eq("is_revoked", false)
        .eq("is_adm_adjustment", false),
      supabase.rpc("get_member_profile_stats", {
        p_target_id: profile.id,
        p_season_id: season.id,
      }),
    ]);

  const parsedProfileStats =
    (myProfileStatsRes.data ?? null) as MemberProfileStats | null;
  const myStats: MySeasonStats | null = parsedProfileStats
    ? {
        top_fan: parsedProfileStats.top_fan,
        top_hater: parsedProfileStats.top_hater,
        distribution: parsedProfileStats.distribution,
        today_extremes_used: parsedProfileStats.today_extremes_used,
      }
    : null;

  return {
    profile,
    season,
    settings,
    leaderboard: leaderboardRes.data ?? [],
    recentVotes: recentVotesRes.data ?? [],
    votesCastCount: castCountRes.count ?? 0,
    myStats,
    myProfileStats: parsedProfileStats,
    serverNowIso,
  };
}

export default async function HomePage() {
  const data = await loadInitialRankingData();

  return (
    <RankingClient
      currentUserProfile={data.profile}
      initialSeason={data.season}
      initialSettings={data.settings}
      initialLeaderboard={data.leaderboard}
      initialMyRecentVotes={data.recentVotes}
      initialVotesCastCount={data.votesCastCount}
      initialMyStats={data.myStats}
      initialMyProfileStats={data.myProfileStats}
      initialServerNow={data.serverNowIso}
    />
  );
}

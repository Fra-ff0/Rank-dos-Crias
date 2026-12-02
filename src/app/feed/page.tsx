import { redirect } from "next/navigation";
import { ActivityFeedClient } from "@/components/feed/ActivityFeedClient";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_WEIGHTS } from "@/types/database";

export const dynamic = "force-dynamic";

async function loadFeedData() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const serverNowIso = new Date().toISOString();

  const [profileRes, settingsRes, seasonRes, profilesRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
    supabase.from("profiles").select("*").order("name", { ascending: true }),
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

  const { data: votes } = await supabase
    .from("votes")
    .select("*")
    .eq("season_id", season.id)
    .order("created_at", { ascending: false })
    .limit(80);

  const voteList = votes ?? [];
  let featuredVote = settings.featured_vote_id
    ? (voteList.find((v) => v.id === settings.featured_vote_id) ?? null)
    : null;

  if (settings.featured_vote_id && !featuredVote) {
    const { data: extraFeatured } = await supabase
      .from("votes")
      .select("*")
      .eq("id", settings.featured_vote_id)
      .maybeSingle();
    featuredVote = extraFeatured ?? null;
  }

  const allVoteIds = Array.from(
    new Set([
      ...voteList.map((v) => v.id),
      ...(featuredVote ? [featuredVote.id] : []),
    ])
  );

  const { data: likes } =
    allVoteIds.length > 0
      ? await supabase
          .from("vote_likes")
          .select("vote_id, user_id")
          .in("vote_id", allVoteIds)
      : { data: [] };

  return {
    profile,
    season,
    settings,
    votes: voteList,
    likes: likes ?? [],
    featuredVote,
    profiles: profilesRes.data ?? [profile],
    serverNowIso,
  };
}

export default async function FeedPage() {
  const data = await loadFeedData();

  return (
    <ActivityFeedClient
      currentUserProfile={data.profile}
      initialSeason={data.season}
      initialSettings={data.settings}
      initialVotes={data.votes}
      initialLikes={data.likes}
      initialFeaturedVote={data.featuredVote}
      initialProfiles={data.profiles}
      initialServerNow={data.serverNowIso}
    />
  );
}

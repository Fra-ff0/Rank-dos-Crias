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

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    redirect("/onboarding");
  }

  if (!profile.is_active) {
    redirect("/onboarding?suspended=1");
  }

  const serverNowIso = new Date().toISOString();

  const [settingsRes, seasonRes, profilesRes] = await Promise.all([
    supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
    supabase.from("profiles").select("*").order("name", { ascending: true }),
  ]);

  const settings = settingsRes.data ?? {
    id: 1,
    group_name: "Rank dos Crias",
    weights_json: DEFAULT_WEIGHTS,
    cooldown_seconds: 180,
    daily_extreme_limit: 0,
    voting_locked: false,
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

  return {
    profile,
    season,
    settings,
    votes: votes ?? [],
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
      initialProfiles={data.profiles}
      initialServerNow={data.serverNowIso}
    />
  );
}

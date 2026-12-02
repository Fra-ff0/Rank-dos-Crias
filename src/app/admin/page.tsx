import { redirect } from "next/navigation";
import { AdminPanelClient } from "@/components/admin/AdminPanelClient";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_WEIGHTS } from "@/types/database";

export const dynamic = "force-dynamic";

async function loadAdminData() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const serverNowIso = new Date().toISOString();

  const [
    profileRes,
    pubRes,
    admSettingsRes,
    seasonRes,
    archivedSeasonsRes,
    membersRes,
    auditLogsRes,
    badgesRes,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("app_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
    supabase
      .from("seasons")
      .select("*")
      .eq("is_active", false)
      .order("ended_at", { ascending: false }),
    supabase.from("profiles").select("*").order("name", { ascending: true }),
    supabase
      .from("admin_audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(60),
    supabase
      .from("member_badges")
      .select("*")
      .order("created_at", { ascending: false }),
  ]);

  const profile = profileRes.data;
  if (!profile) {
    redirect("/onboarding");
  }

  if (!profile.is_active) {
    redirect("/onboarding?suspended=1");
  }

  if (profile.role !== "adm" && profile.role !== "co_adm") {
    redirect("/");
  }

  const publicSettings = pubRes.data ?? {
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

  return {
    profile,
    season,
    archivedSeasons: archivedSeasonsRes.data ?? [],
    admSettings: profile.role === "adm" ? (admSettingsRes.data ?? null) : null,
    publicSettings,
    members: membersRes.data ?? [profile],
    auditLogs: auditLogsRes.data ?? [],
    badges: badgesRes.data ?? [],
    serverNowIso,
  };
}

export default async function AdminPage() {
  const data = await loadAdminData();

  return (
    <AdminPanelClient
      currentUserProfile={data.profile}
      initialSeason={data.season}
      initialArchivedSeasons={data.archivedSeasons}
      initialSettings={data.admSettings}
      initialPublicSettings={data.publicSettings}
      initialMembers={data.members}
      initialAuditLogs={data.auditLogs}
      initialBadges={data.badges}
      initialServerNow={data.serverNowIso}
    />
  );
}

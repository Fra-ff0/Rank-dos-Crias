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

  if (profile.role !== "adm" && profile.role !== "co_adm") {
    redirect("/");
  }

  const serverNowIso = new Date().toISOString();

  const [pubRes, admSettingsRes, seasonRes, membersRes] = await Promise.all([
    supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
    profile.role === "adm"
      ? supabase.from("app_settings").select("*").eq("id", 1).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
    supabase.from("profiles").select("*").order("name", { ascending: true }),
  ]);

  const publicSettings = pubRes.data ?? {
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

  return {
    profile,
    season,
    admSettings: admSettingsRes.data ?? null,
    publicSettings,
    members: membersRes.data ?? [profile],
  };
}

export default async function AdminPage() {
  const data = await loadAdminData();

  return (
    <AdminPanelClient
      currentUserProfile={data.profile}
      initialSeason={data.season}
      initialSettings={data.admSettings}
      initialPublicSettings={data.publicSettings}
      initialMembers={data.members}
    />
  );
}

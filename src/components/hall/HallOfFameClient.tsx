"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Award, ShieldCheck } from "lucide-react";
import { SeasonArchiveCard } from "@/components/hall/SeasonArchiveCard";
import { AppShell } from "@/components/layout/AppShell";
import { useRealtimeRanking } from "@/hooks/useRealtimeRanking";
import { createClient } from "@/lib/supabase/client";
import type { Profile, PublicAppSettings, Season } from "@/types/database";

interface HallOfFameClientProps {
  currentUserProfile: Profile;
  initialActiveSeason: Season;
  initialSettings: PublicAppSettings;
  initialClosedSeasons: Season[];
}

export function HallOfFameClient({
  currentUserProfile,
  initialActiveSeason,
  initialSettings,
  initialClosedSeasons,
}: HallOfFameClientProps) {
  const [activeSeason, setActiveSeason] = useState<Season>(initialActiveSeason);
  const [settings, setSettings] = useState<PublicAppSettings>(initialSettings);
  const [closedSeasons, setClosedSeasons] = useState<Season[]>(initialClosedSeasons);

  const isModerator =
    currentUserProfile.role === "adm" || currentUserProfile.role === "co_adm";

  const syncHall = useCallback(async () => {
    const supabase = createClient();

    const [settingsRes, activeRes, closedRes] = await Promise.all([
      supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
      supabase
        .from("seasons")
        .select("*")
        .eq("is_active", false)
        .order("ended_at", { ascending: false }),
    ]);

    if (settingsRes.data) setSettings(settingsRes.data);
    if (activeRes.data) setActiveSeason(activeRes.data);
    if (closedRes.data) setClosedSeasons(closedRes.data);
  }, []);

  const { status: realtimeStatus } = useRealtimeRanking({ onSyncNeeded: syncHall });

  return (
    <AppShell
      groupName={settings.group_name}
      seasonName={activeSeason.name}
      votingLocked={settings.voting_locked}
      doublePointsActive={settings.double_points_active}
      showAdminShortcut={isModerator}
      realtimeStatus={realtimeStatus}
    >
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-zinc-50">
            Hall da Fama
          </h2>
          <p className="text-xs text-zinc-400">
            Pódio e lanterna imutáveis de todas as temporadas encerradas
          </p>
        </div>

        {closedSeasons.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-white/10 bg-zinc-900/65 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-500/15 text-amber-300">
              <Award className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-zinc-100">
                Nenhuma temporada encerrada ainda
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                A <strong className="text-zinc-200">{activeSeason.name}</strong> ainda
                está valendo! Quando o ADM encerrar a temporada, o pódio e o lanterna
                ficarão gravados aqui.
              </p>
            </div>

            {currentUserProfile.role === "adm" && (
              <Link
                href="/admin"
                className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                <span>Gerenciar temporada no ADM</span>
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {closedSeasons.map((season) => (
              <SeasonArchiveCard
                key={season.id}
                season={season}
                groupName={settings.group_name}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

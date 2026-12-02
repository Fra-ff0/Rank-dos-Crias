"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Award, Crown, ShieldCheck } from "lucide-react";
import { SeasonArchiveCard } from "@/components/hall/SeasonArchiveCard";
import { AppShell } from "@/components/layout/AppShell";
import { BadgeGlyph } from "@/components/ranking/BadgesGrid";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useRealtimeRanking } from "@/hooks/useRealtimeRanking";
import { createClient } from "@/lib/supabase/client";
import type {
  MemberBadge,
  Profile,
  PublicAppSettings,
  Season,
} from "@/types/database";

interface HallOfFameClientProps {
  currentUserProfile: Profile;
  initialActiveSeason: Season;
  initialSettings: PublicAppSettings;
  initialClosedSeasons: Season[];
  initialBadges: MemberBadge[];
  initialProfiles: Profile[];
}

export function HallOfFameClient({
  currentUserProfile,
  initialActiveSeason,
  initialSettings,
  initialClosedSeasons,
  initialBadges,
  initialProfiles,
}: HallOfFameClientProps) {
  const [activeSeason, setActiveSeason] = useState<Season>(initialActiveSeason);
  const [settings, setSettings] = useState<PublicAppSettings>(initialSettings);
  const [closedSeasons, setClosedSeasons] = useState<Season[]>(initialClosedSeasons);
  const [badges, setBadges] = useState<MemberBadge[]>(initialBadges);
  const [profiles, setProfiles] = useState<Profile[]>(initialProfiles);

  const isModerator =
    currentUserProfile.role === "adm" || currentUserProfile.role === "co_adm";

  const syncHall = useCallback(async () => {
    const supabase = createClient();

    const [settingsRes, activeRes, closedRes, badgesRes, profilesRes] =
      await Promise.all([
        supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
        supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
        supabase
          .from("seasons")
          .select("*")
          .eq("is_active", false)
          .order("ended_at", { ascending: false }),
        supabase
          .from("member_badges")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("profiles").select("*").order("name", { ascending: true }),
      ]);

    if (settingsRes.data) setSettings(settingsRes.data);
    if (activeRes.data) setActiveSeason(activeRes.data);
    if (closedRes.data) setClosedSeasons(closedRes.data);
    if (badgesRes.data) setBadges(badgesRes.data);
    if (profilesRes.data) setProfiles(profilesRes.data);
  }, []);

  const profileMap = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const p of profiles) {
      map.set(p.id, p);
    }
    return map;
  }, [profiles]);

  const championTally = useMemo(() => {
    const counts = new Map<
      string,
      { profile_id: string; name: string; avatar_url: string | null; titles: number }
    >();
    for (const s of closedSeasons) {
      const winner = s.final_standings_json?.podium?.[0];
      if (!winner) continue;
      const prev = counts.get(winner.profile_id);
      counts.set(winner.profile_id, {
        profile_id: winner.profile_id,
        name: profileMap.get(winner.profile_id)?.name ?? winner.name,
        avatar_url:
          profileMap.get(winner.profile_id)?.avatar_url ?? winner.avatar_url,
        titles: (prev?.titles ?? 0) + 1,
      });
    }
    return Array.from(counts.values()).sort((a, b) => b.titles - a.titles);
  }, [closedSeasons, profileMap]);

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

        {(championTally.length > 0 || badges.length > 0) && (
          <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-bold text-zinc-100">
                  Galeria de Títulos & Medalhas do Grupo
                </h3>
                <p className="text-xs text-zinc-400">
                  Campeões acumulados e títulos especiais entregues pelo ADM
                </p>
              </div>
            </div>

            {championTally.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  Maiores Campeões
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {championTally.map((item) => (
                    <div
                      key={item.profile_id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-amber-400/25 bg-amber-500/10 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <UserAvatar
                          src={item.avatar_url}
                          name={item.name}
                          sizeClassName="h-8 w-8"
                          textClassName="text-[10px] font-bold text-amber-200"
                        />
                        <span className="truncate text-xs font-semibold text-zinc-100">
                          {item.name}
                        </span>
                      </div>
                      <span className="tabular-nums shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                        {item.titles}× Campeão
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {badges.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Títulos Especiais do ADM
                </p>
                <div className="space-y-2">
                  {badges.map((badge) => {
                    const holder = profileMap.get(badge.profile_id);
                    return (
                      <div
                        key={badge.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-950/70 px-3 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15"
                            style={{
                              color: badge.color,
                              backgroundColor: `${badge.color}20`,
                            }}
                          >
                            <BadgeGlyph icon={badge.icon} className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-zinc-100">
                              {badge.title}
                            </p>
                            <p className="truncate text-[11px] text-zinc-400">
                              Para{" "}
                              <strong className="text-zinc-200">
                                {holder?.name ?? "Cria"}
                              </strong>
                              {badge.description ? ` · ${badge.description}` : ""}
                            </p>
                          </div>
                        </div>
                        {holder && (
                          <UserAvatar
                            src={holder.avatar_url}
                            name={holder.name}
                            sizeClassName="h-8 w-8"
                            textClassName="text-[10px] font-bold text-zinc-200"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}

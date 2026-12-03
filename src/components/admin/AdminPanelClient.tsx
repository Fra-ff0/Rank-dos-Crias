"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  History,
  Settings2,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { AdminAuditTab } from "@/components/admin/AdminAuditTab";
import { AdminMembersTab } from "@/components/admin/AdminMembersTab";
import { AdminSeasonsTab } from "@/components/admin/AdminSeasonsTab";
import { AdminSettingsTab } from "@/components/admin/AdminSettingsTab";
import { AppShell } from "@/components/layout/AppShell";
import { useRealtimeRanking } from "@/hooks/useRealtimeRanking";
import { parseRpcError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/haptic";
import { createClient } from "@/lib/supabase/client";
import type {
  AdminAuditLog,
  AppSettings,
  BadgeIcon,
  MemberBadge,
  Profile,
  PublicAppSettings,
  Season,
  UserRole,
  VoteWeight,
} from "@/types/database";

type AdminTab = "rules" | "members" | "seasons" | "audit";

type InstantToggleField =
  | "voting_locked"
  | "double_points_active"
  | "signups_locked"
  | "allow_negative_scores"
  | "require_note_on_extreme";

interface AdminPanelClientProps {
  currentUserProfile: Profile;
  initialSeason: Season;
  initialArchivedSeasons: Season[];
  initialSettings: AppSettings | null;
  initialPublicSettings: PublicAppSettings;
  initialMembers: Profile[];
  initialAuditLogs: AdminAuditLog[];
  initialBadges: MemberBadge[];
  initialServerNow: string;
}

export function AdminPanelClient({
  currentUserProfile,
  initialSeason,
  initialArchivedSeasons,
  initialSettings,
  initialPublicSettings,
  initialMembers,
  initialAuditLogs,
  initialBadges,
  initialServerNow,
}: AdminPanelClientProps) {
  const isFullAdm = currentUserProfile.role === "adm";

  const [activeTab, setActiveTab] = useState<AdminTab>("rules");
  const [season, setSeason] = useState<Season>(initialSeason);
  const [archivedSeasons, setArchivedSeasons] = useState<Season[]>(
    initialArchivedSeasons
  );
  const [settings, setSettings] = useState<AppSettings | null>(initialSettings);
  const [publicSettings, setPublicSettings] =
    useState<PublicAppSettings>(initialPublicSettings);
  const [members, setMembers] = useState<Profile[]>(initialMembers);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>(initialAuditLogs);
  const [badges, setBadges] = useState<MemberBadge[]>(initialBadges);

  const [nowMs, setNowMs] = useState(() => Date.parse(initialServerNow));
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [togglingKey, setTogglingKey] = useState<InstantToggleField | null>(null);
  const [savingRules, setSavingRules] = useState(false);
  const [resettingGlobalCooldown, setResettingGlobalCooldown] = useState(false);
  const [memberBusyKey, setMemberBusyKey] = useState<string | null>(null);
  const [renamingSeason, setRenamingSeason] = useState(false);
  const [resettingSeason, setResettingSeason] = useState(false);
  const [closingSeason, setClosingSeason] = useState(false);
  const [deletingSeasonId, setDeletingSeasonId] = useState<number | null>(null);
  const [refreshingAudit, setRefreshingAudit] = useState(false);

  const hasMutedMember = members.some(
    (m) => m.voting_muted_until && Date.parse(m.voting_muted_until) > nowMs
  );

  useEffect(() => {
    if (!hasMutedMember && activeTab !== "audit") return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, hasMutedMember ? 1000 : 30000);
    return () => clearInterval(interval);
  }, [activeTab, hasMutedMember]);

  const showBanner = useCallback(
    (type: "success" | "error", text: string) => {
      setBanner({ type, text });
      if (type === "success") {
        setTimeout(() => {
          setBanner((curr) => (curr?.text === text ? null : curr));
        }, 4500);
      }
    },
    []
  );

  const syncAdmin = useCallback(async () => {
    const supabase = createClient();
    const [
      pubRes,
      admRes,
      seasonRes,
      archivedRes,
      membersRes,
      auditRes,
      badgesRes,
    ] = await Promise.all([
      supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
      isFullAdm
        ? supabase.from("app_settings").select("*").eq("id", 1).maybeSingle()
        : Promise.resolve({ data: null }),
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

    if (pubRes.data) setPublicSettings(pubRes.data);
    if (admRes.data) setSettings(admRes.data);
    if (seasonRes.data) setSeason(seasonRes.data);
    if (archivedRes.data) setArchivedSeasons(archivedRes.data);
    if (membersRes.data) setMembers(membersRes.data);
    if (auditRes.data) setAuditLogs(auditRes.data);
    if (badgesRes.data) setBadges(badgesRes.data);
  }, [isFullAdm]);

  const { status: realtimeStatus } = useRealtimeRanking({
    onSyncNeeded: syncAdmin,
  });

  // 1. Chaves instantâneas (Regras)
  async function handleInstantToggle(
    field: InstantToggleField,
    nextValue: boolean
  ) {
    if (!isFullAdm || !settings || togglingKey) return;
    setTogglingKey(field);
    triggerHaptic(15);

    const patch: Partial<Pick<AppSettings, InstantToggleField>> =
      field === "voting_locked"
        ? { voting_locked: nextValue }
        : field === "double_points_active"
          ? { double_points_active: nextValue }
          : field === "signups_locked"
            ? { signups_locked: nextValue }
            : field === "allow_negative_scores"
              ? { allow_negative_scores: nextValue }
              : { require_note_on_extreme: nextValue };

    const supabase = createClient();
    const { data, error } = await supabase
      .from("app_settings")
      .update(patch)
      .eq("id", 1)
      .select("*")
      .single();

    setTogglingKey(null);

    if (error || !data) {
      triggerHaptic([30, 40, 30]);
      showBanner(
        "error",
        error ? parseRpcError(error).message : "Erro ao atualizar regra."
      );
      return;
    }

    setSettings(data);
    setPublicSettings((prev) => ({ ...prev, [field]: nextValue }));
    void syncAdmin();

    const labels: Record<InstantToggleField, [string, string]> = {
      voting_locked: ["Votações pausadas.", "Votações liberadas."],
      double_points_active: [
        "Modo Resenha em Dobro (2×) ativado!",
        "Modo Resenha em Dobro desativado.",
      ],
      signups_locked: [
        "Novos cadastros travados.",
        "Novos cadastros liberados.",
      ],
      allow_negative_scores: [
        "Pontuação negativa liberada no placar.",
        "Piso zero ativado no placar.",
      ],
      require_note_on_extreme: [
        "Motivo escrito agora é obrigatório em extremos.",
        "Motivo voltou a ser opcional em extremos.",
      ],
    };

    showBanner("success", nextValue ? labels[field][0] : labels[field][1]);
  }

  // 2. Salvar regras editáveis + Mural + Pesos
  async function handleSaveRules(payload: {
    group_name: string;
    invite_code: string;
    announcement_text: string | null;
    cooldown_seconds: number;
    daily_extreme_limit: number;
    weights_json: VoteWeight[];
  }): Promise<boolean> {
    if (!isFullAdm) return false;
    setSavingRules(true);

    const supabase = createClient();
    const { data, error } = await supabase
      .from("app_settings")
      .update(payload)
      .eq("id", 1)
      .select("*")
      .single();

    setSavingRules(false);

    if (error || !data) {
      triggerHaptic([30, 40, 30]);
      showBanner(
        "error",
        error ? parseRpcError(error).message : "Erro ao salvar configurações."
      );
      return false;
    }

    triggerHaptic(25);
    setSettings(data);
    setPublicSettings({
      id: data.id,
      group_name: data.group_name,
      weights_json: data.weights_json,
      cooldown_seconds: data.cooldown_seconds,
      daily_extreme_limit: data.daily_extreme_limit,
      voting_locked: data.voting_locked,
      double_points_active: data.double_points_active,
      signups_locked: data.signups_locked,
      allow_negative_scores: data.allow_negative_scores,
      require_note_on_extreme: data.require_note_on_extreme,
      announcement_text: data.announcement_text,
      global_cooldown_reset_at: data.global_cooldown_reset_at,
      featured_vote_id: data.featured_vote_id,
      featured_vote_at: data.featured_vote_at,
      updated_at: data.updated_at,
    });
    showBanner("success", "Configurações salvas e aplicadas em tempo real.");
    void syncAdmin();
    return true;
  }

  async function handleResetGlobalCooldown() {
    if (!isFullAdm || resettingGlobalCooldown) return;
    setResettingGlobalCooldown(true);
    const supabase = createClient();
    const { error } = await supabase.rpc("adm_reset_cooldown", {
      p_member_id: null,
    });
    setResettingGlobalCooldown(false);

    if (error) {
      triggerHaptic([30, 40, 30]);
      showBanner("error", parseRpcError(error).message);
      return;
    }

    triggerHaptic(25);
    showBanner("success", "Cooldown resetado para todo o grupo agora.");
    void syncAdmin();
  }

  // 3. Ações de Membros
  async function handleRoleChange(memberId: string, nextRole: UserRole) {
    setMemberBusyKey(`role:${memberId}`);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("profiles")
      .update({ role: nextRole })
      .eq("id", memberId)
      .select("*")
      .single();
    setMemberBusyKey(null);

    if (error || !data) {
      triggerHaptic([30, 40, 30]);
      showBanner(
        "error",
        error ? parseRpcError(error).message : "Não foi possível alterar o cargo."
      );
      return;
    }

    triggerHaptic(18);
    setMembers((prev) => prev.map((m) => (m.id === memberId ? data : m)));
    showBanner("success", `Cargo de ${data.name} atualizado.`);
    void syncAdmin();
  }

  async function handleToggleActive(member: Profile) {
    setMemberBusyKey(`active:${member.id}`);
    const supabase = createClient();
    const { data, error } = await supabase
      .from("profiles")
      .update({ is_active: !member.is_active })
      .eq("id", member.id)
      .select("*")
      .single();
    setMemberBusyKey(null);

    if (error || !data) {
      triggerHaptic([30, 40, 30]);
      showBanner(
        "error",
        error ? parseRpcError(error).message : "Erro ao atualizar status."
      );
      return;
    }

    triggerHaptic(18);
    setMembers((prev) => prev.map((m) => (m.id === member.id ? data : m)));
    showBanner(
      "success",
      data.is_active
        ? `${data.name} foi reativado no grupo.`
        : `${data.name} teve o acesso suspenso.`
    );
    void syncAdmin();
  }

  async function handleAdjustScore(
    memberId: string,
    points: number,
    reason: string
  ): Promise<boolean> {
    setMemberBusyKey(`adjust:${memberId}`);
    const supabase = createClient();
    const { error } = await supabase.rpc("adm_adjust_score", {
      p_target_id: memberId,
      p_points: points,
      p_reason: reason,
    });
    setMemberBusyKey(null);

    if (error) {
      triggerHaptic([30, 40, 30]);
      showBanner("error", parseRpcError(error).message);
      return false;
    }

    triggerHaptic(25);
    const formatted = points > 0 ? `+${points}` : `${points}`;
    showBanner("success", `Ajuste ADM (${formatted} pts) registrado no placar.`);
    void syncAdmin();
    return true;
  }

  async function handleSetMute(
    memberId: string,
    minutes: number
  ): Promise<boolean> {
    setMemberBusyKey(`mute:${memberId}`);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("adm_set_member_mute", {
      p_member_id: memberId,
      p_minutes: minutes,
    });
    setMemberBusyKey(null);

    if (error || !data) {
      triggerHaptic([30, 40, 30]);
      showBanner(
        "error",
        error ? parseRpcError(error).message : "Erro ao atualizar castigo."
      );
      return false;
    }

    triggerHaptic(20);
    setNowMs(Date.now());
    setMembers((prev) => prev.map((m) => (m.id === memberId ? data : m)));
    showBanner(
      "success",
      minutes === 0
        ? `Castigo de ${data.name} removido.`
        : `${data.name} silenciado na votação por ${minutes} min.`
    );
    void syncAdmin();
    return true;
  }

  async function handleResetMemberCooldown(memberId: string) {
    setMemberBusyKey(`cooldown:${memberId}`);
    const supabase = createClient();
    const { error } = await supabase.rpc("adm_reset_cooldown", {
      p_member_id: memberId,
    });
    setMemberBusyKey(null);

    if (error) {
      triggerHaptic([30, 40, 30]);
      showBanner("error", parseRpcError(error).message);
      return;
    }

    triggerHaptic(20);
    showBanner("success", "Cooldown do participante zerado agora.");
    void syncAdmin();
  }

  async function handleUpdateMemberProfile(
    memberId: string,
    name: string,
    clearAvatar: boolean
  ): Promise<boolean> {
    setMemberBusyKey(`profile:${memberId}`);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("adm_update_member_profile", {
      p_member_id: memberId,
      p_name: name,
      p_clear_avatar: clearAvatar,
    });
    setMemberBusyKey(null);

    if (error || !data) {
      triggerHaptic([30, 40, 30]);
      showBanner(
        "error",
        error ? parseRpcError(error).message : "Erro ao editar perfil."
      );
      return false;
    }

    triggerHaptic(20);
    setMembers((prev) => prev.map((m) => (m.id === memberId ? data : m)));
    showBanner("success", `Perfil de ${data.name} atualizado.`);
    void syncAdmin();
    return true;
  }

  async function handleResetMemberPassword(
    memberId: string,
    newPassword: string
  ): Promise<boolean> {
    setMemberBusyKey(`password:${memberId}`);
    const supabase = createClient();
    const { error } = await supabase.rpc("adm_reset_member_password", {
      p_member_id: memberId,
      p_new_password: newPassword,
    });
    setMemberBusyKey(null);

    if (error) {
      triggerHaptic([30, 40, 30]);
      showBanner("error", parseRpcError(error).message);
      return false;
    }

    triggerHaptic(25);
    showBanner("success", "Senha temporária definida com sucesso.");
    void syncAdmin();
    return true;
  }

  async function handleDeleteMember(memberId: string): Promise<boolean> {
    setMemberBusyKey(`delete:${memberId}`);
    const supabase = createClient();
    const { error } = await supabase.rpc("adm_delete_member", {
      p_member_id: memberId,
    });
    setMemberBusyKey(null);

    if (error) {
      triggerHaptic([30, 40, 30]);
      showBanner("error", parseRpcError(error).message);
      return false;
    }

    triggerHaptic(25);
    setMembers((prev) => prev.filter((m) => m.id !== memberId));
    showBanner("success", "Conta e registros do participante removidos.");
    void syncAdmin();
    return true;
  }

  async function handleGrantBadge(
    memberId: string,
    title: string,
    description: string | null,
    color: string,
    icon: BadgeIcon
  ): Promise<boolean> {
    setMemberBusyKey(`badge:${memberId}`);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("adm_grant_badge", {
      p_member_id: memberId,
      p_title: title,
      p_description: description,
      p_color: color,
      p_icon: icon,
    });
    setMemberBusyKey(null);

    if (error || !data) {
      triggerHaptic([30, 40, 30]);
      showBanner(
        "error",
        error ? parseRpcError(error).message : "Erro ao entregar medalha."
      );
      return false;
    }

    triggerHaptic(25);
    setBadges((prev) => [data, ...prev]);
    showBanner("success", `Título "${data.title}" entregue com sucesso!`);
    void syncAdmin();
    return true;
  }

  async function handleRevokeBadge(badgeId: string): Promise<boolean> {
    setMemberBusyKey(`revoke-badge:${badgeId}`);
    const supabase = createClient();
    const { error } = await supabase.rpc("adm_revoke_badge", {
      p_badge_id: badgeId,
    });
    setMemberBusyKey(null);

    if (error) {
      triggerHaptic([30, 40, 30]);
      showBanner("error", parseRpcError(error).message);
      return false;
    }

    triggerHaptic(18);
    setBadges((prev) => prev.filter((b) => b.id !== badgeId));
    showBanner("success", "Título especial removido.");
    void syncAdmin();
    return true;
  }

  // 4. Ações de Temporadas
  async function handleRenameSeason(newName: string): Promise<boolean> {
    setRenamingSeason(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("adm_rename_active_season", {
      p_new_name: newName,
    });
    setRenamingSeason(false);

    if (error || !data) {
      triggerHaptic([30, 40, 30]);
      showBanner(
        "error",
        error ? parseRpcError(error).message : "Erro ao renomear temporada."
      );
      return false;
    }

    triggerHaptic(20);
    setSeason(data);
    showBanner("success", `Temporada renomeada para "${data.name}".`);
    void syncAdmin();
    return true;
  }

  async function handleResetSeasonScore(): Promise<boolean> {
    setResettingSeason(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("adm_reset_active_season", {});
    setResettingSeason(false);

    if (error) {
      triggerHaptic([30, 40, 30]);
      showBanner("error", parseRpcError(error).message);
      return false;
    }

    triggerHaptic(25);
    const count = data?.revoked_count ?? 0;
    showBanner(
      "success",
      `Placar zerado (${count} registro(s) anulado(s)).`
    );
    void syncAdmin();
    return true;
  }

  async function handleCloseSeason(nextName: string): Promise<boolean> {
    setClosingSeason(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("adm_close_season", {
      p_next_season_name: nextName,
    });
    setClosingSeason(false);

    if (error || !data) {
      triggerHaptic([30, 40, 30]);
      showBanner(
        "error",
        error ? parseRpcError(error).message : "Erro ao encerrar temporada."
      );
      return false;
    }

    triggerHaptic([20, 40, 20]);
    setSeason(data.next_season);
    setArchivedSeasons((prev) => [data.closed_season, ...prev]);
    showBanner(
      "success",
      `${data.closed_season.name} arquivada! ${data.next_season.name} começou.`
    );
    void syncAdmin();
    return true;
  }

  async function handleDeleteArchivedSeason(seasonId: number): Promise<boolean> {
    setDeletingSeasonId(seasonId);
    const supabase = createClient();
    const { error } = await supabase.rpc("adm_delete_archived_season", {
      p_season_id: seasonId,
    });
    setDeletingSeasonId(null);

    if (error) {
      triggerHaptic([30, 40, 30]);
      showBanner("error", parseRpcError(error).message);
      return false;
    }

    triggerHaptic(20);
    setArchivedSeasons((prev) => prev.filter((s) => s.id !== seasonId));
    showBanner("success", "Temporada removida do Hall da Fama.");
    void syncAdmin();
    return true;
  }

  async function handleRefreshAudit() {
    setRefreshingAudit(true);
    try {
      await syncAdmin();
    } finally {
      setRefreshingAudit(false);
    }
  }

  const tabs: Array<{ id: AdminTab; label: string; Icon: typeof Settings2 }> = [
    { id: "rules", label: "Regras", Icon: Settings2 },
    { id: "members", label: "Membros", Icon: Users },
    { id: "seasons", label: "Temporadas", Icon: Trophy },
    { id: "audit", label: "Auditoria", Icon: History },
  ];

  return (
    <AppShell
      groupName={publicSettings.group_name}
      seasonName={season.name}
      votingLocked={publicSettings.voting_locked}
      doublePointsActive={publicSettings.double_points_active}
      showAdminShortcut
      realtimeStatus={realtimeStatus}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-zinc-50">
              Painel ADM
            </h2>
            <p className="text-xs text-zinc-400">
              {isFullAdm
                ? "Controle total de regras, membros, temporadas e auditoria"
                : "Modo Co-ADM: moderação no Feed e histórico de auditoria"}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {isFullAdm ? "ADM Total" : "Co-ADM"}
          </span>
        </div>

        <AnimatePresence>
          {banner && (
            <motion.div
              role={banner.type === "error" ? "alert" : "status"}
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="pointer-events-none fixed inset-x-0 top-[calc(4rem+env(safe-area-inset-top))] z-[60] mx-auto max-w-lg px-4"
            >
              <div
                className={`pointer-events-auto flex items-start justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-medium shadow-2xl backdrop-blur-xl ${
                  banner.type === "error"
                    ? "border-red-500/40 bg-zinc-950/95 text-red-200"
                    : "border-emerald-500/40 bg-zinc-950/95 text-emerald-200"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {banner.type === "error" ? (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  )}
                  <span className="leading-snug">{banner.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  aria-label="Fechar aviso"
                  className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!isFullAdm ? (
          <div className="space-y-4">
            <div className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
              <p className="text-sm leading-relaxed text-zinc-200">
                Como <strong>Co-ADM</strong>, você pode anular votos suspeitos diretamente na aba{" "}
                <strong className="text-emerald-300">Feed</strong> e acompanhar o histórico de auditoria abaixo.
              </p>
              <Link
                href="/feed"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
              >
                <span>Ir para o Feed de Moderação</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <AdminAuditTab
              logs={auditLogs}
              nowMs={nowMs}
              refreshing={refreshingAudit}
              onRefresh={handleRefreshAudit}
            />
          </div>
        ) : (
          <>
            {/* Navegação em 4 abas */}
            <div
              role="tablist"
              aria-label="Seções do Painel ADM"
              className="grid grid-cols-4 gap-1.5 rounded-2xl border border-white/10 bg-zinc-900/80 p-1.5"
            >
              {tabs.map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      triggerHaptic(8);
                      setActiveTab(id);
                    }}
                    className={`flex min-h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-semibold transition-colors ${
                      active
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/35"
                        : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === "rules" && settings && (
              <AdminSettingsTab
                settings={settings}
                togglingKey={togglingKey}
                saving={savingRules}
                resettingGlobalCooldown={resettingGlobalCooldown}
                onInstantToggle={handleInstantToggle}
                onSaveRules={handleSaveRules}
                onResetGlobalCooldown={handleResetGlobalCooldown}
                onError={(msg) => showBanner("error", msg)}
              />
            )}

            {activeTab === "members" && (
              <AdminMembersTab
                members={members}
                badges={badges}
                currentUserId={currentUserProfile.id}
                nowMs={nowMs}
                busyKey={memberBusyKey}
                onRoleChange={handleRoleChange}
                onToggleActive={handleToggleActive}
                onAdjustScore={handleAdjustScore}
                onSetMute={handleSetMute}
                onResetCooldown={handleResetMemberCooldown}
                onUpdateProfile={handleUpdateMemberProfile}
                onResetPassword={handleResetMemberPassword}
                onDeleteMember={handleDeleteMember}
                onGrantBadge={handleGrantBadge}
                onRevokeBadge={handleRevokeBadge}
                onError={(msg) => showBanner("error", msg)}
              />
            )}

            {activeTab === "seasons" && (
              <AdminSeasonsTab
                activeSeason={season}
                archivedSeasons={archivedSeasons}
                renaming={renamingSeason}
                resetting={resettingSeason}
                closing={closingSeason}
                deletingSeasonId={deletingSeasonId}
                onRenameSeason={handleRenameSeason}
                onResetSeasonScore={handleResetSeasonScore}
                onCloseSeason={handleCloseSeason}
                onDeleteArchivedSeason={handleDeleteArchivedSeason}
                onError={(msg) => showBanner("error", msg)}
              />
            )}

            {activeTab === "audit" && (
              <AdminAuditTab
                logs={auditLogs}
                nowMs={nowMs}
                refreshing={refreshingAudit}
                onRefresh={handleRefreshAudit}
              />
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

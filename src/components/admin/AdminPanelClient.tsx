"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Flag,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
  Trophy,
  Unlock,
  Users,
  X,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useRealtimeRanking } from "@/hooks/useRealtimeRanking";
import { parseRpcError } from "@/lib/errors";
import { triggerHaptic } from "@/lib/haptic";
import { createClient } from "@/lib/supabase/client";
import type {
  AppSettings,
  CloseSeasonResponse,
  Profile,
  PublicAppSettings,
  Season,
  UserRole,
  VoteWeight,
} from "@/types/database";

interface AdminPanelClientProps {
  currentUserProfile: Profile;
  initialSeason: Season;
  initialSettings: AppSettings | null;
  initialPublicSettings: PublicAppSettings;
  initialMembers: Profile[];
}

interface EditableWeight {
  key: string;
  label: string;
  valueInput: string;
  color: string;
}

function toEditableWeights(weights: VoteWeight[]): EditableWeight[] {
  return weights.map((w) => ({
    key: w.key,
    label: w.label,
    valueInput: String(w.value),
    color: w.color,
  }));
}

export function AdminPanelClient({
  currentUserProfile,
  initialSeason,
  initialSettings,
  initialPublicSettings,
  initialMembers,
}: AdminPanelClientProps) {
  const isFullAdm = currentUserProfile.role === "adm";

  const [season, setSeason] = useState<Season>(initialSeason);
  const [publicSettings, setPublicSettings] = useState<PublicAppSettings>(
    initialPublicSettings
  );
  const [members, setMembers] = useState<Profile[]>(initialMembers);

  const [votingLocked, setVotingLocked] = useState<boolean>(
    initialSettings?.voting_locked ?? initialPublicSettings.voting_locked
  );
  const [groupName, setGroupName] = useState<string>(
    initialSettings?.group_name ?? initialPublicSettings.group_name
  );
  const [inviteCode, setInviteCode] = useState<string>(
    initialSettings?.invite_code ?? ""
  );
  const [showInvite, setShowInvite] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [cooldownInput, setCooldownInput] = useState<string>(
    String(initialSettings?.cooldown_seconds ?? initialPublicSettings.cooldown_seconds)
  );
  const [extremeLimitInput, setExtremeLimitInput] = useState<string>(
    String(
      initialSettings?.daily_extreme_limit ??
        initialPublicSettings.daily_extreme_limit
    )
  );
  const [weights, setWeights] = useState<EditableWeight[]>(() =>
    toEditableWeights(
      initialSettings?.weights_json ?? initialPublicSettings.weights_json
    )
  );

  const [togglingLock, setTogglingLock] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [nextSeasonName, setNextSeasonName] = useState(
    `Temporada ${initialSeason.id + 1}`
  );
  const [closingSeason, setClosingSeason] = useState(false);
  const [lastArchivedSeasonName, setLastArchivedSeasonName] = useState<string | null>(
    null
  );
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showBanner = useCallback((type: "success" | "error", text: string) => {
    setBanner({ type, text });
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => {
      setBanner(null);
    }, 4000);
  }, []);

  const syncAdmin = useCallback(async () => {
    const supabase = createClient();

    const [pubRes, seasonRes, membersRes] = await Promise.all([
      supabase.from("public_app_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("seasons").select("*").eq("is_active", true).maybeSingle(),
      supabase.from("profiles").select("*").order("name", { ascending: true }),
    ]);

    if (pubRes.data) {
      setPublicSettings(pubRes.data);
      setVotingLocked(pubRes.data.voting_locked);
    }
    if (seasonRes.data) setSeason(seasonRes.data);
    if (membersRes.data) setMembers(membersRes.data);
  }, []);

  const { status: realtimeStatus } = useRealtimeRanking({
    onSyncNeeded: syncAdmin,
  });

  async function handleToggleVotingLocked() {
    if (!isFullAdm || togglingLock) return;
    const nextLocked = !votingLocked;
    setTogglingLock(true);
    setVotingLocked(nextLocked);
    triggerHaptic(20);

    const supabase = createClient();
    const { error } = await supabase
      .from("app_settings")
      .update({ voting_locked: nextLocked })
      .eq("id", 1);

    setTogglingLock(false);

    if (error) {
      setVotingLocked(!nextLocked);
      showBanner("error", parseRpcError(error).message);
      return;
    }

    setPublicSettings((prev) => ({ ...prev, voting_locked: nextLocked }));
    showBanner(
      "success",
      nextLocked ? "Votações pausadas para todo o grupo." : "Votações liberadas!"
    );
  }

  async function handleCopyInvite() {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopiedInvite(true);
      triggerHaptic(15);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      showBanner("error", "Não foi possível copiar o código.");
    }
  }

  function updateWeightField(
    index: number,
    field: keyof EditableWeight,
    value: string
  ) {
    setWeights((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  }

  function handleAddWeight() {
    if (weights.length >= 10) return;
    setWeights((prev) => [
      ...prev,
      {
        key: `nivel_${Date.now()}`,
        label: `Nível ${prev.length + 1}`,
        valueInput: "0",
        color: "#38BDF8",
      },
    ]);
  }

  function handleRemoveWeight(index: number) {
    if (weights.length <= 2) return;
    setWeights((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!isFullAdm || savingSettings) return;

    const cleanGroupName = groupName.trim();
    const cleanInvite = inviteCode.trim().toUpperCase();
    const parsedCooldown = Number.parseInt(cooldownInput, 10);
    const parsedLimit = Number.parseInt(extremeLimitInput, 10);

    if (cleanGroupName.length < 2) {
      showBanner("error", "O nome do grupo deve ter pelo menos 2 caracteres.");
      return;
    }
    if (cleanInvite.length < 4) {
      showBanner("error", "O código de convite precisa ter pelo menos 4 caracteres.");
      return;
    }
    if (Number.isNaN(parsedCooldown) || parsedCooldown < 0 || parsedCooldown > 86400) {
      showBanner("error", "Cooldown deve estar entre 0 e 86400 segundos.");
      return;
    }
    if (Number.isNaN(parsedLimit) || parsedLimit < 0 || parsedLimit > 1000) {
      showBanner("error", "Cota diária deve estar entre 0 e 1000.");
      return;
    }

    const normalizedWeights: VoteWeight[] = [];
    for (const item of weights) {
      const label = item.label.trim();
      const val = Number.parseInt(item.valueInput, 10);
      if (!label) {
        showBanner("error", "Todos os níveis precisam de um rótulo.");
        return;
      }
      if (Number.isNaN(val)) {
        showBanner("error", `Valor numérico inválido em "${label}".`);
        return;
      }
      normalizedWeights.push({
        key: item.key,
        label,
        value: val,
        color: item.color,
      });
    }

    setSavingSettings(true);
    triggerHaptic(20);

    const supabase = createClient();
    const { error } = await supabase
      .from("app_settings")
      .update({
        group_name: cleanGroupName,
        invite_code: cleanInvite,
        cooldown_seconds: parsedCooldown,
        daily_extreme_limit: parsedLimit,
        weights_json: normalizedWeights,
      })
      .eq("id", 1);

    setSavingSettings(false);

    if (error) {
      showBanner("error", parseRpcError(error).message);
      return;
    }

    setInviteCode(cleanInvite);
    setGroupName(cleanGroupName);
    setPublicSettings((prev) => ({
      ...prev,
      group_name: cleanGroupName,
      cooldown_seconds: parsedCooldown,
      daily_extreme_limit: parsedLimit,
      weights_json: normalizedWeights,
    }));
    showBanner("success", "Configurações salvas e aplicadas em tempo real!");
  }

  async function handleRoleChange(member: Profile, nextRole: UserRole) {
    if (!isFullAdm || member.role === nextRole) return;
    setUpdatingMemberId(member.id);
    const prevRole = member.role;

    setMembers((prev) =>
      prev.map((m) => (m.id === member.id ? { ...m, role: nextRole } : m))
    );

    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ role: nextRole })
      .eq("id", member.id);

    setUpdatingMemberId(null);

    if (error) {
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, role: prevRole } : m))
      );
      showBanner("error", parseRpcError(error).message);
      return;
    }

    showBanner("success", `Papel de ${member.name} atualizado.`);
  }

  async function handleToggleActive(member: Profile) {
    if (!isFullAdm) return;
    setUpdatingMemberId(member.id);
    const nextActive = !member.is_active;

    setMembers((prev) =>
      prev.map((m) => (m.id === member.id ? { ...m, is_active: nextActive } : m))
    );

    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({ is_active: nextActive })
      .eq("id", member.id);

    setUpdatingMemberId(null);

    if (error) {
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, is_active: !nextActive } : m))
      );
      showBanner("error", parseRpcError(error).message);
      return;
    }

    showBanner(
      "success",
      nextActive ? `${member.name} reativado.` : `${member.name} suspenso.`
    );
  }

  async function handleCloseSeason(e: React.FormEvent) {
    e.preventDefault();
    if (!isFullAdm || closingSeason) return;

    const cleanNextName = nextSeasonName.trim();
    if (!cleanNextName) {
      showBanner("error", "Digite o nome da próxima temporada.");
      return;
    }

    setClosingSeason(true);
    triggerHaptic(30);

    const supabase = createClient();
    const { data, error } = await supabase.rpc("adm_close_season", {
      p_next_season_name: cleanNextName,
    });

    setClosingSeason(false);

    if (error || !data) {
      showBanner("error", parseRpcError(error).message);
      return;
    }

    const res = data as unknown as CloseSeasonResponse;
    setLastArchivedSeasonName(res.closed_season.name);
    setSeason(res.next_season);
    setNextSeasonName(`Temporada ${res.next_season.id + 1}`);
    setCloseModalOpen(false);
    showBanner(
      "success",
      `${res.closed_season.name} arquivada no Hall da Fama! ${res.next_season.name} iniciada.`
    );
  }

  return (
    <AppShell
      groupName={publicSettings.group_name}
      seasonName={season.name}
      votingLocked={votingLocked}
      showAdminShortcut={true}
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
                ? "Controle total de regras, notas e participantes"
                : "Modo Co-ADM · Moderação de votos no Feed"}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {isFullAdm ? "ADM" : "Co-ADM"}
          </span>
        </div>

        <AnimatePresence>
          {banner && (
            <motion.div
              role={banner.type === "error" ? "alert" : "status"}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${
                banner.type === "error"
                  ? "border-red-500/30 bg-red-500/15 text-red-200"
                  : "border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
              }`}
            >
              {banner.type === "error" ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              )}
              <span>{banner.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {!isFullAdm ? (
          <div className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-5">
            <p className="text-sm font-semibold text-zinc-100">
              Permissões de Co-ADM
            </p>
            <p className="text-xs leading-relaxed text-zinc-400">
              Como Co-ADM, você pode anular qualquer voto irregular diretamente no{" "}
              <strong className="text-zinc-200">Feed Público</strong>. Edição de
              pesos, código de convite, trava global e papéis ficam restritos ao ADM
              principal.
            </p>
            <Link
              href="/feed"
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-sm font-bold text-zinc-950"
            >
              <Activity className="h-4 w-4" aria-hidden="true" />
              <span>Ir para o Feed Público</span>
            </Link>
          </div>
        ) : (
          <>
            {/* 1. Chave geral Pausar / Liberar Votações */}
            <div className="flex items-center justify-between gap-4 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${
                    votingLocked
                      ? "border-amber-500/35 bg-amber-500/15 text-amber-300"
                      : "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {votingLocked ? (
                    <Lock className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Unlock className="h-5 w-5" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-50">
                    {votingLocked ? "Votações pausadas" : "Votações liberadas"}
                  </p>
                  <p className="text-xs text-zinc-400">
                    Bloqueia novos votos instantaneamente no servidor
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={votingLocked}
                aria-label="Pausar votações"
                disabled={togglingLock}
                onClick={handleToggleVotingLocked}
                className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border p-1 transition-colors ${
                  votingLocked
                    ? "border-amber-400/50 bg-amber-500"
                    : "border-white/15 bg-zinc-700"
                }`}
              >
                <span
                  className={`h-6 w-6 rounded-full bg-white shadow transition-transform ${
                    votingLocked ? "translate-x-6" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            {/* 2–4. Formulário de Regras, Convite e Pesos */}
            <form onSubmit={handleSaveSettings} className="space-y-4">
              {/* Identidade e Convite */}
              <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <KeyRound className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Grupo e Código de Convite</span>
                </h3>

                <div className="space-y-1.5">
                  <label htmlFor="admin-group-name" className="text-xs text-zinc-400">
                    Nome do grupo
                  </label>
                  <input
                    id="admin-group-name"
                    type="text"
                    maxLength={40}
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="min-h-12 w-full rounded-2xl border border-white/10 bg-zinc-950/80 px-3.5 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-invite-code" className="text-xs text-zinc-400">
                    Código de Convite (visível apenas para ADMs)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="admin-invite-code"
                      type={showInvite ? "text" : "password"}
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      className="min-h-12 min-w-0 flex-1 rounded-2xl border border-white/10 bg-zinc-950/80 px-3.5 text-base font-semibold tracking-wider text-zinc-100 uppercase focus:border-emerald-400/60 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowInvite((v) => !v)}
                      aria-label={showInvite ? "Ocultar código" : "Mostrar código"}
                      className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                    >
                      {showInvite ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyInvite}
                      aria-label="Copiar código de convite"
                      className="flex h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-emerald-400/30 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      {copiedInvite ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>{copiedInvite ? "Copiado" : "Copiar"}</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Cooldown e Cota Diária */}
              <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Clock className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Travas Anti-Manipulação</span>
                </h3>

                <div className="space-y-1.5">
                  <label htmlFor="admin-cooldown" className="text-xs text-zinc-400">
                    Cooldown por amigo (segundos)
                  </label>
                  <input
                    id="admin-cooldown"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={86400}
                    value={cooldownInput}
                    onChange={(e) => setCooldownInput(e.target.value)}
                    className="tabular-nums min-h-12 w-full rounded-2xl border border-white/10 bg-zinc-950/80 px-3.5 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                  />
                  <div className="flex gap-2 pt-1">
                    {[60, 180, 300].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCooldownInput(String(preset))}
                        className="min-h-9 cursor-pointer rounded-xl border border-white/10 bg-white/5 px-3 tabular-nums text-xs font-medium text-zinc-300 hover:bg-white/10"
                      >
                        {preset}s
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-extreme-limit" className="text-xs text-zinc-400">
                    Cota diária de notas extremas (0 = ilimitado · fuso de Brasília)
                  </label>
                  <input
                    id="admin-extreme-limit"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1000}
                    value={extremeLimitInput}
                    onChange={(e) => setExtremeLimitInput(e.target.value)}
                    className="tabular-nums min-h-12 w-full rounded-2xl border border-white/10 bg-zinc-950/80 px-3.5 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                  />
                </div>
              </section>

              {/* Editor dos Níveis de Pontuação (2 a 10) */}
              <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                    <Sliders className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span>Níveis de Pontuação ({weights.length})</span>
                  </h3>
                  <span className="text-[11px] text-zinc-400">
                    Vale p/ votos futuros
                  </span>
                </div>

                <div className="space-y-2.5">
                  {weights.map((w, idx) => (
                    <div
                      key={w.key}
                      className="flex items-center gap-2 rounded-2xl border border-white/8 bg-zinc-950/75 p-2.5"
                    >
                      <input
                        type="color"
                        aria-label={`Cor de ${w.label}`}
                        value={w.color}
                        onChange={(e) => updateWeightField(idx, "color", e.target.value)}
                        className="h-11 w-11 shrink-0 cursor-pointer rounded-xl border border-white/10 bg-transparent p-1"
                      />
                      <input
                        type="text"
                        aria-label={`Rótulo nível ${idx + 1}`}
                        maxLength={24}
                        value={w.label}
                        onChange={(e) => updateWeightField(idx, "label", e.target.value)}
                        className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                      />
                      <input
                        type="text"
                        inputMode="text"
                        aria-label={`Pontos de ${w.label}`}
                        value={w.valueInput}
                        onChange={(e) =>
                          updateWeightField(idx, "valueInput", e.target.value)
                        }
                        className="tabular-nums min-h-11 w-14 shrink-0 rounded-xl border border-white/10 bg-zinc-900 px-2 text-center text-base font-bold text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={weights.length <= 2}
                        onClick={() => handleRemoveWeight(idx)}
                        aria-label={`Remover ${w.label}`}
                        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-400 hover:bg-red-500/15 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>

                {weights.length < 10 && (
                  <button
                    type="button"
                    onClick={handleAddWeight}
                    className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                  >
                    <Plus className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span>Adicionar classe de avaliação</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition-transform active:scale-[0.98] disabled:opacity-60"
                >
                  {savingSettings ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-5 w-5" aria-hidden="true" />
                  )}
                  <span>Salvar configurações</span>
                </button>
              </section>
            </form>

            {/* 5. Gestão de Membros */}
            <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Users className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Membros do Grupo</span>
                </h3>
                <span className="tabular-nums text-xs text-zinc-400">
                  {members.length} total
                </span>
              </div>

              <ul className="space-y-2.5">
                {members.map((member) => {
                  const busy = updatingMemberId === member.id;
                  return (
                    <li
                      key={member.id}
                      className={`flex flex-col gap-2.5 rounded-2xl border p-3 ${
                        member.is_active
                          ? "border-white/10 bg-zinc-950/75"
                          : "border-red-500/20 bg-red-950/15 opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            src={member.avatar_url}
                            name={member.name}
                            sizeClassName="h-10 w-10"
                            textClassName="text-[11px] font-bold text-zinc-200"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-zinc-100">
                              {member.name}
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              {member.is_active ? "Ativo no ranking" : "Acesso suspenso"}
                            </p>
                          </div>
                        </div>

                        {busy && (
                          <Loader2
                            className="h-4 w-4 shrink-0 animate-spin text-emerald-400"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <select
                          aria-label={`Papel de ${member.name}`}
                          value={member.role}
                          disabled={busy}
                          onChange={(e) =>
                            handleRoleChange(member, e.target.value as UserRole)
                          }
                          className="min-h-11 rounded-xl border border-white/10 bg-zinc-900 px-3 text-base font-medium text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                        >
                          <option value="adm">ADM</option>
                          <option value="co_adm">Co-ADM</option>
                          <option value="member">Membro</option>
                        </select>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleActive(member)}
                          className={`min-h-11 cursor-pointer rounded-xl border px-3 text-xs font-semibold transition-colors ${
                            member.is_active
                              ? "border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/20"
                              : "border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                          }`}
                        >
                          {member.is_active ? "Suspender" : "Reativar"}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* 6. Encerramento de Temporada */}
            <section className="space-y-3 rounded-3xl border border-amber-500/25 bg-zinc-900/75 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span>{season.name}</span>
                </h3>
                <span className="tabular-nums text-[11px] text-zinc-400">
                  Desde{" "}
                  {new Date(season.started_at).toLocaleDateString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-zinc-400">
                Ao encerrar, o pódio (<strong className="text-zinc-200">#1, #2, #3</strong>)
                e o <strong className="text-zinc-200">Lanterna</strong> são salvos no{" "}
                <strong className="text-zinc-200">Hall da Fama</strong> e o placar zera
                para a próxima temporada.
              </p>

              {lastArchivedSeasonName && (
                <Link
                  href="/hall"
                  className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300"
                >
                  <Award className="h-4 w-4" aria-hidden="true" />
                  <span>Ver {lastArchivedSeasonName} no Hall da Fama</span>
                </Link>
              )}

              <button
                type="button"
                onClick={() => {
                  setNextSeasonName(`Temporada ${season.id + 1}`);
                  setCloseModalOpen(true);
                }}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/15 px-4 text-sm font-bold text-amber-200 transition-colors hover:bg-amber-500/25 active:scale-[0.98]"
              >
                <Flag className="h-4 w-4" aria-hidden="true" />
                <span>Encerrar temporada atual</span>
              </button>
            </section>
          </>
        )}
      </div>

      {/* Bottom Sheet de confirmação para encerrar temporada */}
      <AnimatePresence>
        {closeModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="close-season-title"
          >
            <motion.button
              type="button"
              aria-label="Cancelar encerramento de temporada"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCloseModalOpen(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            />

            <motion.form
              onSubmit={handleCloseSeason}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
              className="relative z-10 w-full max-w-lg space-y-4 rounded-t-3xl border-t border-x border-white/12 bg-zinc-900/95 px-5 pt-3 pb-6 pb-safe backdrop-blur-2xl"
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-white/20" />

              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3
                    id="close-season-title"
                    className="text-base font-bold text-zinc-50"
                  >
                    Encerrar {season.name}?
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    Essa ação salva o ranking final de forma imutável no Hall da Fama e
                    inicia uma nova temporada zerada.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCloseModalOpen(false)}
                  aria-label="Fechar"
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="next-season-name" className="text-xs text-zinc-300">
                  Nome da próxima temporada
                </label>
                <input
                  id="next-season-name"
                  type="text"
                  maxLength={60}
                  required
                  value={nextSeasonName}
                  onChange={(e) => setNextSeasonName(e.target.value)}
                  className="min-h-12 w-full rounded-2xl border border-white/10 bg-zinc-950/80 px-3.5 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={closingSeason}
                  onClick={() => setCloseModalOpen(false)}
                  className="min-h-12 cursor-pointer rounded-2xl border border-white/10 bg-white/5 text-sm font-semibold text-zinc-200 hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={closingSeason}
                  className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-amber-400 px-3 text-sm font-bold text-zinc-950 transition-transform active:scale-[0.98] disabled:opacity-60"
                >
                  {closingSeason ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Flag className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Confirmar</span>
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}

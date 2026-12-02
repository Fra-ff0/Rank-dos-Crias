"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Award,
  Check,
  Copy,
  Dices,
  KeyRound,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  TimerReset,
  Trash2,
  UserCheck,
  UserCog,
  UserX,
  VolumeX,
  X,
} from "lucide-react";
import { BadgeGlyph } from "@/components/ranking/BadgesGrid";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { formatRemainingSeconds } from "@/lib/errors";
import type { BadgeIcon, MemberBadge, Profile, UserRole } from "@/types/database";

interface AdminMembersTabProps {
  members: Profile[];
  badges: MemberBadge[];
  currentUserId: string;
  nowMs: number;
  busyKey: string | null;
  onRoleChange: (memberId: string, role: UserRole) => Promise<void>;
  onToggleActive: (member: Profile) => Promise<void>;
  onAdjustScore: (
    memberId: string,
    points: number,
    reason: string
  ) => Promise<boolean>;
  onSetMute: (memberId: string, minutes: number) => Promise<boolean>;
  onResetCooldown: (memberId: string) => Promise<void>;
  onUpdateProfile: (
    memberId: string,
    name: string,
    clearAvatar: boolean
  ) => Promise<boolean>;
  onResetPassword: (
    memberId: string,
    newPassword: string
  ) => Promise<boolean>;
  onDeleteMember: (memberId: string) => Promise<boolean>;
  onGrantBadge: (
    memberId: string,
    title: string,
    description: string | null,
    color: string,
    icon: BadgeIcon
  ) => Promise<boolean>;
  onRevokeBadge: (badgeId: string) => Promise<boolean>;
  onError: (msg: string) => void;
}

const BADGE_PRESETS: Array<{ title: string; icon: BadgeIcon; color: string }> = [
  { title: "Pior Piada do Ano", icon: "skull", color: "#EF4444" },
  { title: "Lenda da Resenha", icon: "crown", color: "#F59E0B" },
  { title: "Rei do Churrasco", icon: "flame", color: "#10B981" },
  { title: "Zicado Oficial", icon: "zap", color: "#A855F7" },
];

const BADGE_ICONS: BadgeIcon[] = [
  "award",
  "crown",
  "flame",
  "sparkles",
  "trophy",
  "skull",
  "zap",
];

const BADGE_COLORS = [
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#A855F7",
  "#38BDF8",
  "#EC4899",
];

const ADJUST_PRESETS = [-5, -3, -1, 1, 3, 5];
const MUTE_PRESETS = [
  { label: "15m", minutes: 15 },
  { label: "30m", minutes: 30 },
  { label: "1h", minutes: 60 },
  { label: "24h", minutes: 1440 },
];

function generateTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function AdminMembersTab({
  members,
  badges,
  currentUserId,
  nowMs,
  busyKey,
  onRoleChange,
  onToggleActive,
  onAdjustScore,
  onSetMute,
  onResetCooldown,
  onUpdateProfile,
  onResetPassword,
  onDeleteMember,
  onGrantBadge,
  onRevokeBadge,
  onError,
}: AdminMembersTabProps) {
  const [search, setSearch] = useState("");

  // Modais por participante
  const [adjustTarget, setAdjustTarget] = useState<Profile | null>(null);
  const [adjustPoints, setAdjustPoints] = useState("1");
  const [adjustReason, setAdjustReason] = useState("");

  const [muteTarget, setMuteTarget] = useState<Profile | null>(null);
  const [muteMinutes, setMuteMinutes] = useState("30");

  const [editTarget, setEditTarget] = useState<Profile | null>(null);
  const [editName, setEditName] = useState("");
  const [clearAvatar, setClearAvatar] = useState(false);

  const [passwordTarget, setPasswordTarget] = useState<Profile | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [copiedPwd, setCopiedPwd] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Profile | null>(null);

  const [badgeTarget, setBadgeTarget] = useState<Profile | null>(null);
  const [badgeTitle, setBadgeTitle] = useState("");
  const [badgeDesc, setBadgeDesc] = useState("");
  const [badgeIcon, setBadgeIcon] = useState<BadgeIcon>("award");
  const [badgeColor, setBadgeColor] = useState("#10B981");

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => m.name.toLowerCase().includes(q));
  }, [members, search]);

  const badgesByProfile = useMemo(() => {
    const map = new Map<string, MemberBadge[]>();
    for (const b of badges) {
      const list = map.get(b.profile_id) ?? [];
      list.push(b);
      map.set(b.profile_id, list);
    }
    return map;
  }, [badges]);

  function openBadgeModal(member: Profile) {
    setBadgeTarget(member);
    setBadgeTitle("");
    setBadgeDesc("");
    setBadgeIcon("award");
    setBadgeColor("#10B981");
  }

  async function submitGrantBadge(e: React.FormEvent) {
    e.preventDefault();
    if (!badgeTarget) return;
    const clean = badgeTitle.trim();
    if (clean.length < 2 || clean.length > 32) {
      onError("O título da medalha deve ter entre 2 e 32 caracteres.");
      return;
    }
    const ok = await onGrantBadge(
      badgeTarget.id,
      clean,
      badgeDesc.trim() || null,
      badgeColor,
      badgeIcon
    );
    if (ok) {
      setBadgeTitle("");
      setBadgeDesc("");
    }
  }

  function openAdjustModal(member: Profile) {
    setAdjustTarget(member);
    setAdjustPoints("1");
    setAdjustReason("");
  }

  function openMuteModal(member: Profile) {
    setMuteTarget(member);
    setMuteMinutes("30");
  }

  function openEditModal(member: Profile) {
    setEditTarget(member);
    setEditName(member.name);
    setClearAvatar(false);
  }

  function openPasswordModal(member: Profile) {
    setPasswordTarget(member);
    setNewPassword("");
    setCopiedPwd(false);
  }

  async function submitAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    const pts = Number.parseInt(adjustPoints, 10);
    const reason = adjustReason.trim();
    if (Number.isNaN(pts) || pts === 0 || pts < -100 || pts > 100) {
      onError("O ajuste deve ser entre -100 e +100 (diferente de 0).");
      return;
    }
    if (reason.length < 2) {
      onError("Informe um motivo com pelo menos 2 caracteres.");
      return;
    }
    const ok = await onAdjustScore(adjustTarget.id, pts, reason);
    if (ok) setAdjustTarget(null);
  }

  async function submitMute(minutes: number) {
    if (!muteTarget) return;
    if (Number.isNaN(minutes) || minutes < 0 || minutes > 10080) {
      onError("O castigo deve ser entre 0 e 10080 minutos.");
      return;
    }
    const ok = await onSetMute(muteTarget.id, minutes);
    if (ok) setMuteTarget(null);
  }

  async function submitEditProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    const clean = editName.trim();
    if (clean.length < 2 || clean.length > 40) {
      onError("O nome precisa ter entre 2 e 40 caracteres.");
      return;
    }
    const ok = await onUpdateProfile(editTarget.id, clean, clearAvatar);
    if (ok) setEditTarget(null);
  }

  async function submitResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!passwordTarget) return;
    if (newPassword.length < 6) {
      onError("A nova senha temporária precisa ter pelo menos 6 caracteres.");
      return;
    }
    const ok = await onResetPassword(passwordTarget.id, newPassword);
    if (ok) setPasswordTarget(null);
  }

  async function handleCopyPassword() {
    if (!newPassword) return;
    try {
      await navigator.clipboard.writeText(newPassword);
      setCopiedPwd(true);
      setTimeout(() => setCopiedPwd(false), 1800);
    } catch {
      onError("Não foi possível copiar a senha.");
    }
  }

  async function confirmDeleteMember() {
    if (!deleteTarget) return;
    const ok = await onDeleteMember(deleteTarget.id);
    if (ok) setDeleteTarget(null);
  }

  return (
    <>
      <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
        <div>
          <h3 className="text-sm font-bold text-zinc-100">
            Membros ({members.length})
          </h3>
          <p className="text-xs text-zinc-400">
            Cargos, ajustes manuais de pontos, castigo, cooldown e contas
          </p>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar participante..."
            aria-label="Buscar participante"
            className="min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950/75 pr-4 pl-10 text-base text-zinc-100 placeholder:text-sm placeholder:text-zinc-500 focus:border-emerald-400/60 focus:outline-none"
          />
        </div>

        <ul className="space-y-2.5">
          {filteredMembers.map((member) => {
            const isSelf = member.id === currentUserId;
            const mutedUntilMs = member.voting_muted_until
              ? Date.parse(member.voting_muted_until)
              : 0;
            const muteLeftSec =
              mutedUntilMs > nowMs ? Math.ceil((mutedUntilMs - nowMs) / 1000) : 0;
            const isMuted = muteLeftSec > 0;
            const isBusy = busyKey?.includes(member.id) ?? false;

            return (
              <li
                key={member.id}
                className={`space-y-2.5 rounded-2xl border p-3 ${
                  member.is_active
                    ? "border-white/8 bg-zinc-950/70"
                    : "border-red-500/20 bg-zinc-950/40 opacity-65"
                }`}
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar
                      src={member.avatar_url}
                      name={member.name}
                      sizeClassName="h-10 w-10"
                      textClassName="text-xs font-bold text-zinc-200"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-zinc-100">
                          {member.name}
                        </p>
                        {isSelf && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            Você
                          </span>
                        )}
                        {!member.is_active && (
                          <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-medium text-red-300">
                            Suspenso
                          </span>
                        )}
                        {isMuted && (
                          <span className="tabular-nums rounded-full border border-red-500/25 bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-200">
                            Castigo {formatRemainingSeconds(muteLeftSec)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        {member.role === "adm"
                          ? "ADM Total"
                          : member.role === "co_adm"
                            ? "Co-ADM"
                            : "Membro"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Cargo + Suspender */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Cargo de ${member.name}`}
                    value={member.role}
                    disabled={isBusy}
                    onChange={(e) =>
                      onRoleChange(member.id, e.target.value as UserRole)
                    }
                    className="min-h-11 flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 text-base font-medium text-zinc-100 focus:border-emerald-400/60 focus:outline-none disabled:opacity-50"
                  >
                    <option value="member">Membro</option>
                    <option value="co_adm">Co-ADM</option>
                    <option value="adm">ADM</option>
                  </select>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onToggleActive(member)}
                    className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors active:scale-95 disabled:opacity-50 ${
                      member.is_active
                        ? "border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/20"
                        : "border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                    }`}
                  >
                    {member.is_active ? (
                      <>
                        <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                        Suspender
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Reativar
                      </>
                    )}
                  </button>
                </div>

                {/* Ações Super-ADM do participante */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={isBusy || !member.is_active}
                    onClick={() => openAdjustModal(member)}
                    className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 active:scale-95 disabled:opacity-40"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Ajustar pts</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openMuteModal(member)}
                    className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/15 active:scale-95 disabled:opacity-40"
                  >
                    <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{isMuted ? "Castigo" : "Silenciar"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onResetCooldown(member.id)}
                    className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-sky-400/25 bg-sky-500/10 px-2.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/15 active:scale-95 disabled:opacity-40"
                  >
                    <TimerReset className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Cooldown</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openEditModal(member)}
                    className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 active:scale-95 disabled:opacity-40"
                  >
                    <UserCog className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Editar perfil</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openPasswordModal(member)}
                    className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-violet-400/25 bg-violet-500/10 px-2.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/15 active:scale-95 disabled:opacity-40"
                  >
                    <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Senha</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openBadgeModal(member)}
                    className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/15 active:scale-95 disabled:opacity-40"
                  >
                    <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Medalha
                      {(badgesByProfile.get(member.id)?.length ?? 0) > 0
                        ? ` (${badgesByProfile.get(member.id)?.length})`
                        : ""}
                    </span>
                  </button>

                  {!isSelf && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(member)}
                      className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-500/25 bg-red-500/10 px-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/20 active:scale-95 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Excluir</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Modal: Ajustar pontos */}
      <AnimatePresence>
        {adjustTarget && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setAdjustTarget(null)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.form
              onSubmit={submitAdjust}
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              className="relative z-10 w-full max-w-sm space-y-3 rounded-3xl border border-white/15 bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-base font-bold text-zinc-50">
                  Ajustar pontos de {adjustTarget.name}
                </h4>
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-zinc-400 hover:bg-white/5"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-6 gap-1.5">
                {ADJUST_PRESETS.map((val) => {
                  const active = Number.parseInt(adjustPoints, 10) === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAdjustPoints(String(val))}
                      className={`tabular-nums min-h-11 cursor-pointer rounded-xl border text-xs font-bold ${
                        active
                          ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                          : "border-white/10 bg-zinc-950/70 text-zinc-300"
                      }`}
                    >
                      {val > 0 ? `+${val}` : val}
                    </button>
                  );
                })}
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-400">
                  Pontos (-100 a +100)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={-100}
                  max={100}
                  value={adjustPoints}
                  onChange={(e) => setAdjustPoints(e.target.value)}
                  className="tabular-nums min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950 px-3.5 text-base font-bold text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-400">
                  Motivo obrigatório (aparece no Feed)
                </span>
                <input
                  type="text"
                  maxLength={80}
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Ex: Pagou o churrasco / Piada proibida"
                  className="min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950 px-3.5 text-base text-zinc-100 placeholder:text-sm placeholder:text-zinc-500 focus:border-emerald-400/60 focus:outline-none"
                />
              </label>

              <button
                type="submit"
                disabled={busyKey === `adjust:${adjustTarget.id}`}
                className="min-h-11 w-full cursor-pointer rounded-2xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busyKey === `adjust:${adjustTarget.id}`
                  ? "Aplicando ajuste..."
                  : "Aplicar ajuste no placar"}
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Castigo (Mute temporário) */}
      <AnimatePresence>
        {muteTarget && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setMuteTarget(null)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              className="relative z-10 w-full max-w-sm space-y-3 rounded-3xl border border-white/15 bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-base font-bold text-zinc-50">
                  Castigo para {muteTarget.name}
                </h4>
                <button
                  type="button"
                  onClick={() => setMuteTarget(null)}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-zinc-400 hover:bg-white/5"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="text-xs text-zinc-400">
                Impede o participante de votar temporariamente (ele continua vendo o ranking).
              </p>

              <div className="grid grid-cols-4 gap-2">
                {MUTE_PRESETS.map((p) => (
                  <button
                    key={p.minutes}
                    type="button"
                    onClick={() => setMuteMinutes(String(p.minutes))}
                    className={`tabular-nums min-h-11 cursor-pointer rounded-xl border text-xs font-bold ${
                      Number.parseInt(muteMinutes, 10) === p.minutes
                        ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                        : "border-white/10 bg-zinc-950/70 text-zinc-300"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-400">
                  Duração em minutos
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={10080}
                  value={muteMinutes}
                  onChange={(e) => setMuteMinutes(e.target.value)}
                  className="tabular-nums min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950 px-3.5 text-base font-bold text-zinc-100 focus:border-amber-400/60 focus:outline-none"
                />
              </label>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={busyKey === `mute:${muteTarget.id}`}
                  onClick={() => submitMute(Number.parseInt(muteMinutes, 10))}
                  className="min-h-11 w-full cursor-pointer rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {busyKey === `mute:${muteTarget.id}`
                    ? "Aplicando..."
                    : "Aplicar castigo"}
                </button>

                {muteTarget.voting_muted_until &&
                  Date.parse(muteTarget.voting_muted_until) > nowMs && (
                    <button
                      type="button"
                      disabled={busyKey === `mute:${muteTarget.id}`}
                      onClick={() => submitMute(0)}
                      className="min-h-11 w-full cursor-pointer rounded-2xl border border-emerald-400/30 bg-emerald-500/15 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                    >
                      Remover castigo agora
                    </button>
                  )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Editar Perfil */}
      <AnimatePresence>
        {editTarget && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setEditTarget(null)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.form
              onSubmit={submitEditProfile}
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              className="relative z-10 w-full max-w-sm space-y-3 rounded-3xl border border-white/15 bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-base font-bold text-zinc-50">
                  Editar perfil de {editTarget.name}
                </h4>
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-zinc-400 hover:bg-white/5"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-400">
                  Nome exibido (2 a 40 caracteres)
                </span>
                <input
                  type="text"
                  minLength={2}
                  maxLength={40}
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950 px-3.5 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                />
              </label>

              {editTarget.avatar_url && (
                <button
                  type="button"
                  onClick={() => setClearAvatar((v) => !v)}
                  className={`flex min-h-11 w-full cursor-pointer items-center justify-between rounded-2xl border px-3.5 text-xs font-semibold ${
                    clearAvatar
                      ? "border-red-400/40 bg-red-500/15 text-red-200"
                      : "border-white/10 bg-zinc-950/70 text-zinc-300"
                  }`}
                >
                  <span>Remover foto de perfil atual</span>
                  <span>{clearAvatar ? "Sim" : "Manter"}</span>
                </button>
              )}

              <button
                type="submit"
                disabled={busyKey === `profile:${editTarget.id}`}
                className="min-h-11 w-full cursor-pointer rounded-2xl bg-emerald-500 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busyKey === `profile:${editTarget.id}`
                  ? "Salvando perfil..."
                  : "Salvar alterações"}
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Resetar Senha */}
      <AnimatePresence>
        {passwordTarget && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setPasswordTarget(null)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.form
              onSubmit={submitResetPassword}
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              className="relative z-10 w-full max-w-sm space-y-3 rounded-3xl border border-white/15 bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-base font-bold text-zinc-50">
                  Resetar senha de {passwordTarget.name}
                </h4>
                <button
                  type="button"
                  onClick={() => setPasswordTarget(null)}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-zinc-400 hover:bg-white/5"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="text-xs text-zinc-400">
                Defina uma senha temporária (mín. 6 caracteres) e envie para o amigo no WhatsApp.
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  minLength={6}
                  maxLength={64}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nova senha temporária"
                  className="min-h-11 min-w-0 flex-1 rounded-2xl border border-white/10 bg-zinc-950 px-3.5 font-mono text-base text-zinc-100 focus:border-violet-400/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setNewPassword(generateTempPassword());
                    setCopiedPwd(false);
                  }}
                  aria-label="Gerar senha aleatória"
                  className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-2xl border border-violet-400/30 bg-violet-500/15 px-3 text-xs font-semibold text-violet-200 hover:bg-violet-500/20"
                >
                  <Dices className="h-4 w-4" aria-hidden="true" />
                  Gerar
                </button>
              </div>

              {newPassword.length >= 6 && (
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                >
                  {copiedPwd ? (
                    <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copiedPwd ? "Senha copiada!" : "Copiar senha antes de salvar"}
                </button>
              )}

              <button
                type="submit"
                disabled={busyKey === `password:${passwordTarget.id}`}
                className="min-h-11 w-full cursor-pointer rounded-2xl bg-violet-500 text-sm font-bold text-white hover:bg-violet-400 disabled:opacity-50"
              >
                {busyKey === `password:${passwordTarget.id}`
                  ? "Salvando senha..."
                  : "Definir nova senha"}
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Excluir Participante */}
      <AnimatePresence>
        {deleteTarget && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setDeleteTarget(null)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              className="relative z-10 w-full max-w-sm space-y-3 rounded-3xl border border-red-500/30 bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-center gap-2.5 text-red-300">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h4 className="text-base font-bold text-zinc-50">
                  Excluir {deleteTarget.name}?
                </h4>
              </div>

              <div className="flex items-start gap-2 rounded-2xl border border-red-500/20 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  A conta, o perfil e todos os votos enviados ou recebidos por{" "}
                  <strong>{deleteTarget.name}</strong> serão removidos permanentemente.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-11 cursor-pointer rounded-2xl border border-white/10 bg-white/5 text-sm font-semibold text-zinc-200"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busyKey === `delete:${deleteTarget.id}`}
                  onClick={confirmDeleteMember}
                  className="min-h-11 cursor-pointer rounded-2xl bg-red-500 text-sm font-bold text-white hover:bg-red-400 disabled:opacity-50"
                >
                  {busyKey === `delete:${deleteTarget.id}`
                    ? "Excluindo..."
                    : "Excluir conta"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Medalhas & Títulos Especiais */}
      <AnimatePresence>
        {badgeTarget && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setBadgeTarget(null)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.form
              onSubmit={submitGrantBadge}
              initial={{ opacity: 0, y: 20, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              className="relative z-10 max-h-[88dvh] w-full max-w-sm space-y-3 overflow-y-auto rounded-3xl border border-amber-400/25 bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-base font-bold text-zinc-50">
                  Medalhas de {badgeTarget.name}
                </h4>
                <button
                  type="button"
                  onClick={() => setBadgeTarget(null)}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-zinc-400 hover:bg-white/5"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {(badgesByProfile.get(badgeTarget.id)?.length ?? 0) > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Títulos atuais
                  </p>
                  <ul className="space-y-1.5">
                    {(badgesByProfile.get(badgeTarget.id) ?? []).map((b) => (
                      <li
                        key={b.id}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-zinc-950/75 px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                            style={{ color: b.color, backgroundColor: `${b.color}22` }}
                          >
                            <BadgeGlyph icon={b.icon} className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-zinc-100">
                              {b.title}
                            </p>
                            {b.description && (
                              <p className="truncate text-[10px] text-zinc-400">
                                {b.description}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyKey === `revoke-badge:${b.id}`}
                          onClick={() => void onRevokeBadge(b.id)}
                          aria-label={`Remover título ${b.title}`}
                          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10 text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <p className="text-xs font-semibold text-zinc-200">
                  Entregar novo título
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {BADGE_PRESETS.map((preset) => (
                    <button
                      key={preset.title}
                      type="button"
                      onClick={() => {
                        setBadgeTitle(preset.title);
                        setBadgeIcon(preset.icon);
                        setBadgeColor(preset.color);
                      }}
                      className="min-h-9 cursor-pointer rounded-xl border border-white/10 bg-zinc-950/70 px-2.5 text-[11px] font-medium text-zinc-200 hover:bg-white/10"
                    >
                      {preset.title}
                    </button>
                  ))}
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-400">
                    Título (2 a 32 caracteres)
                  </span>
                  <input
                    type="text"
                    minLength={2}
                    maxLength={32}
                    required
                    value={badgeTitle}
                    onChange={(e) => setBadgeTitle(e.target.value)}
                    placeholder="Ex: Pior Piada do Ano"
                    className="min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950 px-3.5 text-base text-zinc-100 placeholder:text-sm placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-zinc-400">
                    Motivo curto (opcional)
                  </span>
                  <input
                    type="text"
                    maxLength={80}
                    value={badgeDesc}
                    onChange={(e) => setBadgeDesc(e.target.value)}
                    placeholder="Ex: Contou a do pavê no churrasco"
                    className="min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950 px-3.5 text-base text-zinc-100 placeholder:text-sm placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  {BADGE_ICONS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setBadgeIcon(ic)}
                      aria-label={`Ícone ${ic}`}
                      className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border ${
                        badgeIcon === ic
                          ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                          : "border-white/10 bg-zinc-950/70 text-zinc-400"
                      }`}
                    >
                      <BadgeGlyph icon={ic} className="h-4 w-4" />
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {BADGE_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBadgeColor(hex)}
                      aria-label={`Cor ${hex}`}
                      className={`h-7 w-7 cursor-pointer rounded-full border-2 transition-transform ${
                        badgeColor.toLowerCase() === hex.toLowerCase()
                          ? "scale-110 border-white"
                          : "border-transparent opacity-70"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={busyKey === `badge:${badgeTarget.id}`}
                  className="min-h-11 w-full cursor-pointer rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {busyKey === `badge:${badgeTarget.id}`
                    ? "Entregando..."
                    : "Entregar medalha"}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

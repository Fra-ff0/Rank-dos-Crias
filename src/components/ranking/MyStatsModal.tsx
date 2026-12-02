"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Award,
  Camera,
  Check,
  CheckCircle2,
  Flame,
  Loader2,
  LogOut,
  Pencil,
  Shield,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  User,
  X,
} from "lucide-react";
import { BadgesGrid } from "@/components/ranking/BadgesGrid";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { compressAvatarToBlob } from "@/lib/avatar";
import { triggerHaptic } from "@/lib/haptic";
import { createClient } from "@/lib/supabase/client";
import type {
  AutoBadge,
  LeaderboardEntry,
  MemberBadge,
  MySeasonStats,
  Profile,
  VoteWeight,
} from "@/types/database";

interface MyStatsModalProps {
  open: boolean;
  profile: Profile;
  entry: LeaderboardEntry | null;
  votesCastCount: number;
  weights: VoteWeight[];
  stats: MySeasonStats | null;
  autoBadges?: AutoBadge[];
  customBadges?: MemberBadge[];
  onClose: () => void;
  onProfileUpdated?: (updated: Profile) => void;
}

const ROLE_LABELS: Record<Profile["role"], string> = {
  adm: "ADM",
  co_adm: "Co-ADM",
  member: "Membro",
};

export function MyStatsModal({
  open,
  profile,
  entry,
  votesCastCount,
  weights,
  stats,
  autoBadges = [],
  customBadges = [],
  onClose,
  onProfileUpdated,
}: MyStatsModalProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [signingOut, setSigningOut] = useState(false);
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(profile.name);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(
    profile.avatar_url
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const weightColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of weights) {
      map.set(w.key, w.color);
    }
    return map;
  }, [weights]);

  const distributionRows = useMemo(() => {
    const items = stats?.distribution ?? [];
    const maxCount = items.reduce((acc, item) => Math.max(acc, item.count), 0);
    return items.map((item) => ({
      ...item,
      color: weightColorMap.get(item.weight_key) ?? "#94A3B8",
      pct: maxCount > 0 ? Math.max(10, Math.round((item.count / maxCount) * 100)) : 0,
    }));
  }, [stats?.distribution, weightColorMap]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  function handleStartEdit() {
    setNameInput(profile.name);
    setAvatarPreview(profile.avatar_url);
    setAvatarFile(null);
    setFeedback(null);
    setEditing((prev) => !prev);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFeedback({
        type: "error",
        text: "Escolha um arquivo de imagem (PNG, JPG ou WebP).",
      });
      return;
    }
    setFeedback(null);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = nameInput.trim();
    if (cleanName.length < 2 || cleanName.length > 40) {
      setFeedback({
        type: "error",
        text: "Seu nome deve ter entre 2 e 40 caracteres.",
      });
      return;
    }

    setSavingProfile(true);
    setFeedback(null);

    try {
      const supabase = createClient();
      let nextAvatarUrl = profile.avatar_url;

      if (avatarFile) {
        const { blob, ext, contentType } = await compressAvatarToBlob(
          avatarFile,
          256
        );
        const path = `${profile.id}/avatar.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("avatars")
          .upload(path, blob, { upsert: true, contentType });

        if (uploadErr) {
          throw new Error("Não foi possível enviar a foto.");
        }

        const { data: publicUrlData } = supabase.storage
          .from("avatars")
          .getPublicUrl(path);
        nextAvatarUrl = `${publicUrlData.publicUrl}?t=${Date.now()}`;
      }

      const { data: updated, error: updateErr } = await supabase
        .from("profiles")
        .update({ name: cleanName, avatar_url: nextAvatarUrl })
        .eq("id", profile.id)
        .select("*")
        .single();

      if (updateErr || !updated) {
        throw new Error("Não foi possível salvar seu perfil.");
      }

      triggerHaptic(20);
      setAvatarFile(null);
      setEditing(false);
      setFeedback({ type: "success", text: "Perfil atualizado!" });
      onProfileUpdated?.(updated);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Erro ao atualizar perfil.",
      });
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="my-stats-title"
        >
          <motion.button
            type="button"
            aria-label="Fechar estatísticas"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
          />

          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-x border-white/12 bg-zinc-900/95 px-5 pt-3 pb-6 pb-safe backdrop-blur-2xl"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />

            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2
                    id="my-stats-title"
                    className="truncate text-lg font-bold text-zinc-50"
                  >
                    {profile.name}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <Shield className="h-3 w-3" aria-hidden="true" />
                    {ROLE_LABELS[profile.role]}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Suas estatísticas na temporada atual (auto-voto bloqueado)
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {feedback && (
              <div
                role={feedback.type === "error" ? "alert" : "status"}
                className={`mb-4 flex items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-medium ${
                  feedback.type === "error"
                    ? "border-red-500/30 bg-red-500/15 text-red-200"
                    : "border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                }`}
              >
                {feedback.type === "error" ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/10 bg-zinc-950/75 p-3.5">
                <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <Award className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Posição e Placar</span>
                </div>
                <p className="mt-1.5 tabular-nums text-xl font-bold text-zinc-50">
                  #{entry?.rank_position ?? "-"} ·{" "}
                  <span className="text-emerald-300">
                    {entry?.total_score ?? 0} pts
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-zinc-950/75 p-3.5">
                <div className="text-xs text-zinc-400">Votos dados / recebidos</div>
                <p className="mt-1.5 tabular-nums text-xl font-bold text-zinc-50">
                  {votesCastCount}{" "}
                  <span className="text-xs font-normal text-zinc-400">dados</span> ·{" "}
                  {entry?.total_votes_received ?? 0}{" "}
                  <span className="text-xs font-normal text-zinc-400">rec.</span>
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-zinc-950/75 p-3.5">
                <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <ThumbsUp className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Notas máximas rec.</span>
                </div>
                <p className="mt-1.5 tabular-nums text-xl font-bold text-emerald-300">
                  {entry?.max_votes_received ?? 0}
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-zinc-950/75 p-3.5">
                <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                  <ThumbsDown className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
                  <span>Notas mínimas rec.</span>
                </div>
                <p className="mt-1.5 tabular-nums text-xl font-bold text-red-300">
                  {entry?.min_votes_received ?? 0}
                </p>
              </div>
            </div>

            {/* Rivalidades: Fã #1 e Hater #1 */}
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/8 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Seu Fã #1</span>
                </div>
                {stats?.top_fan ? (
                  <div className="mt-2 flex items-center gap-2">
                    <UserAvatar
                      src={stats.top_fan.avatar_url}
                      name={stats.top_fan.name}
                      sizeClassName="h-8 w-8"
                      textClassName="text-[10px] font-bold text-zinc-200"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-zinc-100">
                        {stats.top_fan.name}
                      </p>
                      <p className="tabular-nums text-[10px] text-emerald-300/90">
                        +{stats.top_fan.total_points} pts ({stats.top_fan.extreme_count} máx)
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] text-zinc-500">Sem votos ainda</p>
                )}
              </div>

              <div className="rounded-2xl border border-red-500/20 bg-red-500/8 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-300">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Seu Hater #1</span>
                </div>
                {stats?.top_hater ? (
                  <div className="mt-2 flex items-center gap-2">
                    <UserAvatar
                      src={stats.top_hater.avatar_url}
                      name={stats.top_hater.name}
                      sizeClassName="h-8 w-8"
                      textClassName="text-[10px] font-bold text-zinc-200"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-zinc-100">
                        {stats.top_hater.name}
                      </p>
                      <p className="tabular-nums text-[10px] text-red-300/90">
                        {stats.top_hater.total_points} pts ({stats.top_hater.extreme_count} mín)
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] text-zinc-500">Sem haters ainda</p>
                )}
              </div>
            </div>

            {/* Distribuição das notas recebidas */}
            {distributionRows.length > 0 && (
              <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-zinc-950/75 p-3.5">
                <p className="text-xs font-semibold text-zinc-200">
                  Notas que você recebeu
                </p>
                <div className="space-y-1.5">
                  {distributionRows.map((row) => (
                    <div key={`${row.weight_key}-${row.value}`} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-300">
                          {row.label}{" "}
                          <span className="tabular-nums text-zinc-500">
                            ({row.value > 0 ? `+${row.value}` : row.value})
                          </span>
                        </span>
                        <span className="tabular-nums font-semibold text-zinc-200">
                          {row.count}×
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${row.pct}%`,
                            backgroundColor: row.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Medalhas & Títulos permanentes */}
            <div className="mt-3 rounded-2xl border border-white/10 bg-zinc-950/75 p-3.5">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Award className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span>Suas Medalhas & Títulos</span>
              </div>
              <BadgesGrid autoBadges={autoBadges} customBadges={customBadges} />
            </div>

            {/* Editor colapsável de nome e avatar */}
            <div className="mt-4">
              <button
                type="button"
                onClick={handleStartEdit}
                className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                <Pencil className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>{editing ? "Cancelar edição" : "Editar nome / foto"}</span>
              </button>

              <AnimatePresence>
                {editing && (
                  <motion.form
                    onSubmit={handleSaveProfile}
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mt-3 space-y-3 overflow-hidden rounded-2xl border border-white/10 bg-zinc-950/75 p-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={savingProfile}
                        aria-label="Alterar foto de perfil"
                        className="relative flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/20 bg-zinc-900"
                      >
                        {avatarPreview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={avatarPreview}
                            alt={profile.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <User className="h-6 w-6 text-zinc-500" aria-hidden="true" />
                        )}
                        <span className="absolute inset-x-0 bottom-0 flex h-5 items-center justify-center bg-black/65 text-zinc-100">
                          <Camera className="h-3 w-3" aria-hidden="true" />
                        </span>
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="hidden"
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <label htmlFor="edit-profile-name" className="text-[11px] text-zinc-400">
                          Nome de exibição
                        </label>
                        <input
                          id="edit-profile-name"
                          type="text"
                          maxLength={40}
                          required
                          value={nameInput}
                          onChange={(e) => setNameInput(e.target.value)}
                          disabled={savingProfile}
                          className="min-h-11 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 text-xs font-bold text-zinc-950 transition-transform active:scale-[0.98] disabled:opacity-60"
                    >
                      {savingProfile ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Salvar perfil</span>
                    </button>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="mt-3 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-red-500/25 bg-red-500/10 text-sm font-semibold text-red-300 transition-colors hover:bg-red-500/15 disabled:opacity-60"
            >
              {signingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Sair da conta</span>
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

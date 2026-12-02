"use client";

import { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Dices,
  Flame,
  KeyRound,
  Lock,
  Megaphone,
  MessageSquareQuote,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Timer,
  TimerReset,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import type { AppSettings, VoteWeight } from "@/types/database";

const PRESET_COLORS = [
  "#10B981",
  "#22C55E",
  "#84CC16",
  "#94A3B8",
  "#F59E0B",
  "#EF4444",
  "#38BDF8",
  "#A855F7",
];

type InstantToggleField =
  | "voting_locked"
  | "double_points_active"
  | "signups_locked"
  | "allow_negative_scores"
  | "require_note_on_extreme";

interface AdminSettingsTabProps {
  settings: AppSettings;
  togglingKey: InstantToggleField | null;
  saving: boolean;
  resettingGlobalCooldown: boolean;
  onInstantToggle: (field: InstantToggleField, nextValue: boolean) => void;
  onSaveRules: (payload: {
    group_name: string;
    invite_code: string;
    announcement_text: string | null;
    cooldown_seconds: number;
    daily_extreme_limit: number;
    weights_json: VoteWeight[];
  }) => Promise<boolean>;
  onResetGlobalCooldown: () => Promise<void>;
  onError: (message: string) => void;
}

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `CRIA${suffix}`;
}

function slugifyWeightKey(label: string, index: number): string {
  const cleaned = label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || `peso_${index + 1}`;
}

export function AdminSettingsTab({
  settings,
  togglingKey,
  saving,
  resettingGlobalCooldown,
  onInstantToggle,
  onSaveRules,
  onResetGlobalCooldown,
  onError,
}: AdminSettingsTabProps) {
  const [groupName, setGroupName] = useState(settings.group_name);
  const [inviteCode, setInviteCode] = useState(settings.invite_code);
  const [announcementText, setAnnouncementText] = useState(
    settings.announcement_text ?? ""
  );
  const [cooldownInput, setCooldownInput] = useState(
    String(settings.cooldown_seconds)
  );
  const [extremeLimitInput, setExtremeLimitInput] = useState(
    String(settings.daily_extreme_limit)
  );
  const [weights, setWeights] = useState<VoteWeight[]>(settings.weights_json);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const isDirty = useMemo(() => {
    const cleanGroup = groupName.trim() || "RESENHOMETRO";
    const cleanCode = inviteCode.trim().toUpperCase();
    const cleanAnnouncement = announcementText.trim() || null;
    const savedAnnouncement = settings.announcement_text?.trim() || null;
    const parsedCooldown = Number.parseInt(cooldownInput, 10);
    const parsedExtreme = Number.parseInt(extremeLimitInput, 10);

    return (
      cleanGroup !== settings.group_name ||
      cleanCode !== settings.invite_code.trim().toUpperCase() ||
      cleanAnnouncement !== savedAnnouncement ||
      parsedCooldown !== settings.cooldown_seconds ||
      parsedExtreme !== settings.daily_extreme_limit ||
      JSON.stringify(weights) !== JSON.stringify(settings.weights_json)
    );
  }, [
    announcementText,
    cooldownInput,
    extremeLimitInput,
    groupName,
    inviteCode,
    settings,
    weights,
  ]);

  function handleDiscard() {
    setGroupName(settings.group_name);
    setInviteCode(settings.invite_code);
    setAnnouncementText(settings.announcement_text ?? "");
    setCooldownInput(String(settings.cooldown_seconds));
    setExtremeLimitInput(String(settings.daily_extreme_limit));
    setWeights(settings.weights_json);
  }

  async function handleCopyInvite() {
    const code = inviteCode.trim().toUpperCase();
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      onError("Não foi possível copiar o código automaticamente.");
    }
  }

  function handleWeightChange(
    index: number,
    patch: Partial<Pick<VoteWeight, "label" | "value" | "color">>
  ) {
    setWeights((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  function handleAddWeight() {
    if (weights.length >= 10) return;
    setWeights((prev) => [
      ...prev,
      {
        key: `peso_${Date.now()}`,
        label: "Nova nota",
        value: 1,
        color: PRESET_COLORS[prev.length % PRESET_COLORS.length],
      },
    ]);
  }

  function handleRemoveWeight(index: number) {
    if (weights.length <= 2) {
      onError("É obrigatório manter pelo menos 2 classes de voto.");
      return;
    }
    setWeights((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit() {
    const cleanCode = inviteCode.trim().toUpperCase();
    const cleanGroup = groupName.trim() || "RESENHOMETRO";
    const cleanAnnouncement = announcementText.trim().slice(0, 140) || null;
    const cooldownSeconds = Number.parseInt(cooldownInput, 10);
    const dailyExtremeLimit = Number.parseInt(extremeLimitInput, 10);

    if (cleanCode.length < 4) {
      onError("O código de convite precisa ter pelo menos 4 caracteres.");
      return;
    }

    if (Number.isNaN(cooldownSeconds) || cooldownSeconds < 0 || cooldownSeconds > 86400) {
      onError("O cooldown precisa estar entre 0 e 86400 segundos.");
      return;
    }

    if (Number.isNaN(dailyExtremeLimit) || dailyExtremeLimit < 0 || dailyExtremeLimit > 1000) {
      onError("A cota diária de extremos precisa estar entre 0 e 1000.");
      return;
    }

    const usedKeys = new Set<string>();
    const normalizedWeights: VoteWeight[] = [];

    for (let i = 0; i < weights.length; i++) {
      const item = weights[i];
      const cleanLabel = item.label.trim();
      if (!cleanLabel) {
        onError("Todas as classes de voto precisam de um nome.");
        return;
      }

      let key = item.key.trim() || slugifyWeightKey(cleanLabel, i);
      if (usedKeys.has(key)) {
        key = `${slugifyWeightKey(cleanLabel, i)}_${i + 1}`;
      }
      usedKeys.add(key);

      normalizedWeights.push({
        key,
        label: cleanLabel,
        value: Number(item.value),
        color: item.color,
      });
    }

    const ok = await onSaveRules({
      group_name: cleanGroup,
      invite_code: cleanCode,
      announcement_text: cleanAnnouncement,
      cooldown_seconds: cooldownSeconds,
      daily_extreme_limit: dailyExtremeLimit,
      weights_json: normalizedWeights,
    });

    if (ok) {
      setWeights(normalizedWeights);
      setGroupName(cleanGroup);
      setInviteCode(cleanCode);
      setAnnouncementText(cleanAnnouncement ?? "");
    }
  }

  const instantToggles: Array<{
    field: InstantToggleField;
    title: string;
    description: string;
    checked: boolean;
    Icon: typeof Lock;
    activeClass: string;
  }> = [
    {
      field: "voting_locked",
      title: "Pausar votações",
      description: "Impede novos votos imediatamente para todo o grupo",
      checked: settings.voting_locked,
      Icon: Lock,
      activeClass: "border-amber-400/40 bg-amber-500/15 text-amber-300",
    },
    {
      field: "double_points_active",
      title: "Modo Resenha em Dobro (2×)",
      description: "Dobra os pontos ganhos ou perdidos em cada voto",
      checked: settings.double_points_active,
      Icon: Zap,
      activeClass: "border-emerald-400/40 bg-emerald-500/15 text-emerald-300",
    },
    {
      field: "signups_locked",
      title: "Travar novos cadastros",
      description: "Bloqueia a entrada de novos membros mesmo com o código",
      checked: settings.signups_locked,
      Icon: UserPlus,
      activeClass: "border-red-400/40 bg-red-500/15 text-red-300",
    },
    {
      field: "allow_negative_scores",
      title: "Permitir pontuação negativa",
      description: "Desliga o piso zero e deixa o placar ficar abaixo de 0",
      checked: settings.allow_negative_scores,
      Icon: ShieldAlert,
      activeClass: "border-sky-400/40 bg-sky-500/15 text-sky-300",
    },
    {
      field: "require_note_on_extreme",
      title: "Exigir motivo em notas extremas",
      description: "Obriga contexto escrito ao dar a maior ou menor nota",
      checked: settings.require_note_on_extreme,
      Icon: MessageSquareQuote,
      activeClass: "border-violet-400/40 bg-violet-500/15 text-violet-300",
    },
  ];

  return (
    <div className="space-y-4 pb-20">
      {/* Chaves rápidas */}
      <section className="space-y-2.5 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
        <div>
          <h3 className="text-sm font-bold text-zinc-100">
            Chaves Instantâneas
          </h3>
          <p className="text-xs text-zinc-400">
            Aplicadas na hora para todos os aparelhos conectados
          </p>
        </div>

        <div className="space-y-2">
          {instantToggles.map((item) => {
            const Icon = item.Icon;
            const busy = togglingKey === item.field;

            return (
              <div
                key={item.field}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-zinc-950/65 px-3.5 py-3"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                      item.checked
                        ? item.activeClass
                        : "border-white/10 bg-white/5 text-zinc-400"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-100">
                      {item.title}
                    </p>
                    <p className="text-xs leading-snug text-zinc-400">
                      {item.description}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={item.checked}
                  aria-label={item.title}
                  disabled={busy}
                  onClick={() => onInstantToggle(item.field, !item.checked)}
                  className={`relative inline-flex h-11 w-16 shrink-0 cursor-pointer items-center rounded-full border p-1 transition-colors disabled:opacity-50 ${
                    item.checked
                      ? "border-emerald-400/50 bg-emerald-500"
                      : "border-white/15 bg-zinc-800"
                  }`}
                >
                  <span
                    className={`h-8 w-8 rounded-full bg-white shadow transition-transform ${
                      item.checked ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Mural / Aviso fixo no Ranking */}
      <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
              <Megaphone className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Mural do ADM
            </h3>
            <p className="text-xs text-zinc-400">
              Aviso fixo no topo da tela de Ranking (opcional)
            </p>
          </div>
          {announcementText.trim().length > 0 && (
            <button
              type="button"
              onClick={() => setAnnouncementText("")}
              className="min-h-11 cursor-pointer rounded-xl px-2.5 text-xs font-semibold text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
            >
              Limpar
            </button>
          )}
        </div>

        <div className="space-y-1">
          <textarea
            rows={2}
            maxLength={140}
            value={announcementText}
            onChange={(e) => setAnnouncementText(e.target.value)}
            placeholder="Ex: Hoje tem churrasco valendo 2× pontos!"
            aria-label="Texto do Mural do ADM"
            className="w-full resize-none rounded-2xl border border-white/10 bg-zinc-950/75 px-3.5 py-2.5 text-base text-zinc-100 placeholder:text-sm placeholder:text-zinc-500 focus:border-emerald-400/60 focus:outline-none"
          />
          <p className="tabular-nums text-right text-[11px] text-zinc-500">
            {announcementText.length}/140
          </p>
        </div>
      </section>

      {/* Grupo, Convite & Limites */}
      <section className="space-y-3.5 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
        <h3 className="text-sm font-bold text-zinc-100">
          Grupo, Convite e Limites
        </h3>

        <label className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            Nome do grupo
          </span>
          <input
            type="text"
            maxLength={40}
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            className="min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950/75 px-3.5 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
          />
        </label>

        <div className="space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Código de convite secreto
          </span>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={24}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              aria-label="Código de convite secreto"
              className="min-h-11 min-w-0 flex-1 rounded-2xl border border-white/10 bg-zinc-950/75 px-3.5 font-mono text-base uppercase tracking-wider text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCopyInvite}
              aria-label="Copiar código de convite"
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-white/10 bg-white/5 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/10 active:scale-95"
            >
              {copiedInvite ? (
                <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{copiedInvite ? "Copiado" : "Copiar"}</span>
            </button>
            <button
              type="button"
              onClick={() => setInviteCode(generateInviteCode())}
              aria-label="Gerar novo código de convite"
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-emerald-400/25 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 active:scale-95"
            >
              <Dices className="h-4 w-4" aria-hidden="true" />
              <span>Novo</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              Cooldown (seg)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={86400}
              value={cooldownInput}
              onChange={(e) => setCooldownInput(e.target.value)}
              className="tabular-nums min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950/75 px-3.5 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              Extremos/dia (0=livre)
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={1000}
              value={extremeLimitInput}
              onChange={(e) => setExtremeLimitInput(e.target.value)}
              className="tabular-nums min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950/75 px-3.5 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={onResetGlobalCooldown}
          disabled={resettingGlobalCooldown}
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-sky-400/25 bg-sky-500/12 px-4 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/20 active:scale-[0.98] disabled:opacity-50"
        >
          <TimerReset className="h-4 w-4" aria-hidden="true" />
          <span>
            {resettingGlobalCooldown
              ? "Liberando cooldown..."
              : "Resetar cooldown de todo o grupo agora"}
          </span>
        </button>
      </section>

      {/* Pesos das classes de voto */}
      <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-100">
              Classes de Voto ({weights.length}/10)
            </h3>
            <p className="text-xs text-zinc-400">
              Defina rótulos, pontuações e cores
            </p>
          </div>

          <button
            type="button"
            onClick={handleAddWeight}
            disabled={weights.length >= 10}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-2xl border border-white/10 bg-white/5 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-40"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Adicionar
          </button>
        </div>

        <div className="space-y-2.5">
          {weights.map((item, idx) => (
            <div
              key={`${item.key}-${idx}`}
              className="space-y-2 rounded-2xl border border-white/8 bg-zinc-950/65 p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={item.label}
                  onChange={(e) =>
                    handleWeightChange(idx, { label: e.target.value })
                  }
                  aria-label={`Nome da classe ${idx + 1}`}
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                />

                <input
                  type="number"
                  inputMode="numeric"
                  value={item.value}
                  onChange={(e) =>
                    handleWeightChange(idx, {
                      value: Number.parseInt(e.target.value || "0", 10),
                    })
                  }
                  aria-label={`Pontos da classe ${idx + 1}`}
                  className="tabular-nums min-h-11 w-20 rounded-xl border border-white/10 bg-zinc-900 px-2.5 text-center text-base font-bold text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
                />

                <button
                  type="button"
                  onClick={() => handleRemoveWeight(idx)}
                  aria-label={`Remover classe ${item.label}`}
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-red-500/20 bg-red-500/10 text-red-300 hover:bg-red-500/20 active:scale-95"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {PRESET_COLORS.map((hex) => {
                  const selected =
                    item.color.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => handleWeightChange(idx, { color: hex })}
                      aria-label={`Cor ${hex}`}
                      className={`h-7 w-7 cursor-pointer rounded-full border-2 transition-transform active:scale-90 ${
                        selected ? "scale-110 border-white" : "border-transparent opacity-70"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Barra fixa de alterações não salvas */}
      {isDirty && (
        <div className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-lg px-4">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-zinc-900/95 p-2.5 shadow-2xl backdrop-blur-xl">
            <span className="pl-1.5 text-xs font-semibold text-amber-200">
              Alterações não salvas
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleDiscard}
                disabled={saving}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Descartar
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={saving}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {saving ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

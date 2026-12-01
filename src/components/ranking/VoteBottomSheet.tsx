"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Flame, Lock, MessageSquareQuote, X } from "lucide-react";
import { UserAvatar } from "@/components/ui/UserAvatar";
import type { LeaderboardEntry, VoteWeight } from "@/types/database";

interface VoteBottomSheetProps {
  target: LeaderboardEntry | null;
  weights: VoteWeight[];
  votingLocked: boolean;
  dailyExtremeLimit: number;
  todayExtremesUsed: number;
  onClose: () => void;
  onSelectWeight: (weight: VoteWeight, note: string) => void;
}

export function VoteBottomSheet({
  target,
  weights,
  votingLocked,
  dailyExtremeLimit,
  todayExtremesUsed,
  onClose,
  onSelectWeight,
}: VoteBottomSheetProps) {
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNote("");
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target, onClose]);

  const { maxVal, minVal } = useMemo(() => {
    if (!weights.length) return { maxVal: 0, minVal: 0 };
    const vals = weights.map((w) => w.value);
    return { maxVal: Math.max(...vals), minVal: Math.min(...vals) };
  }, [weights]);

  const hasExtremeQuota = dailyExtremeLimit > 0;
  const remainingExtremes = hasExtremeQuota
    ? Math.max(0, dailyExtremeLimit - todayExtremesUsed)
    : null;
  const quotaExhausted = hasExtremeQuota && remainingExtremes === 0;

  function handleClose() {
    setNote("");
    onClose();
  }

  function handlePickWeight(weight: VoteWeight) {
    const cleanNote = note.trim();
    setNote("");
    onSelectWeight(weight, cleanNote);
  }

  return (
    <AnimatePresence>
      {target && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="vote-sheet-title"
        >
          {/* Backdrop */}
          <motion.button
            type="button"
            aria-label="Fechar janela de votação"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
          />

          {/* Gaveta iOS */}
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className="relative z-10 max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border-t border-x border-white/12 bg-zinc-900/95 px-4 pt-3 pb-6 pb-safe backdrop-blur-2xl"
          >
            {/* Alça visual */}
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />

            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar
                  src={target.avatar_url}
                  name={target.name}
                  sizeClassName="h-12 w-12"
                  textClassName="text-sm font-bold text-zinc-200"
                />
                <div className="min-w-0">
                  <h2
                    id="vote-sheet-title"
                    className="truncate text-base font-bold text-zinc-50"
                  >
                    Votar em {target.name}
                  </h2>
                  <p className="tabular-nums text-xs text-zinc-400">
                    Posição #{target.rank_position} · {target.total_score} pts
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                aria-label="Fechar"
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {hasExtremeQuota && !votingLocked && (
              <div
                className={`mb-3 flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs font-medium ${
                  quotaExhausted
                    ? "border-amber-500/30 bg-amber-500/12 text-amber-200"
                    : "border-white/10 bg-zinc-950/60 text-zinc-300"
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Flame
                    className={`h-3.5 w-3.5 ${
                      quotaExhausted ? "text-amber-400" : "text-emerald-400"
                    }`}
                    aria-hidden="true"
                  />
                  {quotaExhausted
                    ? "Cota diária de extremos esgotada"
                    : `Restam ${remainingExtremes} de ${dailyExtremeLimit} extremo(s) hoje`}
                </span>
                <span className="tabular-nums text-[11px] text-zinc-400">
                  Brasília
                </span>
              </div>
            )}

            {votingLocked ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-5 text-center text-sm text-amber-200">
                <Lock className="h-6 w-6 text-amber-400" aria-hidden="true" />
                <p className="font-semibold">Votações pausadas pelo ADM</p>
                <p className="text-xs text-amber-200/80">
                  Aguarde o ADM liberar o grupo para registrar novos votos.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Contexto opcional em 1 linha */}
                <div className="relative">
                  <MessageSquareQuote
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    maxLength={80}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Qual foi a resenha? (opcional)"
                    aria-label="Contexto opcional da piada"
                    className="min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950/75 pr-12 pl-10 text-base text-zinc-100 placeholder:text-sm placeholder:text-zinc-500 focus:border-emerald-400/60 focus:outline-none"
                  />
                  {note.length > 0 && (
                    <span className="tabular-nums pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11px] text-zinc-500">
                      {note.length}/80
                    </span>
                  )}
                </div>

                <div className="grid gap-2">
                  {weights.map((weight) => {
                    const formatted =
                      weight.value > 0 ? `+${weight.value}` : `${weight.value}`;
                    const isExtreme =
                      maxVal !== minVal &&
                      (weight.value === maxVal || weight.value === minVal);
                    const mutedByQuota = quotaExhausted && isExtreme;

                    return (
                      <button
                        key={weight.key}
                        type="button"
                        onClick={() => handlePickWeight(weight)}
                        className={`flex min-h-[52px] w-full cursor-pointer items-center justify-between rounded-2xl border px-4 text-left transition-transform select-none active:scale-[0.98] ${
                          mutedByQuota
                            ? "border-white/5 bg-zinc-950/40 opacity-45"
                            : "border-white/10 bg-zinc-950/80 hover:bg-zinc-950"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full"
                            style={{ backgroundColor: weight.color }}
                            aria-hidden="true"
                          />
                          <span className="text-base font-semibold text-zinc-100">
                            {weight.label}
                          </span>
                        </div>
                        <span
                          className="tabular-nums rounded-xl px-2.5 py-1 text-sm font-bold"
                          style={{
                            color: weight.color,
                            backgroundColor: `${weight.color}20`,
                          }}
                        >
                          {formatted}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

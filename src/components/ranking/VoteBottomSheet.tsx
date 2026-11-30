"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Lock, X } from "lucide-react";
import type { LeaderboardEntry, VoteWeight } from "@/types/database";

interface VoteBottomSheetProps {
  target: LeaderboardEntry | null;
  weights: VoteWeight[];
  votingLocked: boolean;
  onClose: () => void;
  onSelectWeight: (weight: VoteWeight) => void;
}

export function VoteBottomSheet({
  target,
  weights,
  votingLocked,
  onClose,
  onSelectWeight,
}: VoteBottomSheetProps) {
  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target, onClose]);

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
            onClick={onClose}
            className="absolute inset-0 bg-black/70 backdrop-blur-xs"
          />

          {/* Gaveta iOS */}
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className="relative z-10 w-full max-w-lg rounded-t-3xl border-t border-x border-white/12 bg-zinc-900/95 px-4 pt-3 pb-6 pb-safe backdrop-blur-2xl"
          >
            {/* Alça visual */}
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />

            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-zinc-800">
                  {target.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={target.avatar_url}
                      alt={target.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-sm font-bold text-zinc-200">
                      {target.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <h2
                    id="vote-sheet-title"
                    className="truncate text-base font-bold text-zinc-50"
                  >
                    Votar em {target.name}
                  </h2>
                  <p className="tabular-nums text-xs text-zinc-400">
                    Posição #{target.rank_position} ·{" "}
                    {target.total_score > 0
                      ? `+${target.total_score}`
                      : target.total_score}{" "}
                    pts
                  </p>
                </div>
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

            {votingLocked ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-5 text-center text-sm text-amber-200">
                <Lock className="h-6 w-6 text-amber-400" aria-hidden="true" />
                <p className="font-semibold">Votações pausadas pelo ADM</p>
                <p className="text-xs text-amber-200/80">
                  Aguarde o ADM liberar o grupo para registrar novos votos.
                </p>
              </div>
            ) : (
              <div className="grid gap-2.5">
                {weights.map((weight) => {
                  const formatted =
                    weight.value > 0 ? `+${weight.value}` : `${weight.value}`;
                  return (
                    <button
                      key={weight.key}
                      type="button"
                      onClick={() => onSelectWeight(weight)}
                      className="flex min-h-14 w-full cursor-pointer items-center justify-between rounded-2xl border border-white/10 bg-zinc-950/80 px-4 text-left transition-transform select-none hover:bg-zinc-950 active:scale-[0.98]"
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
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

"use client";

import { AnimatePresence, motion } from "framer-motion";
import { RotateCcw } from "lucide-react";

export interface UndoToastState {
  clientKey: string;
  targetName: string;
  label: string;
  value: number;
  color: string;
}

interface UndoVoteToastProps {
  toast: UndoToastState | null;
  onUndo: () => void;
}

export function UndoVoteToast({ toast, onUndo }: UndoVoteToastProps) {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.clientKey}
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
          className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto max-w-lg px-4"
        >
          <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-zinc-900/95 p-3 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-zinc-100">
                  Você deu{" "}
                  <span
                    className="tabular-nums font-bold"
                    style={{ color: toast.color }}
                  >
                    {toast.value > 0 ? `+${toast.value}` : toast.value}
                  </span>{" "}
                  para <strong>{toast.targetName}</strong>
                </p>
                <p className="text-[11px] text-zinc-400">{toast.label} · 5s para desfazer</p>
              </div>

              <button
                type="button"
                onClick={onUndo}
                className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-zinc-50 px-3.5 text-xs font-bold text-zinc-950 transition-transform active:scale-95"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Desfazer</span>
              </button>
            </div>

            {/* Barra de contagem regressiva de 5 segundos */}
            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: 5, ease: "linear" }}
              style={{ originX: 0, backgroundColor: toast.color }}
              className="absolute inset-x-0 bottom-0 h-0.5"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

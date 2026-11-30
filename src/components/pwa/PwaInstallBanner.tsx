"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Download, PlusSquare, Share, Smartphone, X } from "lucide-react";
import { usePwaInstall } from "@/hooks/usePwaInstall";

export function PwaInstallBanner() {
  const { showAndroidPrompt, showIosGuide, triggerAndroidInstall, dismiss } =
    usePwaInstall();

  const visible = showAndroidPrompt || showIosGuide;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className="mb-3 rounded-3xl border border-emerald-500/25 bg-zinc-900/85 p-3.5 backdrop-blur-xl"
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-start gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-300">
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              </div>

              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-100">
                  Instale o Rank dos Crias na tela inicial
                </p>

                {showAndroidPrompt ? (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                    Acesse em tela cheia com um toque e abertura instantânea.
                  </p>
                ) : (
                  <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] leading-relaxed text-zinc-300">
                    <span>No Safari, toque em</span>
                    <Share
                      className="inline h-3.5 w-3.5 text-emerald-300"
                      aria-label="Compartilhar"
                    />
                    <strong className="text-zinc-100">Compartilhar</strong>
                    <span>e depois em</span>
                    <PlusSquare
                      className="inline h-3.5 w-3.5 text-emerald-300"
                      aria-label="Adicionar à Tela de Início"
                    />
                    <strong className="text-zinc-100">
                      Adicionar à Tela de Início
                    </strong>
                    <span>.</span>
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={dismiss}
              aria-label="Dispensar aviso de instalação"
              className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {showAndroidPrompt && (
            <button
              type="button"
              onClick={triggerAndroidInstall}
              className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 transition-transform active:scale-[0.98]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Instalar App</span>
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

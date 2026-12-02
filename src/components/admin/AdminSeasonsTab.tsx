"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Archive,
  Award,
  Pencil,
  RotateCcw,
  Trash2,
  Trophy,
} from "lucide-react";
import type { Season } from "@/types/database";

interface AdminSeasonsTabProps {
  activeSeason: Season;
  archivedSeasons: Season[];
  renaming: boolean;
  resetting: boolean;
  closing: boolean;
  deletingSeasonId: number | null;
  onRenameSeason: (newName: string) => Promise<boolean>;
  onResetSeasonScore: () => Promise<boolean>;
  onCloseSeason: (nextSeasonName: string) => Promise<boolean>;
  onDeleteArchivedSeason: (seasonId: number) => Promise<boolean>;
  onError: (msg: string) => void;
}

export function AdminSeasonsTab({
  activeSeason,
  archivedSeasons,
  renaming,
  resetting,
  closing,
  deletingSeasonId,
  onRenameSeason,
  onResetSeasonScore,
  onCloseSeason,
  onDeleteArchivedSeason,
  onError,
}: AdminSeasonsTabProps) {
  const [renameInput, setRenameInput] = useState(activeSeason.name);
  const [nextSeasonName, setNextSeasonName] = useState(
    `Temporada ${activeSeason.id + 1}`
  );
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [pendingDeleteSeason, setPendingDeleteSeason] = useState<Season | null>(
    null
  );

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = renameInput.trim();
    if (!clean || clean.length > 60) {
      onError("O nome da temporada deve ter entre 1 e 60 caracteres.");
      return;
    }
    await onRenameSeason(clean);
  }

  async function handleConfirmReset() {
    const ok = await onResetSeasonScore();
    if (ok) setConfirmResetOpen(false);
  }

  async function handleConfirmClose() {
    const clean = nextSeasonName.trim() || `Temporada ${activeSeason.id + 1}`;
    const ok = await onCloseSeason(clean);
    if (ok) {
      setConfirmCloseOpen(false);
      setNextSeasonName(`Temporada ${activeSeason.id + 2}`);
      setRenameInput(clean);
    }
  }

  async function handleConfirmDeleteArchived() {
    if (!pendingDeleteSeason) return;
    const ok = await onDeleteArchivedSeason(pendingDeleteSeason.id);
    if (ok) setPendingDeleteSeason(null);
  }

  return (
    <>
      <div className="space-y-4">
        {/* Temporada Ativa */}
        <section className="space-y-4 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-500/15 text-amber-300">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100">
                Temporada Atual
              </h3>
              <p className="text-xs text-zinc-400">
                Ativa agora:{" "}
                <strong className="text-zinc-200">{activeSeason.name}</strong>
              </p>
            </div>
          </div>

          {/* Renomear temporada */}
          <form onSubmit={handleRenameSubmit} className="space-y-2">
            <span className="text-xs font-medium text-zinc-400">
              Renomear temporada ativa
            </span>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={60}
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                aria-label="Nome da temporada ativa"
                className="min-h-11 min-w-0 flex-1 rounded-2xl border border-white/10 bg-zinc-950/75 px-3.5 text-base text-zinc-100 focus:border-emerald-400/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={renaming || renameInput.trim() === activeSeason.name}
                className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl border border-white/10 bg-white/10 px-3.5 text-xs font-bold text-zinc-100 hover:bg-white/15 disabled:opacity-45"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                {renaming ? "Salvando..." : "Renomear"}
              </button>
            </div>
          </form>

          {/* Zerar placar sem arquivar */}
          <div className="rounded-2xl border border-red-500/20 bg-red-500/8 p-3.5">
            <p className="text-xs font-semibold text-red-200">
              Zerar placar atual (sem arquivar)
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-red-200/80">
              Anula todos os votos de <strong>{activeSeason.name}</strong> e volta todos para 0 pontos sem enviar para o Hall da Fama.
            </p>
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              disabled={resetting}
              className="mt-2.5 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-500/35 bg-red-500/15 px-4 text-xs font-bold text-red-200 hover:bg-red-500/25 disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Zerar placar desta temporada
            </button>
          </div>

          {/* Encerrar temporada & abrir próxima */}
          <div className="space-y-2.5 border-t border-white/10 pt-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-zinc-400">
                Nome da próxima temporada ao encerrar
              </span>
              <input
                type="text"
                maxLength={60}
                value={nextSeasonName}
                onChange={(e) => setNextSeasonName(e.target.value)}
                placeholder={`Temporada ${activeSeason.id + 1}`}
                className="min-h-11 w-full rounded-2xl border border-white/10 bg-zinc-950/75 px-3.5 text-base text-zinc-100 focus:border-amber-400/60 focus:outline-none"
              />
            </label>

            <button
              type="button"
              onClick={() => setConfirmCloseOpen(true)}
              disabled={closing}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/15 px-4 text-sm font-bold text-amber-200 transition-colors hover:bg-amber-500/25 active:scale-[0.98] disabled:opacity-50"
            >
              <Archive className="h-4 w-4" aria-hidden="true" />
              Encerrar {activeSeason.name} e arquivar no Hall da Fama
            </button>
          </div>
        </section>

        {/* Temporadas Arquivadas */}
        <section className="space-y-3 rounded-3xl border border-white/10 bg-zinc-900/75 p-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
              <Award className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Hall da Fama ({archivedSeasons.length})
            </h3>
            <p className="text-xs text-zinc-400">
              Temporadas encerradas que aparecem na aba Hall
            </p>
          </div>

          {archivedSeasons.length === 0 ? (
            <p className="rounded-2xl border border-white/8 bg-zinc-950/60 p-4 text-center text-xs text-zinc-400">
              Nenhuma temporada arquivada ainda.
            </p>
          ) : (
            <ul className="space-y-2">
              {archivedSeasons.map((item) => {
                const champion = item.final_standings_json?.podium?.[0];
                const endedDate = item.ended_at
                  ? new Date(item.ended_at).toLocaleDateString("pt-BR")
                  : "";

                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-zinc-950/70 px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-zinc-100">
                        {item.name}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {champion ? `Campeão: ${champion.name}` : "Sem pódio"}
                        {endedDate ? ` · ${endedDate}` : ""}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={deletingSeasonId === item.id}
                      onClick={() => setPendingDeleteSeason(item)}
                      aria-label={`Excluir temporada ${item.name}`}
                      className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-red-500/25 bg-red-500/10 text-red-300 hover:bg-red-500/20 active:scale-95 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Modal: Confirmar Zerar Placar */}
      <AnimatePresence>
        {confirmResetOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setConfirmResetOpen(false)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.96 }}
              className="relative z-10 w-full max-w-sm space-y-3 rounded-3xl border border-red-500/30 bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-center gap-2.5 text-red-300">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h4 className="text-base font-bold text-zinc-50">
                  Zerar placar de {activeSeason.name}?
                </h4>
              </div>
              <p className="text-xs leading-relaxed text-zinc-300">
                Todos os votos desta temporada serão anulados e todo mundo voltará para{" "}
                <strong>0 pontos</strong>. Isso não cria registro no Hall da Fama.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="min-h-11 cursor-pointer rounded-2xl border border-white/10 bg-white/5 text-sm font-semibold text-zinc-200"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleConfirmReset}
                  className="min-h-11 cursor-pointer rounded-2xl bg-red-500 text-sm font-bold text-white hover:bg-red-400 disabled:opacity-50"
                >
                  {resetting ? "Zerando..." : "Sim, zerar"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Confirmar Encerrar Temporada */}
      <AnimatePresence>
        {confirmCloseOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setConfirmCloseOpen(false)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.96 }}
              className="relative z-10 w-full max-w-sm space-y-3 rounded-3xl border border-amber-400/25 bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-center gap-2.5 text-amber-300">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h4 className="text-base font-bold text-zinc-50">
                  Encerrar {activeSeason.name}?
                </h4>
              </div>
              <p className="text-xs leading-relaxed text-zinc-300">
                O pódio e a lanterna serão salvos no Hall da Fama e o placar será zerado para{" "}
                <strong className="text-amber-200">
                  {nextSeasonName.trim() || `Temporada ${activeSeason.id + 1}`}
                </strong>
                .
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmCloseOpen(false)}
                  className="min-h-11 cursor-pointer rounded-2xl border border-white/10 bg-white/5 text-sm font-semibold text-zinc-200"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={closing}
                  onClick={handleConfirmClose}
                  className="min-h-11 cursor-pointer rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  {closing ? "Encerrando..." : "Confirmar"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Confirmar Excluir Temporada Arquivada */}
      <AnimatePresence>
        {pendingDeleteSeason && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setPendingDeleteSeason(null)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.96 }}
              className="relative z-10 w-full max-w-sm space-y-3 rounded-3xl border border-red-500/30 bg-zinc-900 p-5 shadow-2xl"
            >
              <div className="flex items-center gap-2.5 text-red-300">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h4 className="text-base font-bold text-zinc-50">
                  Excluir {pendingDeleteSeason.name}?
                </h4>
              </div>
              <p className="text-xs leading-relaxed text-zinc-300">
                Essa temporada será removida permanentemente do Hall da Fama, junto com o histórico de votos dela.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingDeleteSeason(null)}
                  className="min-h-11 cursor-pointer rounded-2xl border border-white/10 bg-white/5 text-sm font-semibold text-zinc-200"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingSeasonId === pendingDeleteSeason.id}
                  onClick={handleConfirmDeleteArchived}
                  className="min-h-11 cursor-pointer rounded-2xl bg-red-500 text-sm font-bold text-white hover:bg-red-400 disabled:opacity-50"
                >
                  {deletingSeasonId === pendingDeleteSeason.id
                    ? "Excluindo..."
                    : "Excluir"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

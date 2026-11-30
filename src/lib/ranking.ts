import type { LeaderboardEntry } from "@/types/database";

/**
 * Ordenação oficial do Rank dos Crias (espelha get_season_leaderboard no PostgreSQL):
 * 1. Maior pontuação acumulada na temporada atual
 * 2. Maior quantidade de notas máximas recebidas
 * 3. Menor quantidade de notas mínimas recebidas
 * 4. Ordem alfabética do nome (pt-BR)
 */
export function sortLeaderboard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries]
    .sort((a, b) => {
      if (b.total_score !== a.total_score) {
        return b.total_score - a.total_score;
      }
      if (b.max_votes_received !== a.max_votes_received) {
        return b.max_votes_received - a.max_votes_received;
      }
      if (a.min_votes_received !== b.min_votes_received) {
        return a.min_votes_received - b.min_votes_received;
      }
      return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
    })
    .map((entry, idx) => ({
      ...entry,
      rank_position: idx + 1,
    }));
}

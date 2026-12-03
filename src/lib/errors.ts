import type { RpcErrorCode } from "@/types/database";

export interface ParsedRpcError {
  code: RpcErrorCode;
  message: string;
  remainingSeconds?: number;
  limit?: number;
  used?: number;
}

interface SupabaseLikeError {
  message?: string;
  details?: string | null;
  hint?: string | null;
}

const KNOWN_CODES: RpcErrorCode[] = [
  "UNAUTHORIZED",
  "UNAUTHORIZED_MEMBER",
  "USER_INACTIVE",
  "INVALID_INVITE_CODE",
  "SELF_VOTE_FORBIDDEN",
  "INVALID_TARGET",
  "SETTINGS_NOT_FOUND",
  "VOTING_LOCKED",
  "NO_ACTIVE_SEASON",
  "INVALID_WEIGHT_KEY",
  "COOLDOWN_ACTIVE",
  "DAILY_EXTREME_LIMIT_REACHED",
  "VOTE_NOT_FOUND",
  "FORBIDDEN_NOT_OWNER",
  "VOTE_ALREADY_REVOKED",
  "SEASON_ALREADY_CLOSED",
  "UNDO_WINDOW_EXPIRED",
  "FORBIDDEN_ADM_ONLY",
  "FORBIDDEN_PROFILE_FIELD",
  "LAST_ADM_REQUIRED",
  "INVALID_WEIGHTS_JSON",
  "SIGNUPS_LOCKED",
  "VOTER_MUTED",
  "NOTE_REQUIRED_FOR_EXTREME",
  "INVALID_ADJUSTMENT",
  "CANNOT_DELETE_SELF",
  "SEASON_IS_ACTIVE",
  "PASSWORD_TOO_SHORT",
];

function extractDetailsJson(details?: string | null): Record<string, unknown> | null {
  if (!details) return null;
  try {
    const parsed = JSON.parse(details);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function formatRemainingSeconds(totalSeconds: number): string {
  const safe = Math.max(1, Math.ceil(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function parseRpcError(err: unknown): ParsedRpcError {
  const errorObj = (typeof err === "object" && err !== null ? err : {}) as SupabaseLikeError;
  const rawMessage = errorObj.message ?? "";
  const detailJson = extractDetailsJson(errorObj.details);

  const detectedCode =
    KNOWN_CODES.find((c) => rawMessage.includes(c)) ??
    (typeof detailJson?.code === "string" && KNOWN_CODES.includes(detailJson.code as RpcErrorCode)
      ? (detailJson.code as RpcErrorCode)
      : "UNKNOWN_ERROR");

  const remainingSeconds =
    typeof detailJson?.remaining_seconds === "number" ? detailJson.remaining_seconds : undefined;
  const limit = typeof detailJson?.limit === "number" ? detailJson.limit : undefined;
  const used = typeof detailJson?.used === "number" ? detailJson.used : undefined;

  switch (detectedCode) {
    case "INVALID_INVITE_CODE":
      return { code: detectedCode, message: "Código de convite inválido. Confere com o ADM do grupo." };
    case "SELF_VOTE_FORBIDDEN":
      return { code: detectedCode, message: "Você não pode votar em si mesmo." };
    case "VOTING_LOCKED":
      return { code: detectedCode, message: "As votações estão pausadas pelo ADM no momento." };
    case "COOLDOWN_ACTIVE":
      return {
        code: detectedCode,
        remainingSeconds,
        message: remainingSeconds
          ? `Aguarde ${formatRemainingSeconds(remainingSeconds)} para votar nesse cria de novo.`
          : "Esse cria ainda está em recarga para você.",
      };
    case "DAILY_EXTREME_LIMIT_REACHED":
      return {
        code: detectedCode,
        limit,
        used,
        message: limit
          ? `Você já usou sua cota diária de ${limit} nota(s) extrema(s) hoje.`
          : "Cota diária de notas extremas atingida.",
      };
    case "UNDO_WINDOW_EXPIRED":
      return { code: detectedCode, message: "Tempo limite para desfazer esse voto já expirou." };
    case "VOTE_ALREADY_REVOKED":
      return { code: detectedCode, message: "Esse voto já foi anulado." };
    case "FORBIDDEN_ADM_ONLY":
      return { code: detectedCode, message: "Ação permitida apenas para ADMs." };
    case "FORBIDDEN_PROFILE_FIELD":
      return { code: detectedCode, message: "Apenas ADMs podem alterar papéis ou status." };
    case "LAST_ADM_REQUIRED":
      return { code: detectedCode, message: "O grupo precisa manter ao menos um ADM ativo." };
    case "INVALID_WEIGHTS_JSON":
      return {
        code: detectedCode,
        message: "Configuração de pesos inválida. Confira rótulos, valores e cores.",
      };
    case "USER_INACTIVE":
      return { code: detectedCode, message: "Seu acesso está suspenso pelo ADM." };
    case "UNAUTHORIZED":
    case "UNAUTHORIZED_MEMBER":
      return { code: detectedCode, message: "Sessão expirada ou acesso não liberado." };
    case "SEASON_ALREADY_CLOSED":
    case "NO_ACTIVE_SEASON":
      return { code: detectedCode, message: "Não há temporada ativa no momento." };
    case "SIGNUPS_LOCKED":
      return { code: detectedCode, message: "Novos cadastros estão travados pelo ADM no momento." };
    case "VOTER_MUTED":
      return {
        code: detectedCode,
        remainingSeconds,
        message: remainingSeconds
          ? `Você está de castigo na votação por mais ${formatRemainingSeconds(remainingSeconds)}.`
          : "Você está temporariamente silenciado na votação pelo ADM.",
      };
    case "NOTE_REQUIRED_FOR_EXTREME":
      return {
        code: detectedCode,
        message: "O ADM exige um motivo escrito para notas extremas.",
      };
    case "INVALID_ADJUSTMENT":
      return { code: detectedCode, message: "Dados inválidos. Verifique os valores e tente novamente." };
    case "CANNOT_DELETE_SELF":
      return { code: detectedCode, message: "Você não pode excluir a própria conta de ADM." };
    case "SEASON_IS_ACTIVE":
      return { code: detectedCode, message: "Não é possível excluir uma temporada que está ativa." };
    case "PASSWORD_TOO_SHORT":
      return { code: detectedCode, message: "A senha temporária precisa ter pelo menos 6 caracteres." };
    default:
      if (
        rawMessage.includes("Could not find the function") ||
        rawMessage.includes("schema cache")
      ) {
        return {
          code: detectedCode,
          message:
            "Função ainda não atualizada no banco de dados. Execute a migration mais recente no Supabase SQL Editor.",
        };
      }
      return {
        code: detectedCode,
        message: "Não foi possível concluir a ação. Tente novamente.",
      };
  }
}

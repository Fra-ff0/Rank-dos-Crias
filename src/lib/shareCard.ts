import type { LeaderboardEntry } from "@/types/database";

interface ShareRankingCardInput {
  groupName: string;
  seasonName: string;
  standings: LeaderboardEntry[];
  lanterna: LeaderboardEntry | null;
  appUrl: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let current = text;
  while (current.length > 1 && ctx.measureText(`${current}…`).width > maxWidth) {
    current = current.slice(0, -1);
  }
  return `${current}…`;
}

function renderCardToBlob(input: ShareRankingCardInput): Promise<Blob> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Não foi possível gerar a imagem do placar.");
  }

  // Fundo escuro minimalista com glow esmeralda sutil
  ctx.fillStyle = "#09090B";
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(540, 140, 30, 540, 220, 620);
  glow.addColorStop(0, "rgba(16, 185, 129, 0.22)");
  glow.addColorStop(1, "rgba(9, 9, 11, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Cabeçalho
  ctx.fillStyle = "#10B981";
  ctx.font = "700 28px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.seasonName.toUpperCase(), 80, 118);

  ctx.fillStyle = "#FAFAFA";
  ctx.font = "800 64px system-ui, -apple-system, sans-serif";
  ctx.fillText(truncateText(ctx, input.groupName, 920), 80, 192);

  const dateStr = new Date().toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
  ctx.fillStyle = "#A1A1AA";
  ctx.font = "500 28px system-ui, -apple-system, sans-serif";
  ctx.fillText(`Placar atualizado · ${dateStr}`, 80, 240);

  // Top 3 Pódio
  const top3 = input.standings.slice(0, 3);
  const podiumMeta = [
    {
      badge: "1º LUGAR",
      border: "rgba(251, 191, 36, 0.5)",
      bg: "rgba(245, 158, 11, 0.14)",
      accent: "#FBBF24",
    },
    {
      badge: "2º LUGAR",
      border: "rgba(212, 212, 216, 0.35)",
      bg: "rgba(161, 161, 170, 0.1)",
      accent: "#E4E4E7",
    },
    {
      badge: "3º LUGAR",
      border: "rgba(251, 146, 60, 0.35)",
      bg: "rgba(249, 115, 22, 0.1)",
      accent: "#FB923C",
    },
  ];

  let yCursor = 300;
  top3.forEach((entry, idx) => {
    const meta = podiumMeta[idx] ?? podiumMeta[2];
    drawRoundedRect(ctx, 80, yCursor, 920, 184, 34);
    ctx.fillStyle = meta.bg;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = meta.border;
    ctx.stroke();

    ctx.fillStyle = meta.accent;
    ctx.font = "700 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(meta.badge, 120, yCursor + 54);

    ctx.fillStyle = "#FAFAFA";
    ctx.font = "700 44px system-ui, -apple-system, sans-serif";
    ctx.fillText(truncateText(ctx, entry.name, 580), 120, yCursor + 114);

    ctx.fillStyle = "#A1A1AA";
    ctx.font = "500 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `${entry.max_votes_received} máx · ${entry.min_votes_received} mín`,
      120,
      yCursor + 154
    );

    const scoreText = `${entry.total_score} pts`;
    ctx.fillStyle = meta.accent;
    ctx.font = "800 50px system-ui, -apple-system, sans-serif";
    const textWidth = ctx.measureText(scoreText).width;
    ctx.fillText(scoreText, 960 - textWidth, yCursor + 108);

    yCursor += 212;
  });

  // Lanterna
  if (input.lanterna) {
    yCursor += 18;
    drawRoundedRect(ctx, 80, yCursor, 920, 168, 34);
    ctx.fillStyle = "rgba(239, 68, 68, 0.12)";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "rgba(239, 68, 68, 0.42)";
    ctx.stroke();

    ctx.fillStyle = "#FCA5A5";
    ctx.font = "700 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(`LANTERNA (#${input.lanterna.rank_position})`, 120, yCursor + 54);

    ctx.fillStyle = "#FAFAFA";
    ctx.font = "700 40px system-ui, -apple-system, sans-serif";
    ctx.fillText(truncateText(ctx, input.lanterna.name, 580), 120, yCursor + 112);

    const lanternaScore = `${input.lanterna.total_score} pts`;
    ctx.fillStyle = "#F87171";
    ctx.font = "800 46px system-ui, -apple-system, sans-serif";
    const lw = ctx.measureText(lanternaScore).width;
    ctx.fillText(lanternaScore, 960 - lw, yCursor + 102);
  }

  // Rodapé
  ctx.fillStyle = "#71717A";
  ctx.font = "500 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(truncateText(ctx, input.appUrl.replace(/^https?:\/\//, ""), 920), 80, 1265);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Falha ao criar imagem para compartilhamento."));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

function buildTextSummary(input: ShareRankingCardInput): string {
  const topLines = input.standings
    .slice(0, 3)
    .map((e, i) => `${i + 1}º ${e.name}: ${e.total_score} pts`);
  if (input.lanterna) {
    topLines.push(`Lanterna (#${input.lanterna.rank_position}): ${input.lanterna.name} (${input.lanterna.total_score} pts)`);
  }
  return `*${input.groupName}* — ${input.seasonName}\n${topLines.join("\n")}\n${input.appUrl}`;
}

export async function shareRankingCard(
  input: ShareRankingCardInput
): Promise<"native" | "download"> {
  const blob = await renderCardToBlob(input);
  const fileName = `resenhometro-${input.seasonName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")}.png`;
  const file = new File([blob], fileName, { type: "image/png" });
  const textSummary = buildTextSummary(input);

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      title: `${input.groupName} · ${input.seasonName}`,
      text: textSummary,
      files: [file],
    });
    return "native";
  }

  // Fallback desktop/navegadores sem Web Share de arquivos: baixa PNG e copia resumo
  const downloadUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = downloadUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(downloadUrl);
  }

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(textSummary);
    } catch {
      // Silencioso se clipboard não estiver disponível
    }
  }

  return "download";
}

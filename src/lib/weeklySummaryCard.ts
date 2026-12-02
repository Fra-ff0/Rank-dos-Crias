import type { WeeklySummary } from "@/types/database";

interface ShareWeeklyCardInput {
  groupName: string;
  summary: WeeklySummary;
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

function wrapTwoLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): [string, string | null] {
  if (ctx.measureText(text).width <= maxWidth) return [text, null];
  const words = text.split(/\s+/);
  let line1 = "";
  let idx = 0;

  while (idx < words.length) {
    const candidate = line1 ? `${line1} ${words[idx]}` : words[idx];
    if (ctx.measureText(candidate).width > maxWidth) break;
    line1 = candidate;
    idx++;
  }

  if (!line1) {
    return [truncateText(ctx, text, maxWidth), null];
  }

  const rest = words.slice(idx).join(" ");
  return [line1, rest ? truncateText(ctx, rest, maxWidth) : null];
}

function renderWeeklyCardToBlob(input: ShareWeeklyCardInput): Promise<Blob> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Não foi possível gerar o resumo da semana.");
  }

  ctx.fillStyle = "#09090B";
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(540, 140, 40, 540, 200, 650);
  glow.addColorStop(0, "rgba(245, 158, 11, 0.22)");
  glow.addColorStop(0.55, "rgba(16, 185, 129, 0.14)");
  glow.addColorStop(1, "rgba(9, 9, 11, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Cabeçalho
  ctx.fillStyle = "#FBBF24";
  ctx.font = "700 26px system-ui, -apple-system, sans-serif";
  ctx.fillText("RESUMO DA SEMANA · ÚLTIMOS 7 DIAS", 80, 112);

  ctx.fillStyle = "#FAFAFA";
  ctx.font = "800 60px system-ui, -apple-system, sans-serif";
  ctx.fillText(truncateText(ctx, input.groupName, 920), 80, 186);

  ctx.fillStyle = "#A1A1AA";
  ctx.font = "500 28px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${input.summary.season_name} · ${input.summary.total_votes} voto(s) na semana`,
    80,
    236
  );

  let yCursor = 290;

  // Card MVP da Semana
  drawRoundedRect(ctx, 80, yCursor, 920, 180, 34);
  ctx.fillStyle = "rgba(245, 158, 11, 0.14)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(251, 191, 36, 0.5)";
  ctx.stroke();

  ctx.fillStyle = "#FBBF24";
  ctx.font = "700 24px system-ui, -apple-system, sans-serif";
  ctx.fillText("MVP DA SEMANA", 120, yCursor + 54);

  if (input.summary.mvp) {
    ctx.fillStyle = "#FAFAFA";
    ctx.font = "800 44px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      truncateText(ctx, input.summary.mvp.name, 560),
      120,
      yCursor + 114
    );

    const pts = input.summary.mvp.weekly_points ?? 0;
    const ptsLabel = `${pts > 0 ? `+${pts}` : pts} pts`;
    ctx.fillStyle = "#FBBF24";
    ctx.font = "800 48px system-ui, -apple-system, sans-serif";
    const w = ctx.measureText(ptsLabel).width;
    ctx.fillText(ptsLabel, 960 - w, yCursor + 112);
  } else {
    ctx.fillStyle = "#A1A1AA";
    ctx.font = "600 32px system-ui, -apple-system, sans-serif";
    ctx.fillText("Sem votos suficientes esta semana", 120, yCursor + 114);
  }
  yCursor += 208;

  // Duas colunas: Lanterna da Semana + Juiz mais ativo
  const halfWidth = 446;

  // Lanterna
  drawRoundedRect(ctx, 80, yCursor, halfWidth, 196, 32);
  ctx.fillStyle = "rgba(239, 68, 68, 0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(239, 68, 68, 0.4)";
  ctx.stroke();

  ctx.fillStyle = "#FCA5A5";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("ZICADO DA SEMANA", 112, yCursor + 50);

  if (input.summary.lanterna) {
    ctx.fillStyle = "#FAFAFA";
    ctx.font = "700 34px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      truncateText(ctx, input.summary.lanterna.name, halfWidth - 64),
      112,
      yCursor + 108
    );
    const lpts = input.summary.lanterna.weekly_points ?? 0;
    ctx.fillStyle = "#F87171";
    ctx.font = "700 30px system-ui, -apple-system, sans-serif";
    ctx.fillText(`${lpts > 0 ? `+${lpts}` : lpts} pts`, 112, yCursor + 156);
  } else {
    ctx.fillStyle = "#A1A1AA";
    ctx.font = "500 24px system-ui, -apple-system, sans-serif";
    ctx.fillText("Ninguém na lanterna", 112, yCursor + 112);
  }

  // Juiz mais ativo
  const rightX = 80 + halfWidth + 28;
  drawRoundedRect(ctx, rightX, yCursor, halfWidth, 196, 32);
  ctx.fillStyle = "rgba(16, 185, 129, 0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(16, 185, 129, 0.38)";
  ctx.stroke();

  ctx.fillStyle = "#6EE7B7";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("MAIS VOTOU", rightX + 32, yCursor + 50);

  if (input.summary.top_voter) {
    ctx.fillStyle = "#FAFAFA";
    ctx.font = "700 34px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      truncateText(ctx, input.summary.top_voter.name, halfWidth - 64),
      rightX + 32,
      yCursor + 108
    );
    ctx.fillStyle = "#34D399";
    ctx.font = "700 30px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `${input.summary.top_voter.votes_cast ?? 0} avaliações`,
      rightX + 32,
      yCursor + 156
    );
  } else {
    ctx.fillStyle = "#A1A1AA";
    ctx.font = "500 24px system-ui, -apple-system, sans-serif";
    ctx.fillText("Sem avaliações", rightX + 32, yCursor + 112);
  }

  yCursor += 224;

  // Resenha / Pérola da semana
  drawRoundedRect(ctx, 80, yCursor, 920, 232, 34);
  ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.stroke();

  ctx.fillStyle = "#C4B5FD";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("MELHOR RESENHA DA SEMANA", 120, yCursor + 52);

  if (input.summary.top_quote) {
    const q = input.summary.top_quote;
    const pts = q.value > 0 ? `+${q.value}` : `${q.value}`;
    ctx.fillStyle = "#E4E4E7";
    ctx.font = "600 28px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      truncateText(ctx, `${q.voter_name} deu ${q.label} (${pts}) p/ ${q.target_name}`, 840),
      120,
      yCursor + 98
    );

    const quoteBody = q.note ? `“${q.note}”` : `${q.likes_count} curtida(s) no Feed`;
    ctx.fillStyle = "#FAFAFA";
    ctx.font = "700 34px system-ui, -apple-system, sans-serif";
    const [l1, l2] = wrapTwoLines(ctx, quoteBody, 840);
    ctx.fillText(l1, 120, yCursor + 152);
    if (l2) {
      ctx.fillText(l2, 120, yCursor + 196);
    }
  } else {
    ctx.fillStyle = "#A1A1AA";
    ctx.font = "500 28px system-ui, -apple-system, sans-serif";
    ctx.fillText("Nenhuma nota destacada nos últimos 7 dias.", 120, yCursor + 128);
  }

  yCursor += 260;

  // Top 3 da semana compacto
  if (input.summary.top3_week.length > 0) {
    ctx.fillStyle = "#A1A1AA";
    ctx.font = "700 22px system-ui, -apple-system, sans-serif";
    ctx.fillText("SALDO DA SEMANA (TOP 3)", 80, yCursor + 20);
    yCursor += 46;

    input.summary.top3_week.slice(0, 3).forEach((member, idx) => {
      const pts = member.weekly_points ?? 0;
      const ptsStr = `${pts > 0 ? `+${pts}` : pts} pts`;
      ctx.fillStyle = "#E4E4E7";
      ctx.font = "600 30px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        truncateText(ctx, `${idx + 1}º  ${member.name}`, 660),
        80,
        yCursor + idx * 46
      );
      ctx.fillStyle = pts >= 0 ? "#34D399" : "#F87171";
      ctx.font = "700 30px system-ui, -apple-system, sans-serif";
      const tw = ctx.measureText(ptsStr).width;
      ctx.fillText(ptsStr, 1000 - tw, yCursor + idx * 46);
    });
  }

  // Rodapé
  ctx.fillStyle = "#71717A";
  ctx.font = "500 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    truncateText(ctx, input.appUrl.replace(/^https?:\/\//, ""), 920),
    80,
    1275
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Falha ao criar imagem do resumo semanal."));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

function buildWeeklyTextSummary(input: ShareWeeklyCardInput): string {
  const lines = [`*${input.groupName} — Resumo da Semana* (${input.summary.season_name})`];
  if (input.summary.mvp) {
    const pts = input.summary.mvp.weekly_points ?? 0;
    lines.push(`MVP: ${input.summary.mvp.name} (${pts > 0 ? `+${pts}` : pts} pts)`);
  }
  if (input.summary.lanterna) {
    const pts = input.summary.lanterna.weekly_points ?? 0;
    lines.push(`Lanterna da semana: ${input.summary.lanterna.name} (${pts > 0 ? `+${pts}` : pts} pts)`);
  }
  if (input.summary.top_quote?.note) {
    lines.push(
      `Pérola: "${input.summary.top_quote.note}" (${input.summary.top_quote.voter_name} -> ${input.summary.top_quote.target_name})`
    );
  }
  lines.push(input.appUrl);
  return lines.join("\n");
}

export async function shareWeeklySummaryCard(
  input: ShareWeeklyCardInput
): Promise<"native" | "download"> {
  const blob = await renderWeeklyCardToBlob(input);
  const fileName = "resenhometro-resumo-semana.png";
  const file = new File([blob], fileName, { type: "image/png" });
  const textSummary = buildWeeklyTextSummary(input);

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({
      title: `${input.groupName} · Resumo da Semana`,
      text: textSummary,
      files: [file],
    });
    return "native";
  }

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

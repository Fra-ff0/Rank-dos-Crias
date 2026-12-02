"use client";

import {
  Award,
  Crown,
  Flame,
  Skull,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import type { AutoBadge, BadgeIcon, MemberBadge } from "@/types/database";

interface BadgesGridProps {
  autoBadges: AutoBadge[];
  customBadges: MemberBadge[];
  emptyText?: string;
}

export function BadgeGlyph({
  icon,
  className = "h-3.5 w-3.5",
}: {
  icon: BadgeIcon;
  className?: string;
}) {
  switch (icon) {
    case "crown":
      return <Crown className={className} aria-hidden="true" />;
    case "flame":
      return <Flame className={className} aria-hidden="true" />;
    case "sparkles":
      return <Sparkles className={className} aria-hidden="true" />;
    case "trophy":
      return <Trophy className={className} aria-hidden="true" />;
    case "skull":
      return <Skull className={className} aria-hidden="true" />;
    case "zap":
      return <Zap className={className} aria-hidden="true" />;
    default:
      return <Award className={className} aria-hidden="true" />;
  }
}

function getTierStyles(tier: AutoBadge["tier"]): string {
  switch (tier) {
    case "gold":
      return "border-amber-400/35 bg-amber-500/15 text-amber-200";
    case "silver":
      return "border-zinc-300/30 bg-zinc-400/12 text-zinc-100";
    case "emerald":
      return "border-emerald-400/35 bg-emerald-500/15 text-emerald-200";
    case "ember":
      return "border-red-400/35 bg-red-500/15 text-red-200";
    case "sky":
      return "border-sky-400/35 bg-sky-500/15 text-sky-200";
    case "violet":
      return "border-violet-400/35 bg-violet-500/15 text-violet-200";
  }
}

export function BadgesGrid({
  autoBadges,
  customBadges,
  emptyText = "Nenhuma medalha conquistada ainda — vote e participe da resenha!",
}: BadgesGridProps) {
  if (autoBadges.length === 0 && customBadges.length === 0) {
    return (
      <p className="rounded-2xl border border-white/8 bg-zinc-950/60 p-3 text-center text-xs text-zinc-400">
        {emptyText}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {customBadges.map((badge) => (
        <div
          key={badge.id}
          className="flex items-start gap-2.5 rounded-2xl border border-white/15 bg-zinc-950/80 p-2.5"
          style={{
            borderColor: `${badge.color}55`,
            backgroundColor: `${badge.color}14`,
          }}
        >
          <div
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15"
            style={{ color: badge.color, backgroundColor: `${badge.color}22` }}
          >
            <BadgeGlyph icon={badge.icon} className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-zinc-100">
              {badge.title}
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-zinc-300">
              {badge.description || "Título especial concedido pelo ADM"}
            </p>
          </div>
        </div>
      ))}

      {autoBadges.map((badge) => (
        <div
          key={badge.key}
          className={`flex items-start gap-2.5 rounded-2xl border p-2.5 ${getTierStyles(badge.tier)}`}
        >
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-black/25">
            <BadgeGlyph icon={badge.icon} className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold">{badge.title}</p>
            <p className="mt-0.5 text-[11px] leading-snug opacity-85">
              {badge.description}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}

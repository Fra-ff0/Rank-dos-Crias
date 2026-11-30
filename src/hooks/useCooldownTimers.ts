"use client";

import { useCallback, useEffect, useState } from "react";

export interface RecentVoteTiming {
  target_id: string;
  created_at: string;
}

function buildRemainingMap(
  votes: RecentVoteTiming[],
  cooldownSeconds: number,
  referenceServerMs: number
): Record<string, number> {
  const next: Record<string, number> = {};
  if (cooldownSeconds <= 0 || Number.isNaN(referenceServerMs)) return next;

  for (const vote of votes) {
    const endsAt = Date.parse(vote.created_at) + cooldownSeconds * 1000;
    const remaining = Math.ceil((endsAt - referenceServerMs) / 1000);
    if (remaining > 0) {
      const existing = next[vote.target_id] ?? 0;
      if (remaining > existing) {
        next[vote.target_id] = remaining;
      }
    }
  }

  return next;
}

export function useCooldownTimers(
  initialVotes: RecentVoteTiming[],
  cooldownSeconds: number,
  initialServerNowIso: string
) {
  const [remainingMap, setRemainingMap] = useState<Record<string, number>>(() =>
    buildRemainingMap(initialVotes, cooldownSeconds, Date.parse(initialServerNowIso))
  );

  const hasActiveCooldowns = Object.keys(remainingMap).length > 0;

  useEffect(() => {
    if (!hasActiveCooldowns) return;

    const timer = setInterval(() => {
      setRemainingMap((prev) => {
        const next: Record<string, number> = {};
        let changed = false;

        for (const [targetId, secs] of Object.entries(prev)) {
          const updated = secs - 1;
          if (updated > 0) {
            next[targetId] = updated;
          }
          changed = true;
        }

        return changed ? next : prev;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [hasActiveCooldowns]);

  const rehydrateFromVotes = useCallback(
    (votes: RecentVoteTiming[], cdSecs: number, serverNowIso: string) => {
      const refMs = Date.parse(serverNowIso);
      setRemainingMap(
        buildRemainingMap(votes, cdSecs, Number.isNaN(refMs) ? Date.now() : refMs)
      );
    },
    []
  );

  const setTargetCooldown = useCallback(
    (targetId: string, cooldownEndsAtIso: string, serverNowIso?: string) => {
      const endsAt = Date.parse(cooldownEndsAtIso);
      const refMs = serverNowIso ? Date.parse(serverNowIso) : Date.now();
      if (Number.isNaN(endsAt) || Number.isNaN(refMs)) return;

      const remaining = Math.ceil((endsAt - refMs) / 1000);
      if (remaining <= 0) return;

      setRemainingMap((prev) => ({ ...prev, [targetId]: remaining }));
    },
    []
  );

  const setTargetCooldownSeconds = useCallback(
    (targetId: string, remainingSeconds: number) => {
      if (remainingSeconds <= 0) return;
      setRemainingMap((prev) => ({
        ...prev,
        [targetId]: Math.ceil(remainingSeconds),
      }));
    },
    []
  );

  const clearTargetCooldown = useCallback((targetId: string) => {
    setRemainingMap((prev) => {
      if (!(targetId in prev)) return prev;
      const next = { ...prev };
      delete next[targetId];
      return next;
    });
  }, []);

  const getRemainingSeconds = useCallback(
    (targetId: string): number => remainingMap[targetId] ?? 0,
    [remainingMap]
  );

  return {
    rehydrateFromVotes,
    setTargetCooldown,
    setTargetCooldownSeconds,
    clearTargetCooldown,
    getRemainingSeconds,
  };
}

"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type RealtimeConnectionStatus = "live" | "reconnecting";

interface UseRealtimeRankingOptions {
  onSyncNeeded: () => void | Promise<void>;
}

export function useRealtimeRanking({ onSyncNeeded }: UseRealtimeRankingOptions) {
  const [status, setStatus] = useState<RealtimeConnectionStatus>("reconnecting");
  const syncCallbackRef = useRef(onSyncNeeded);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    syncCallbackRef.current = onSyncNeeded;
  }, [onSyncNeeded]);

  useEffect(() => {
    let isMounted = true;
    const supabase = createClient();
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;

    const triggerDebouncedSync = (delayMs = 150) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(async () => {
        debounceTimerRef.current = null;
        await syncCallbackRef.current();
        if (isMounted && activeChannel?.state === "joined") {
          setStatus("live");
        }
      }, delayMs);
    };

    const ensureRealtimeAuthAndSubscribe = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!isMounted) return;

      if (session?.access_token) {
        await supabase.realtime.setAuth(session.access_token);
      }

      if (!isMounted) return;

      const channel = supabase
        .channel("resenhometro-live")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "votes" },
          () => triggerDebouncedSync(120)
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "public_app_settings" },
          () => triggerDebouncedSync(80)
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "seasons" },
          () => triggerDebouncedSync(100)
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "profiles" },
          () => triggerDebouncedSync(150)
        )
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "admin_audit_logs" },
          () => triggerDebouncedSync(120)
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "vote_likes" },
          () => triggerDebouncedSync(100)
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "member_badges" },
          () => triggerDebouncedSync(120)
        )
        .subscribe((channelStatus) => {
          if (!isMounted) return;
          if (channelStatus === "SUBSCRIBED") {
            setStatus("live");
          } else if (
            channelStatus === "CHANNEL_ERROR" ||
            channelStatus === "TIMED_OUT" ||
            channelStatus === "CLOSED"
          ) {
            setStatus("reconnecting");
          }
        });

      activeChannel = channel;
    };

    void ensureRealtimeAuthAndSubscribe();

    const handleResume = () => {
      if (document.visibilityState && document.visibilityState !== "visible") {
        return;
      }

      const isJoined = activeChannel?.state === "joined";
      if (!isJoined) {
        setStatus("reconnecting");
      }
      triggerDebouncedSync(50);

      // Em iOS Safari após suspensão em background, recria o canal se estiver fechado/com erro
      if (
        !activeChannel ||
        activeChannel.state === "closed" ||
        activeChannel.state === "errored"
      ) {
        if (activeChannel) {
          void supabase.removeChannel(activeChannel);
          activeChannel = null;
        }
        void ensureRealtimeAuthAndSubscribe();
      }
    };

    const handleOnline = () => {
      if (activeChannel?.state !== "joined") {
        setStatus("reconnecting");
      }
      triggerDebouncedSync(50);
    };

    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleResume);
    window.addEventListener("online", handleOnline);

    return () => {
      isMounted = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("focus", handleResume);
      window.removeEventListener("online", handleOnline);
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
      }
    };
  }, []);

  return { status };
}

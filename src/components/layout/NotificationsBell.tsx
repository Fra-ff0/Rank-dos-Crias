"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Award,
  Bell,
  CheckCheck,
  Crown,
  Flame,
  Heart,
  Megaphone,
  ShieldCheck,
  Sparkles,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { triggerHaptic } from "@/lib/haptic";
import { createClient } from "@/lib/supabase/client";
import { formatRelativeTimePtBR } from "@/lib/time";
import type { NotificationItem } from "@/types/database";

function getNotificationMeta(type: string) {
  switch (type) {
    case "vote_received":
      return {
        Icon: Flame,
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
      };
    case "vote_liked":
      return {
        Icon: Heart,
        badgeClass: "border-rose-400/30 bg-rose-500/15 text-rose-300",
      };
    case "leader_change":
      return {
        Icon: Crown,
        badgeClass: "border-amber-400/30 bg-amber-500/15 text-amber-300",
      };
    case "double_points":
      return {
        Icon: Zap,
        badgeClass: "border-emerald-400/35 bg-emerald-500/20 text-emerald-300",
      };
    case "announcement":
      return {
        Icon: Megaphone,
        badgeClass: "border-sky-400/30 bg-sky-500/15 text-sky-300",
      };
    case "featured_vote":
      return {
        Icon: Sparkles,
        badgeClass: "border-amber-400/35 bg-amber-500/15 text-amber-300",
      };
    case "badge_granted":
      return {
        Icon: Award,
        badgeClass: "border-violet-400/35 bg-violet-500/15 text-violet-300",
      };
    case "mute":
      return {
        Icon: VolumeX,
        badgeClass: "border-red-400/35 bg-red-500/15 text-red-300",
      };
    case "adm_adjustment":
      return {
        Icon: ShieldCheck,
        badgeClass: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300",
      };
    default:
      return {
        Icon: Bell,
        badgeClass: "border-white/15 bg-white/10 text-zinc-300",
      };
  }
}

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [nowMs, setNowMs] = useState(0);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);

    if (data) {
      setItems(data);
      setNowMs(Date.now());
    }
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const init = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active) return;

      await loadNotifications();

      if (!active) return;

      if (session?.access_token) {
        await supabase.realtime.setAuth(session.access_token);
      }

      if (!active) return;

      channel = supabase
        .channel("resenhometro-notifications")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "notifications" },
          () => {
            void loadNotifications();
          }
        )
        .subscribe();
    };

    void init();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadNotifications();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);

    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearInterval(interval);
    };
  }, [open]);

  const unreadCount = useMemo(
    () => items.filter((item) => !item.is_read).length,
    [items]
  );

  function handleToggleOpen() {
    triggerHaptic(12);
    setNowMs(Date.now());
    setOpen((prev) => !prev);
    void loadNotifications();
  }

  async function handleMarkAllRead() {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    triggerHaptic(15);

    setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));

    const supabase = createClient();
    await supabase.rpc("mark_notifications_read", { p_notification_id: null });
    setMarkingAll(false);
  }

  async function handleMarkOneRead(item: NotificationItem) {
    if (item.is_read) return;
    setItems((prev) =>
      prev.map((curr) =>
        curr.id === item.id ? { ...curr, is_read: true } : curr
      )
    );
    const supabase = createClient();
    await supabase.rpc("mark_notifications_read", {
      p_notification_id: item.id,
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={
          unreadCount > 0
            ? `Notificações (${unreadCount} não lidas)`
            : "Notificações"
        }
        className="relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-200 transition-colors hover:bg-white/10 active:scale-95"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="tabular-nums absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full border border-zinc-950 bg-red-500 px-1 text-[10px] font-bold text-white shadow">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center sm:items-start sm:justify-end sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="notifications-title"
          >
            <motion.button
              type="button"
              aria-label="Fechar notificações"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            />

            <motion.div
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 32 }}
              className="relative z-10 max-h-[82dvh] w-full max-w-lg overflow-hidden rounded-t-3xl border border-white/15 bg-zinc-900/95 shadow-2xl backdrop-blur-2xl sm:mt-14 sm:max-w-md sm:rounded-3xl"
            >
              <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/20 sm:hidden" />

              <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                <div>
                  <h2
                    id="notifications-title"
                    className="text-sm font-bold text-zinc-50"
                  >
                    Notificações
                  </h2>
                  <p className="tabular-nums text-[11px] text-zinc-400">
                    {unreadCount > 0
                      ? `${unreadCount} não lida(s)`
                      : "Tudo lido por aqui"}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      disabled={markingAll}
                      className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-xl border border-emerald-400/25 bg-emerald-500/12 px-2.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                    >
                      <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ler tudo</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Fechar"
                    className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="max-h-[65dvh] overflow-y-auto px-3 py-3 pb-safe">
                {items.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/8 bg-zinc-950/60 p-8 text-center">
                    <Bell className="h-6 w-6 text-zinc-500" aria-hidden="true" />
                    <p className="text-sm font-semibold text-zinc-200">
                      Sem notificações ainda
                    </p>
                    <p className="text-xs text-zinc-400">
                      Quando votarem em você, curtirem sua resenha ou mudar o líder, aparece aqui.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {items.map((item) => {
                      const { Icon, badgeClass } = getNotificationMeta(item.type);
                      const effectiveNow = nowMs || Date.parse(item.created_at);
                      const relTime = formatRelativeTimePtBR(
                        item.created_at,
                        effectiveNow
                      );

                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => void handleMarkOneRead(item)}
                            className={`flex w-full cursor-pointer items-start gap-3 rounded-2xl border px-3 py-2.5 text-left transition-colors ${
                              item.is_read
                                ? "border-white/5 bg-zinc-950/45 opacity-70 hover:opacity-100"
                                : "border-emerald-400/25 bg-emerald-500/8 hover:bg-emerald-500/12"
                            }`}
                          >
                            <div
                              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${badgeClass}`}
                            >
                              <Icon className="h-4 w-4" aria-hidden="true" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-xs font-semibold text-zinc-100">
                                  {item.title}
                                </p>
                                <span className="tabular-nums shrink-0 text-[10px] text-zinc-400">
                                  {relTime}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs leading-snug text-zinc-300">
                                {item.body}
                              </p>
                            </div>
                            {!item.is_read && (
                              <span
                                className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                                aria-label="Não lida"
                              />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

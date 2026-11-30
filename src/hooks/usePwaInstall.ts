"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const DISMISS_KEY = "resenhometro_pwa_dismissed_v1";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function subscribeStandalone(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getStandaloneSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean(nav.standalone)
  );
}

function subscribeStorage(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener("resenhometro-pwa-dismiss", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("resenhometro-pwa-dismiss", callback);
  };
}

function getDismissedSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeNoop() {
  return () => {};
}

function getIosSafariSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  return (
    /iphone|ipad|ipod/i.test(ua) &&
    /safari/i.test(ua) &&
    !/crios|fxios|edgios|opios/i.test(ua)
  );
}

export function usePwaInstall() {
  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    () => true
  );
  const dismissed = useSyncExternalStore(
    subscribeStorage,
    getDismissedSnapshot,
    () => true
  );
  const isIosSafari = useSyncExternalStore(
    subscribeNoop,
    getIosSafariSnapshot,
    () => false
  );

  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
      window.dispatchEvent(new Event("resenhometro-pwa-dismiss"));
    } catch {
      // Silencioso em navegação privada restritiva
    }
    setDeferredPrompt(null);
  }, []);

  const triggerAndroidInstall = useCallback(async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
    }
  }, [deferredPrompt]);

  const showAndroidPrompt = !isStandalone && !dismissed && Boolean(deferredPrompt);
  const showIosGuide =
    !isStandalone && !dismissed && isIosSafari && !deferredPrompt;

  return {
    showAndroidPrompt,
    showIosGuide,
    triggerAndroidInstall,
    dismiss,
  };
}

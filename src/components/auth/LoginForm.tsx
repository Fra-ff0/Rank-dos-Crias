"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Crown, Loader2, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface LoginFormProps {
  initialError?: string;
}

export function LoginForm({ initialError }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [sentToEmail, setSentToEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    initialError === "auth_failed"
      ? "Não foi possível validar o acesso. Tente entrar novamente."
      : null
  );

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setLoadingGoogle(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setErrorMsg("Login com Google indisponível no momento. Use o link por e-mail.");
        setLoadingGoogle(false);
      }
    } catch {
      setErrorMsg("Erro ao iniciar login com Google.");
      setLoadingGoogle(false);
    }
  }

  async function handleMagicLink(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes("@")) {
      setErrorMsg("Digite um e-mail válido.");
      return;
    }

    setErrorMsg(null);
    setLoadingEmail(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setErrorMsg(error.message || "Não foi possível enviar o link mágico.");
      } else {
        setSentToEmail(trimmed);
        setResendCooldown(45);
      }
    } catch {
      setErrorMsg("Falha ao enviar o link mágico. Tente novamente.");
    } finally {
      setLoadingEmail(false);
    }
  }

  const busy = loadingGoogle || loadingEmail;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-8 pt-safe pb-safe">
      <div className="mb-8 flex flex-col items-center text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-400 shadow-lg shadow-emerald-950/40">
          <Crown className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">Rank dos Crias</h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Entre para votar nas piadas do grupo em tempo real.
        </p>
      </div>

      <div className="space-y-4 rounded-3xl border border-white/10 bg-zinc-900/75 p-5 backdrop-blur-xl">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={busy}
          className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-2xl bg-zinc-50 px-4 text-sm font-semibold text-zinc-950 transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loadingGoogle ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
          )}
          <span>Continuar com Google</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="grow border-t border-white/10" />
          <span className="mx-3 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            ou por e-mail
          </span>
          <div className="grow border-t border-white/10" />
        </div>

        {sentToEmail ? (
          <div className="space-y-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-center">
            <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-emerald-200">Link mágico enviado!</p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                Abra o e-mail enviado para <strong className="text-zinc-100">{sentToEmail}</strong>{" "}
                neste celular para entrar automaticamente.
              </p>
            </div>
            <button
              type="button"
              disabled={resendCooldown > 0 || busy}
              onClick={handleMagicLink}
              className="min-h-11 w-full cursor-pointer rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {resendCooldown > 0
                ? `Reenviar em ${resendCooldown}s`
                : "Enviar outro link"}
            </button>
          </div>
        ) : (
          <form onSubmit={handleMagicLink} className="space-y-3">
            <div>
              <label htmlFor="magic-email" className="sr-only">
                Seu e-mail
              </label>
              <input
                id="magic-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="seu@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                required
                className="min-h-12 w-full rounded-2xl border border-white/10 bg-zinc-950/80 px-4 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-400/60 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/20 px-4 text-sm font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/30 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingEmail ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Mail className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Enviar link mágico</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

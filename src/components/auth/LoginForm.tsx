"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, LogIn, Mail, UserPlus } from "lucide-react";
import { ResenhometroLogo } from "@/components/ui/ResenhometroLogo";
import { createClient } from "@/lib/supabase/client";

type AuthMode = "login" | "signup";

interface LoginFormProps {
  initialError?: string;
}

function translateAuthError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "E-mail ou senha incorretos.";
  }
  if (lower.includes("user already registered")) {
    return "Esse e-mail já tem conta. Use a aba Entrar.";
  }
  if (lower.includes("password should be at least")) {
    return "A senha precisa ter pelo menos 6 caracteres.";
  }
  if (lower.includes("email not confirmed")) {
    return "Confirme seu e-mail antes de entrar (ou desative 'Confirm email' no Supabase).";
  }
  if (lower.includes("rate limit")) {
    return "Limite de envio de e-mails atingido. Use Entrar com senha ou Google.";
  }
  if (lower.includes("unable to validate email")) {
    return "Digite um endereço de e-mail válido.";
  }
  return rawMessage || "Não foi possível concluir o acesso. Tente novamente.";
}

export function LoginForm({ initialError }: LoginFormProps) {
  const router = useRouter();

  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    initialError === "auth_failed"
      ? "Não foi possível validar o acesso. Tente entrar novamente."
      : null
  );

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setInfoMsg(null);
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
        setErrorMsg("Login com Google indisponível no momento. Use E-mail e senha.");
        setLoadingGoogle(false);
      }
    } catch {
      setErrorMsg("Erro ao iniciar login com Google.");
      setLoadingGoogle(false);
    }
  }

  async function handlePasswordAuth(e: React.FormEvent) {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMsg("Digite um e-mail válido.");
      return;
    }
    if (password.length < 6) {
      setErrorMsg("A senha precisa ter pelo menos 6 caracteres.");
      return;
    }

    setErrorMsg(null);
    setInfoMsg(null);
    setLoadingEmail(true);

    try {
      const supabase = createClient();

      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) {
          setErrorMsg(translateAuthError(error.message));
          setLoadingEmail(false);
          return;
        }
        router.replace("/");
        router.refresh();
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setErrorMsg(translateAuthError(error.message));
        setLoadingEmail(false);
        return;
      }

      if (data.session) {
        router.replace("/onboarding");
        router.refresh();
        return;
      }

      setInfoMsg(
        "Conta criada, mas a confirmação por e-mail ainda está ativa no Supabase. Desative 'Confirm email' em Authentication → Providers → Email ou confirme pelo link enviado."
      );
      setLoadingEmail(false);
    } catch {
      setErrorMsg("Falha ao conectar. Tente novamente.");
      setLoadingEmail(false);
    }
  }

  const busy = loadingGoogle || loadingEmail;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-8 pt-safe pb-safe">
      <div className="mb-7 flex flex-col items-center text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl border border-emerald-400/30 bg-emerald-500/15 text-zinc-100 shadow-lg shadow-emerald-950/40">
          <ResenhometroLogo className="h-9 w-9" />
        </div>
        <h1 className="text-2xl font-bold tracking-wider text-zinc-50">RESENHOMETRO</h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Entre para votar nas piadas do grupo em tempo real.
        </p>
      </div>

      <div className="space-y-4 rounded-3xl border border-white/10 bg-zinc-900/75 p-5 backdrop-blur-xl">
        {/* Abas Entrar / Criar conta */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/8 bg-zinc-950/70 p-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode("login");
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className={`min-h-11 cursor-pointer rounded-xl text-xs font-semibold transition-colors ${
              mode === "login"
                ? "bg-emerald-500 text-zinc-950"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode("signup");
              setErrorMsg(null);
              setInfoMsg(null);
            }}
            className={`min-h-11 cursor-pointer rounded-xl text-xs font-semibold transition-colors ${
              mode === "signup"
                ? "bg-emerald-500 text-zinc-950"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Criar conta
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div
            role="status"
            className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200"
          >
            {infoMsg}
          </div>
        )}

        <form onSubmit={handlePasswordAuth} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <Mail className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>E-mail</span>
            </label>
            <input
              id="auth-email"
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

          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
              <Lock className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Senha</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                placeholder="Mínimo 6 caracteres"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
                required
                className="min-h-12 min-w-0 flex-1 rounded-2xl border border-white/10 bg-zinc-950/80 px-4 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-400/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loadingEmail ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : mode === "login" ? (
              <LogIn className="h-4 w-4" aria-hidden="true" />
            ) : (
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{mode === "login" ? "Entrar" : "Criar conta e continuar"}</span>
          </button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="grow border-t border-white/10" />
          <span className="mx-3 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            ou continue com
          </span>
          <div className="grow border-t border-white/10" />
        </div>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={busy}
          className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-2xl border border-white/15 bg-zinc-50 px-4 text-sm font-semibold text-zinc-950 transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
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
      </div>
    </div>
  );
}

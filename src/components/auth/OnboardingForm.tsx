"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Camera, Check, KeyRound, Loader2, LogOut, ShieldOff, User } from "lucide-react";
import { compressAvatarToBlob } from "@/lib/avatar";
import { parseRpcError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";

interface OnboardingFormProps {
  userId: string;
  defaultName: string;
  defaultAvatarUrl: string | null;
  isSuspended?: boolean;
}

export function OnboardingForm({
  userId,
  defaultName,
  defaultAvatarUrl,
  isSuspended = false,
}: OnboardingFormProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [inviteCode, setInviteCode] = useState("");
  const [name, setName] = useState(defaultName);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(defaultAvatarUrl);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Escolha um arquivo de imagem (PNG, JPG ou WebP).");
      return;
    }
    setErrorMsg(null);
    setAvatarFile(file);
    const localUrl = URL.createObjectURL(file);
    setAvatarPreview(localUrl);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanCode = inviteCode.trim();
    const cleanName = name.trim();

    if (cleanCode.length < 4) {
      setErrorMsg("Digite o código de convite do grupo (mín. 4 caracteres).");
      return;
    }
    if (cleanName.length < 2 || cleanName.length > 40) {
      setErrorMsg("Seu nome de exibição deve ter entre 2 e 40 caracteres.");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);

    try {
      const supabase = createClient();
      let finalAvatarUrl: string | null = defaultAvatarUrl;

      if (avatarFile) {
        const { blob, ext, contentType } = await compressAvatarToBlob(avatarFile, 256);
        const path = `${userId}/avatar.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("avatars")
          .upload(path, blob, { upsert: true, contentType });

        if (uploadErr) {
          throw new Error("Não foi possível enviar sua foto. Tente outra imagem.");
        }

        const { data: publicUrlData } = supabase.storage.from("avatars").getPublicUrl(path);
        finalAvatarUrl = `${publicUrlData.publicUrl}?t=${Date.now()}`;
      }

      const { error: rpcErr } = await supabase.rpc("complete_onboarding_with_invite", {
        p_invite_code: cleanCode,
        p_name: cleanName,
        p_avatar_url: finalAvatarUrl,
      });

      if (rpcErr) {
        setErrorMsg(parseRpcError(rpcErr).message);
        setSubmitting(false);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao finalizar cadastro.");
      setSubmitting(false);
    }
  }

  if (isSuspended) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-8 pt-safe pb-safe">
        <div className="space-y-4 rounded-3xl border border-amber-500/25 bg-zinc-900/80 p-6 text-center backdrop-blur-xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <ShieldOff className="h-7 w-7" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-zinc-50">Acesso suspenso</h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              Seu perfil está temporariamente desativado pelo ADM do grupo.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 text-sm font-medium text-zinc-200 hover:bg-white/10"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sair da conta</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-8 pt-safe pb-safe">
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">Entrar no grupo</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Digite o código de convite e escolha como a galera vai te ver.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-3xl border border-white/10 bg-zinc-900/75 p-5 backdrop-blur-xl"
      >
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Avatar circular opcional */}
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={submitting}
            className="group relative flex h-24 w-24 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-white/20 bg-zinc-950 transition-colors hover:border-emerald-400/60"
            aria-label="Escolher foto de perfil"
          >
            {avatarPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarPreview}
                alt="Prévia do avatar"
                className="h-full w-full object-cover"
              />
            ) : (
              <User className="h-9 w-9 text-zinc-500" aria-hidden="true" />
            )}
            <span className="absolute inset-x-0 bottom-0 flex h-7 items-center justify-center bg-black/60 text-zinc-100">
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <span className="text-xs text-zinc-400">Foto opcional (comprimida p/ 256×256)</span>
        </div>

        {/* Código de convite */}
        <div className="space-y-1.5">
          <label
            htmlFor="invite-code"
            className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
          >
            <KeyRound className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span>Código de Convite</span>
          </label>
          <input
            id="invite-code"
            type="text"
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="Ex: CRIAS2026"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            disabled={submitting}
            required
            className="min-h-12 w-full rounded-2xl border border-white/10 bg-zinc-950/80 px-4 text-base font-semibold tracking-wider text-zinc-100 uppercase placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-zinc-500 focus:border-emerald-400/60 focus:outline-none"
          />
        </div>

        {/* Nome de exibição */}
        <div className="space-y-1.5">
          <label
            htmlFor="display-name"
            className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
          >
            <User className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span>Seu nome ou apelido</span>
          </label>
          <input
            id="display-name"
            type="text"
            maxLength={40}
            autoComplete="name"
            placeholder="Como você é conhecido"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={submitting}
            required
            className="min-h-12 w-full rounded-2xl border border-white/10 bg-zinc-950/80 px-4 text-base text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-400/60 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-sm font-bold text-zinc-950 transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="h-5 w-5" aria-hidden="true" />
          )}
          <span>Entrar no RESENHOMETRO</span>
        </button>

        <button
          type="button"
          onClick={handleSignOut}
          disabled={submitting || signingOut}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl text-xs font-medium text-zinc-400 hover:text-zinc-200"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Trocar de conta</span>
        </button>
      </form>
    </div>
  );
}

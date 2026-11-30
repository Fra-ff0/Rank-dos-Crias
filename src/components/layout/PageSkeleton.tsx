import { AppShell } from "@/components/layout/AppShell";

export function PageSkeleton() {
  return (
    <AppShell>
      <div className="space-y-3" aria-busy="true" aria-label="Carregando">
        <div className="h-16 w-full animate-pulse rounded-3xl border border-white/8 bg-zinc-900/70" />
        <div className="h-16 w-full animate-pulse rounded-3xl border border-white/8 bg-zinc-900/60" />
        <div className="h-16 w-full animate-pulse rounded-3xl border border-white/8 bg-zinc-900/50" />
        <div className="h-16 w-full animate-pulse rounded-3xl border border-white/8 bg-zinc-900/40" />
      </div>
    </AppShell>
  );
}

import { BottomNav } from "@/components/layout/BottomNav";
import { TopHeader } from "@/components/layout/TopHeader";
import { PwaInstallBanner } from "@/components/pwa/PwaInstallBanner";
import type { RealtimeConnectionStatus } from "@/hooks/useRealtimeRanking";

interface AppShellProps {
  children: React.ReactNode;
  groupName?: string;
  seasonName?: string;
  votingLocked?: boolean;
  doublePointsActive?: boolean;
  showAdminShortcut?: boolean;
  realtimeStatus?: RealtimeConnectionStatus;
}

export function AppShell({
  children,
  groupName,
  seasonName,
  votingLocked = false,
  doublePointsActive = false,
  showAdminShortcut = false,
  realtimeStatus = "live",
}: AppShellProps) {
  const topPadding =
    votingLocked && doublePointsActive
      ? "pt-36"
      : votingLocked || doublePointsActive
        ? "pt-28"
        : "pt-20";

  return (
    <div className="relative min-h-dvh bg-[#09090B] text-zinc-50">
      <TopHeader
        groupName={groupName}
        seasonName={seasonName}
        votingLocked={votingLocked}
        doublePointsActive={doublePointsActive}
        showAdminShortcut={showAdminShortcut}
        realtimeStatus={realtimeStatus}
      />

      <main className={`mx-auto max-w-lg px-4 pb-28 ${topPadding}`}>
        <div className="pt-safe pb-safe">
          <PwaInstallBanner />
          {children}
        </div>
      </main>

      <BottomNav />
    </div>
  );
}

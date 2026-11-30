import { redirect } from "next/navigation";
import { OnboardingForm } from "@/components/auth/OnboardingForm";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.is_active) {
    redirect("/");
  }

  const isSuspended = Boolean(profile && !profile.is_active);
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName =
    (typeof metadata.full_name === "string" && metadata.full_name) ||
    (typeof metadata.name === "string" && metadata.name) ||
    user.email?.split("@")[0] ||
    "";
  const defaultAvatar =
    typeof metadata.avatar_url === "string" ? metadata.avatar_url : null;

  return (
    <OnboardingForm
      userId={user.id}
      defaultName={rawName.slice(0, 40)}
      defaultAvatarUrl={defaultAvatar}
      isSuspended={isSuspended}
    />
  );
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";

const PUBLIC_PATHS = ["/login", "/auth/callback"];

function redirectWithCookies(
  request: NextRequest,
  sourceResponse: NextResponse,
  destination: string
): NextResponse {
  const url = request.nextUrl.clone();
  const [pathname, search] = destination.split("?");
  url.pathname = pathname;
  url.search = search ? `?${search}` : "";

  const redirectResponse = NextResponse.redirect(url);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie.name, cookie.value, cookie);
  });
  return redirectResponse;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return supabaseResponse;
  }

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name }) => request.cookies.delete(name));
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isPublicPath = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  if (!user) {
    if (!isPublicPath) {
      return redirectWithCookies(request, supabaseResponse, "/login");
    }
    return supabaseResponse;
  }

  // O callback troca o código e redireciona por conta própria
  if (pathname.startsWith("/auth/callback")) {
    return supabaseResponse;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, is_active, role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    if (pathname !== "/onboarding") {
      return redirectWithCookies(request, supabaseResponse, "/onboarding");
    }
    return supabaseResponse;
  }

  if (!profile.is_active) {
    if (pathname !== "/onboarding" || request.nextUrl.searchParams.get("suspended") !== "1") {
      return redirectWithCookies(request, supabaseResponse, "/onboarding?suspended=1");
    }
    return supabaseResponse;
  }

  if (pathname === "/login" || pathname === "/onboarding") {
    return redirectWithCookies(request, supabaseResponse, "/");
  }

  if (
    pathname.startsWith("/admin") &&
    profile.role !== "adm" &&
    profile.role !== "co_adm"
  ) {
    return redirectWithCookies(request, supabaseResponse, "/");
  }

  return supabaseResponse;
}

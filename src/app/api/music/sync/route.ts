import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { sync1001AlbumsProject } from "@/modules/music/sync";

export const dynamic = "force-dynamic";

function isAuthorized(request: NextRequest): boolean {
  const sessionCookie = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (verifySessionToken(sessionCookie)) return true;

  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") ?? "";
    if (authHeader === `Bearer ${cronSecret}`) return true;
  }

  return false;
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json(
      { ok: false, error: "Não autenticado." },
      { status: 401 }
    );
  }

  const force = request.nextUrl.searchParams.get("force") === "1";
  const result = await sync1001AlbumsProject({ force });
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json(
      { ok: false, error: "Não autenticado." },
      { status: 401 }
    );
  }

  let projectSlug: string | undefined;
  let force = true;
  try {
    const body = (await request.json()) as {
      projectSlug?: string;
      force?: boolean;
    };
    if (typeof body?.projectSlug === "string" && body.projectSlug.trim()) {
      projectSlug = body.projectSlug.trim();
    }
    if (typeof body?.force === "boolean") {
      force = body.force;
    }
  } catch {
    // Empty body is valid
  }

  const result = await sync1001AlbumsProject({ force, projectSlug });
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}

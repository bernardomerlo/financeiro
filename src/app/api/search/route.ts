import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { searchHubEntities } from "@/modules/knowledge/queries";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sessionCookie = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!verifySessionToken(sessionCookie)) {
    return NextResponse.json(
      { ok: false, error: "Não autenticado." },
      { status: 401 }
    );
  }

  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (!q) {
    return NextResponse.json({ ok: true, results: [] });
  }

  try {
    const results = await searchHubEntities(q, 18);
    return NextResponse.json({ ok: true, results });
  } catch (error) {
    console.error("GET /api/search error:", error);
    return NextResponse.json(
      { ok: false, error: "Erro ao executar busca global." },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { isKnowledgeSpaceId } from "@/modules/knowledge/knowledge-spaces";
import { searchKnowledgeNotes } from "@/modules/knowledge/queries";
import type { NoteType } from "@/modules/knowledge/types";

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
  const rawSpace = request.nextUrl.searchParams.get("space");
  const rawType = request.nextUrl.searchParams.get("type");

  if (!q) {
    return NextResponse.json({ ok: true, hits: [] });
  }

  try {
    const hits = await searchKnowledgeNotes({
      query: q,
      space: isKnowledgeSpaceId(rawSpace) ? rawSpace : "all",
      noteType: (rawType && rawType !== "all" ? rawType : "all") as
        | NoteType
        | "all",
      limit: 36,
    });
    return NextResponse.json({ ok: true, hits });
  } catch (error) {
    console.error("GET /api/knowledge/search error:", error);
    return NextResponse.json(
      { ok: false, error: "Erro ao buscar no Conhecimento." },
      { status: 500 }
    );
  }
}

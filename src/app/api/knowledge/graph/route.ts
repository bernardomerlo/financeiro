import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { getHubGraphData } from "@/modules/knowledge/graph-queries";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sessionCookie = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!verifySessionToken(sessionCookie)) {
    return NextResponse.json(
      { ok: false, error: "Não autenticado." },
      { status: 401 }
    );
  }

  try {
    const graph = await getHubGraphData();
    return NextResponse.json({ ok: true, graph });
  } catch (error) {
    console.error("GET /api/knowledge/graph error:", error);
    return NextResponse.json(
      { ok: false, error: "Erro ao gerar grafo do Hub." },
      { status: 500 }
    );
  }
}

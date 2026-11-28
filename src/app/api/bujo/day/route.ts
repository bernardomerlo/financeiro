import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { isValidIsoDate } from "@/modules/bujo/bujo-utils";
import { getBujoDayViewData } from "@/modules/bujo/queries";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sessionCookie = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!verifySessionToken(sessionCookie)) {
    return NextResponse.json(
      { ok: false, error: "Não autenticado." },
      { status: 401 }
    );
  }

  const date = request.nextUrl.searchParams.get("date")?.trim() ?? "";
  if (!isValidIsoDate(date)) {
    return NextResponse.json(
      { ok: false, error: "Parâmetro 'date' inválido (esperado YYYY-MM-DD)." },
      { status: 400 }
    );
  }

  try {
    const data = await getBujoDayViewData(date);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    console.error("GET /api/bujo/day error:", error);
    return NextResponse.json(
      { ok: false, error: "Erro ao carregar dados do dia no BuJo." },
      { status: 500 }
    );
  }
}

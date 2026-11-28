import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { db, ensureSchema } from "@/db";
import { knowledgeAssets } from "@/modules/knowledge/schema";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const sessionCookie = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!verifySessionToken(sessionCookie)) {
    return NextResponse.json(
      { ok: false, error: "Não autenticado." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ ok: false, error: "ID inválido." }, { status: 400 });
  }

  try {
    await ensureSchema();
    const rows = await db
      .select()
      .from(knowledgeAssets)
      .where(eq(knowledgeAssets.id, id))
      .limit(1);

    const asset = rows[0];
    if (!asset) {
      return NextResponse.json({ ok: false, error: "Não encontrado." }, { status: 404 });
    }

    const bytes = Buffer.from(asset.dataBase64, "base64");
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": asset.mimeType || "image/png",
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, max-age=31536000, immutable",
        "Content-Disposition": `inline; filename="${asset.filename.replace(/"/g, "")}"`,
      },
    });
  } catch (error) {
    console.error("GET /api/knowledge/assets/[id] error:", error);
    return NextResponse.json(
      { ok: false, error: "Erro ao carregar imagem." },
      { status: 500 }
    );
  }
}

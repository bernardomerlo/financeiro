import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, verifySessionToken } from "@/lib/auth";
import { db, ensureSchema } from "@/db";
import { knowledgeAssets } from "@/modules/knowledge/schema";

export const dynamic = "force-dynamic";

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/svg+xml",
]);

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: NextRequest) {
  const sessionCookie = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!verifySessionToken(sessionCookie)) {
    return NextResponse.json(
      { ok: false, error: "Não autenticado." },
      { status: 401 }
    );
  }

  try {
    await ensureSchema();
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "Nenhum arquivo de imagem enviado." },
        { status: 400 }
      );
    }

    const mimeType = (file.type || "image/png").toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Formato não suportado. Use PNG, JPEG, WEBP, GIF ou SVG.",
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      return NextResponse.json(
        { ok: false, error: "Arquivo vazio." },
        { status: 400 }
      );
    }
    if (arrayBuffer.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Imagem excede o limite de 5 MB." },
        { status: 400 }
      );
    }

    const id = `img_${crypto.randomUUID()}`;
    const ext = mimeType.split("/")[1]?.replace("jpeg", "jpg").replace("svg+xml", "svg") || "png";
    const safeName =
      file.name?.trim() && file.name !== "image.png"
        ? file.name.trim().replace(/[^\w.\-() ]+/g, "_")
        : `Pasted-${new Date().toISOString().replace(/[:.]/g, "-")}.${ext}`;
    const dataBase64 = Buffer.from(arrayBuffer).toString("base64");
    const nowIso = new Date().toISOString();

    await db.insert(knowledgeAssets).values({
      id,
      filename: safeName,
      mimeType,
      sizeBytes: arrayBuffer.byteLength,
      dataBase64,
      createdAt: nowIso,
    });

    return NextResponse.json({
      ok: true,
      id,
      filename: safeName,
      url: `/api/knowledge/assets/${id}`,
    });
  } catch (error) {
    console.error("POST /api/knowledge/upload error:", error);
    return NextResponse.json(
      { ok: false, error: "Erro ao salvar imagem." },
      { status: 500 }
    );
  }
}

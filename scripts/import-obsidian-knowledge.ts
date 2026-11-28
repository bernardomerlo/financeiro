import fs from "node:fs";
import path from "node:path";
import { client, ensureSchema } from "../src/db";
import {
  importKnowledgeFilesBatch,
  type RawVaultKnowledgeFile,
} from "../src/modules/knowledge/obsidian-knowledge-import";

const DEFAULT_KNOWLEDGE_DIR = path.join(
  "C:",
  "Users",
  "Bernardo",
  "Documents",
  "Tudo",
  "3 - Conhecimento"
);

const DEFAULT_EXTRA_DIR = path.join(
  "C:",
  "Users",
  "Bernardo",
  "Documents",
  "Tudo",
  "5 - Extra"
);

const DEFAULT_MEDIA_DIR = path.join(
  "C:",
  "Users",
  "Bernardo",
  "Documents",
  "Tudo",
  "1 - BuJo",
  "2026",
  "Mídias"
);

const PUBLIC_UPLOADS_DIR = path.join(
  process.cwd(),
  "public",
  "uploads",
  "knowledge"
);

function collectVaultFiles(
  baseDir: string,
  prefixFolder?: string
): RawVaultKnowledgeFile[] {
  const results: RawVaultKnowledgeFile[] = [];
  if (!fs.existsSync(baseDir)) return results;

  const walk = (dir: string) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (
        ent.name.endsWith(".md") ||
        ent.name.endsWith(".canvas")
      ) {
        const rel = path.relative(baseDir, full);
        results.push({
          relativePath: prefixFolder ? path.join(prefixFolder, rel) : rel,
          rawContent: fs.readFileSync(full, "utf8"),
        });
      }
    }
  };
  walk(baseDir);
  return results;
}

async function runBatchStatements(
  statements: Array<{ sql: string; args: Array<string | number | null> }>,
  chunkSize = 40
) {
  for (let i = 0; i < statements.length; i += chunkSize) {
    await client.batch(statements.slice(i, i + chunkSize), "write");
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const excludeExtra = args.includes("--no-extra");

  if (!fs.existsSync(DEFAULT_KNOWLEDGE_DIR)) {
    throw new Error(`Diretório não encontrado: ${DEFAULT_KNOWLEDGE_DIR}`);
  }

  await ensureSchema();

  const rawFiles: RawVaultKnowledgeFile[] = [
    ...collectVaultFiles(DEFAULT_KNOWLEDGE_DIR),
    ...(excludeExtra ? [] : collectVaultFiles(DEFAULT_EXTRA_DIR, "Extra")),
  ];

  const parsedNotes = importKnowledgeFilesBatch(rawFiles);

  const uniqueImages = Array.from(
    new Set(parsedNotes.flatMap((n) => n.referencedImages))
  ).sort();
  const missingImages = uniqueImages.filter(
    (img) => !fs.existsSync(path.join(DEFAULT_MEDIA_DIR, img))
  );

  const byType: Record<string, number> = {};
  for (const n of parsedNotes) {
    byType[n.noteType] = (byType[n.noteType] ?? 0) + 1;
  }

  const totalLinks = parsedNotes.reduce(
    (acc, n) => acc + n.outboundLinks.length,
    0
  );

  console.log(
    JSON.stringify(
      {
        mode: dryRun ? "DRY_RUN" : "WRITE",
        notesParsed: parsedNotes.length,
        byType,
        outboundLinksCount: totalLinks,
        imagesToCopy: uniqueImages.length,
        missingImages,
      },
      null,
      2
    )
  );

  if (dryRun) {
    console.log("Dry-run do Conhecimento concluído.");
    return;
  }

  // Copy referenced vault images into public/uploads/knowledge/
  fs.mkdirSync(PUBLIC_UPLOADS_DIR, { recursive: true });
  let copiedCount = 0;
  for (const img of uniqueImages) {
    const src = path.join(DEFAULT_MEDIA_DIR, img);
    const dst = path.join(PUBLIC_UPLOADS_DIR, img);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dst);
      copiedCount++;
    }
  }

  const nowIso = new Date().toISOString();

  const noteStatements = parsedNotes.map((n) => ({
    sql: `INSERT INTO notes (
            id, slug, title, category, folder_path, note_type, tags,
            properties_json, content_markdown, is_pinned, is_archived,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            slug = excluded.slug,
            title = excluded.title,
            category = excluded.category,
            folder_path = excluded.folder_path,
            note_type = excluded.note_type,
            tags = excluded.tags,
            properties_json = excluded.properties_json,
            content_markdown = CASE
              WHEN notes.updated_at > notes.created_at THEN notes.content_markdown
              ELSE excluded.content_markdown
            END,
            updated_at = excluded.updated_at`,
    args: [
      n.id,
      n.slug,
      n.title,
      n.category,
      n.folderPath,
      n.noteType,
      JSON.stringify(n.tags),
      JSON.stringify(n.properties),
      n.contentMarkdown,
      nowIso,
      nowIso,
    ] as Array<string | number | null>,
  }));

  await runBatchStatements(noteStatements);

  // Sync entity links cleanly per imported note
  const deleteLinkStatements = parsedNotes.map((n) => ({
    sql: `DELETE FROM bujo_entity_links WHERE source_type = 'note' AND source_id = ?`,
    args: [n.id] as Array<string | number | null>,
  }));
  await runBatchStatements(deleteLinkStatements);

  const insertLinkStatements = parsedNotes.flatMap((n) =>
    n.outboundLinks.map((lnk, idx) => ({
      sql: `INSERT INTO bujo_entity_links (
              id, source_type, source_id, target_raw, target_slug, created_at
            ) VALUES (?, 'note', ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              target_raw = excluded.target_raw,
              target_slug = excluded.target_slug`,
      args: [
        `nimp_${n.id}_${idx}`,
        n.id,
        lnk.targetRaw,
        lnk.targetSlug,
        nowIso,
      ] as Array<string | number | null>,
    }))
  );
  await runBatchStatements(insertLinkStatements);

  // Rebuild FTS5 index entries for imported notes
  try {
    const deleteFts = parsedNotes.map((n) => ({
      sql: `DELETE FROM notes_fts WHERE note_id = ?`,
      args: [n.id] as Array<string | number | null>,
    }));
    const insertFts = parsedNotes.map((n) => ({
      sql: `INSERT INTO notes_fts (note_id, title, category, folder_path, tags, content)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        n.id,
        n.title,
        n.category,
        n.folderPath,
        n.tags.join(" "),
        n.contentMarkdown,
      ] as Array<string | number | null>,
    }));
    await runBatchStatements(deleteFts);
    await runBatchStatements(insertFts);
  } catch (ftsErr) {
    console.warn("Aviso ao atualizar notes_fts:", ftsErr);
  }

  console.log(
    `Importação concluída: ${parsedNotes.length} notas, ${insertLinkStatements.length} links e ${copiedCount} imagens copiadas para public/uploads/knowledge.`
  );
}

main().catch((err) => {
  console.error("Erro fatal na importação do Conhecimento:", err);
  process.exit(1);
});

import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const notes = sqliteTable("notes", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  category: text("category").notNull(), // e.g. Contatos, Empresas, Faculdade, Tecnologias...
  folderPath: text("folder_path").notNull(), // e.g. Empresas/SEFAZ/Alpha/Agência Virtual
  noteType: text("note_type").default("general").notNull(), // 'general' | 'contact' | 'system' | 'ticket' | 'course' | 'tech' | 'project' | 'kanban' | 'canvas'
  tags: text("tags").default("[]").notNull(), // JSON array of clean tag strings
  propertiesJson: text("properties_json").default("{}").notNull(), // JSON typed metadata
  contentMarkdown: text("content_markdown").default("").notNull(),
  isPinned: integer("is_pinned").default(0).notNull(),
  isArchived: integer("is_archived").default(0).notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const knowledgeAssets = sqliteTable("knowledge_assets", {
  id: text("id").primaryKey(),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  dataBase64: text("data_base64").notNull(),
  createdAt: text("created_at").notNull(),
});

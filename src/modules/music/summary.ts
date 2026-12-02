import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { mapDbRowToDailyAlbumDTO } from "./client";
import { musicDailyAlbums } from "./schema";
import { getMusicProjectConfig } from "./sync";
import type { DailyAlbumDTO } from "./types";

/**
 * Computes a map of `YYYY-MM-DD -> DailyAlbumDTO` for the given date range,
 * preserving each album's stable chronological 1-based `dayNumber` in the project.
 */
export async function getMusicDailySummaryMap(
  startDate: string,
  endDate: string
): Promise<Map<string, DailyAlbumDTO>> {
  await ensureSchema();
  const config = await getMusicProjectConfig();

  const [orderedIds, rangeRows] = await Promise.all([
    db
      .select({
        id: musicDailyAlbums.id,
        date: musicDailyAlbums.date,
      })
      .from(musicDailyAlbums)
      .where(eq(musicDailyAlbums.projectSlug, config.projectSlug))
      .orderBy(asc(musicDailyAlbums.date), asc(musicDailyAlbums.createdAt)),
    db
      .select()
      .from(musicDailyAlbums)
      .where(
        and(
          eq(musicDailyAlbums.projectSlug, config.projectSlug),
          gte(musicDailyAlbums.date, startDate),
          lte(musicDailyAlbums.date, endDate)
        )
      )
      .orderBy(asc(musicDailyAlbums.date), asc(musicDailyAlbums.createdAt)),
  ]);

  const dayNumberById = new Map<string, number>();
  orderedIds.forEach((item, idx) => {
    dayNumberById.set(item.id, idx + 1);
  });

  const map = new Map<string, DailyAlbumDTO>();
  for (const row of rangeRows) {
    const dayNumber = dayNumberById.get(row.id) ?? 1;
    const dto = mapDbRowToDailyAlbumDTO(row, dayNumber);
    // Prefer currentAlbum if two entries ever landed on the same date
    const existing = map.get(row.date);
    if (!existing || dto.isCurrent) {
      map.set(row.date, dto);
    }
  }

  return map;
}

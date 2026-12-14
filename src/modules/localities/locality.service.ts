import prisma from '@shared/database/prisma';
import reference from './cameroon.json';

export async function getCameroonLocalities() {
  try {
    const rows = await prisma.locality.findMany({ orderBy: { nameLocal: 'asc' } });
    const levels = ['region', 'division', 'subdivision'] as const;
    const complete = levels.every((level) =>
      rows.filter((row) => row.level === level).length >= reference.meta.stats[level],
    );

    // Never return a partial location list after a partial Railway migration.
    if (complete) {
      const map = (level: string) => rows.filter((row) => row.level === level).map((row) => ({
        id: row.id,
        name_local: row.nameLocal,
        name_en: row.nameEn,
        parent_id: row.parentId,
      }));
      return { data: { region: map('region'), division: map('division'), subdivision: map('subdivision') }, meta: reference.meta };
    }
  } catch {
    // Keep account creation available while the database migration runs.
  }
  return { data: reference.data, meta: reference.meta };
}

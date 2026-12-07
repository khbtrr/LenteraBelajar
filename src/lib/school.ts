import { db } from '@/lib/db';
import type { Prisma } from '@prisma/client';
import { SUI_SCHOOL_CODE } from '@/lib/school-utils';

export * from '@/lib/school-utils';

const INDUK_SCHOOL_CACHE_TTL_MS = 60_000;

interface IndukSchoolCacheEntry {
  value: Record<string, unknown> | null;
  expiresAt: number;
}

const globalForSchoolCache = globalThis as unknown as {
  __indukSchoolCache?: IndukSchoolCacheEntry;
};

export function invalidateIndukSchoolCache() {
  globalForSchoolCache.__indukSchoolCache = undefined;
}

function projectSelect<T extends Prisma.SchoolSelect>(
  record: Record<string, unknown> | null,
  select?: T
): Prisma.SchoolGetPayload<{ select: T }> | null {
  if (!record) return null;
  if (!select) return record as Prisma.SchoolGetPayload<{ select: T }>;
  const projected: Record<string, unknown> = {};
  for (const [key, enabled] of Object.entries(select)) {
    if (enabled) {
      projected[key] = record[key];
    }
  }
  return projected as Prisma.SchoolGetPayload<{ select: T }>;
}

/**
 * Mengambil data sekolah induk (SUI - SMA Plus PGRI Cibinong).
 * Digunakan untuk:
 * 1. Branding halaman login bersama (pre-login state)
 * 2. Favicon & Metadata default pada root layout
 * 3. Fallback tenant context untuk SUPER_ADMIN jika belum memilih sekolah aktif
 */
export async function getIndukSchool<T extends Prisma.SchoolSelect>(select?: T) {
  const useCache = process.env.NODE_ENV !== 'test';
  const now = Date.now();

  if (useCache) {
    const cached = globalForSchoolCache.__indukSchoolCache;
    if (cached && cached.expiresAt > now) {
      return projectSelect(cached.value, select);
    }
  }

  // Prioritas 1: Cari sekolah induk SUI berdasarkan kode NPSN resmi (20232396)
  const sui = await db.school.findFirst({
    where: {
      isActive: true,
      code: SUI_SCHOOL_CODE,
    },
    select: useCache ? undefined : select,
  });

  if (sui) {
    if (useCache) {
      globalForSchoolCache.__indukSchoolCache = {
        value: sui as unknown as Record<string, unknown>,
        expiresAt: now + INDUK_SCHOOL_CACHE_TTL_MS,
      };
      return projectSelect(sui as unknown as Record<string, unknown>, select);
    }
    return sui as Prisma.SchoolGetPayload<{ select: T }>;
  }

  // Prioritas 2: Cari sekolah aktif tertua (sekolah induk awal)
  const fallback = await db.school.findFirst({
    where: { isActive: true },
    orderBy: { createdAt: 'asc' },
    select: useCache ? undefined : select,
  });

  if (useCache) {
    globalForSchoolCache.__indukSchoolCache = {
      value: (fallback as unknown as Record<string, unknown>) ?? null,
      expiresAt: now + INDUK_SCHOOL_CACHE_TTL_MS,
    };
    return projectSelect((fallback as unknown as Record<string, unknown>) ?? null, select);
  }

  return fallback as Prisma.SchoolGetPayload<{ select: T }> | null;
}

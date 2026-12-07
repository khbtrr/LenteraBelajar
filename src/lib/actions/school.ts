'use server';

import { db } from '@/lib/db';
import { requireAuth, requireRole, getActiveSchoolId } from '@/lib/auth-utils';
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { invalidateIndukSchoolCache } from '@/lib/school';

export async function getSchools() {
  await requireRole('SUPER_ADMIN');
  return db.school.findMany({
    include: {
      _count: {
        select: {
          users: true,
          courses: true,
          academicYears: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createSchool(data: {
  name: string;
  code: string;
  address?: string;
}) {
  await requireRole('SUPER_ADMIN');

  const school = await db.school.create({
    data: {
      name: data.name,
      code: data.code.toUpperCase().trim(),
      address: data.address || null,
      isActive: true,
    },
  });

  invalidateIndukSchoolCache();
  revalidatePath('/[locale]/platform/schools', 'page');
  return school;
}

export async function toggleSchoolActive(schoolId: string) {
  await requireRole('SUPER_ADMIN');

  const school = await db.school.findUnique({ where: { id: schoolId } });
  if (!school) throw new Error('School not found');

  const updated = await db.school.update({
    where: { id: schoolId },
    data: { isActive: !school.isActive },
  });

  invalidateIndukSchoolCache();
  revalidatePath('/[locale]/platform/schools', 'page');
  return updated;
}

export async function getUserSchools() {
  const session = await requireAuth();
  const activeId = await getActiveSchoolId();

  // Jika SUPER_ADMIN, bisa mengakses semua sekolah aktif
  if (session.user.role === 'SUPER_ADMIN') {
    const allSchools = await db.school.findMany({
      where: { isActive: true },
      select: { id: true, name: true, code: true },
      orderBy: { createdAt: 'asc' },
    });
    return {
      currentSchoolId: activeId || allSchools[0]?.id || null,
      schools: allSchools,
      canSwitch: allSchools.length > 1,
      isSuperAdmin: true,
    };
  }

  // Cari sekolah dari user.schoolId dan user.assignedSchools
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      schoolId: true,
      school: { select: { id: true, name: true, code: true } },
      assignedSchools: {
        include: {
          school: { select: { id: true, name: true, code: true } },
        },
      },
    },
  });

  const schoolsMap = new Map<string, { id: string; name: string; code: string }>();

  if (user?.school) {
    schoolsMap.set(user.school.id, user.school);
  }

  user?.assignedSchools.forEach((as) => {
    if (as.school) {
      schoolsMap.set(as.school.id, as.school);
    }
  });

  const schools = Array.from(schoolsMap.values());

  return {
    currentSchoolId: activeId || schools[0]?.id || null,
    schools,
    canSwitch: schools.length > 1,
    isSuperAdmin: false,
  };
}

export async function switchActiveSchool(schoolId: string) {
  const session = await requireAuth();
  const targetSchool = await db.school.findUnique({
    where: { id: schoolId, isActive: true },
    select: { id: true, name: true, code: true },
  });
  if (!targetSchool) throw new Error('Sekolah tidak tersedia');

  // Validasi hak akses & persistensi data sekolah aktif
  if (session.user.role === 'SUPER_ADMIN') {
    await db.user.update({
      where: { id: session.user.id },
      data: { schoolId: targetSchool.id },
    });
  } else {
    const isPrimary = session.user.homeSchoolId === schoolId;
    const hasAssignment = await db.userSchool.findUnique({
      where: {
        userId_schoolId: {
          userId: session.user.id,
          schoolId,
        },
      },
    });

    if (!isPrimary && !hasAssignment) {
      throw new Error('Anda tidak memiliki akses ke sekolah ini');
    }
  }

  let isHttps = false;
  try {
    const headerList = await headers();
    const proto = headerList.get('x-forwarded-proto') || '';
    const referer = headerList.get('referer') || '';
    isHttps = proto === 'https' || referer.startsWith('https://');
  } catch {}

  const cookieStore = await cookies();
  cookieStore.set('active_school_id', schoolId, {
    path: '/',
    maxAge: 30 * 24 * 60 * 60, // 30 hari
    sameSite: 'lax',
    httpOnly: false,
    secure: isHttps,
  });

  revalidatePath('/[locale]/admin', 'layout');
  revalidatePath('/[locale]/admin/dashboard', 'page');
  revalidatePath('/id/admin', 'layout');
  revalidatePath('/en/admin', 'layout');
  revalidatePath('/id/admin/dashboard', 'page');
  revalidatePath('/en/admin/dashboard', 'page');
  revalidatePath('/', 'layout');

  return { success: true, schoolId };
}

export async function getActiveSchoolDetail() {
  const activeId = await getActiveSchoolId();
  if (!activeId) return null;

  return db.school.findUnique({
    where: { id: activeId },
    select: {
      id: true,
      name: true,
      code: true,
      address: true,
      email: true,
      phone: true,
    },
  });
}

export async function getAllActiveSchools() {
  await requireAuth();
  return db.school.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      code: true,
    },
    orderBy: { createdAt: 'asc' },
  });
}

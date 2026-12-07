import 'server-only';
import { cache } from 'react';
import { hashSync, compareSync } from 'bcryptjs';
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import type { Role } from '@prisma/client';
import { cookies, headers } from 'next/headers';
import { db } from '@/lib/db';
import { getIndukSchool } from '@/lib/school';

export function hashPassword(password: string): string {
  return hashSync(password, 12);
}

export function verifyPassword(password: string, hash: string): boolean {
  return compareSync(password, hash);
}

const resolveServerSession = cache(async (allowPasswordChange: boolean) => {
  const session = await auth();
  if (!session?.user) return null;
  const account = await db.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true, name: true, email: true, role: true, schoolId: true, isActive: true,
      mustChangePassword: true, sessionVersion: true, locale: true, tourCompletedAt: true,
      school: { select: { id: true, isActive: true } },
      assignedSchools: { select: { schoolId: true } },
    },
  });
  if (!account?.isActive || session.user.sessionVersion !== account.sessionVersion) return null;
  if (account.mustChangePassword && !allowPasswordChange) return null;
  let requestedSchool: string | undefined;
  try {
    requestedSchool = (await cookies()).get('active_school_id')?.value;
  } catch {}

  if (!requestedSchool) {
    try {
      const headerList = await headers();
      const referer = headerList.get('referer') || '';
      const xUrl = headerList.get('x-url') || '';
      const urlToParse = xUrl || referer;
      if (urlToParse.includes('schoolId=')) {
        const parsed = new URL(urlToParse, 'http://localhost');
        const paramSchoolId = parsed.searchParams.get('schoolId');
        if (paramSchoolId) {
          requestedSchool = paramSchoolId;
        }
      }
    } catch {}
  }
  const assignedSchoolIds = account.assignedSchools.map((assignment) => assignment.schoolId);
  const allowed = [account.schoolId, ...assignedSchoolIds].filter((id): id is string => Boolean(id));
  let schoolId: string | null = account.schoolId ?? assignedSchoolIds[0] ?? null;
  let schoolVerifiedActive =
    Boolean(schoolId && account.school && account.school.id === schoolId && account.school.isActive);

  if (requestedSchool && requestedSchool !== schoolId && (account.role === 'SUPER_ADMIN' || allowed.includes(requestedSchool))) {
    const requestedValid = await db.school.findUnique({ where: { id: requestedSchool, isActive: true }, select: { id: true } });
    if (requestedValid) {
      schoolId = requestedSchool;
      schoolVerifiedActive = true;
    }
  }
  if (!schoolId && account.role === 'SUPER_ADMIN') {
    schoolId = (await getIndukSchool({ id: true }))?.id ?? null;
    schoolVerifiedActive = Boolean(schoolId);
  }
  if (!schoolId && account.role !== 'SUPER_ADMIN') return null;
  if (schoolId && !schoolVerifiedActive && !await db.school.findUnique({ where: { id: schoolId, isActive: true }, select: { id: true } })) {
    return null;
  }
  return { ...session, user: {
    ...session.user, id: account.id, name: account.name, email: account.email,
    role: account.role, schoolId, homeSchoolId: account.schoolId, assignedSchoolIds,
    mustChangePassword: account.mustChangePassword, sessionVersion: account.sessionVersion, locale: account.locale,
    tourCompleted: Boolean(account.tourCompletedAt),
  } };
});

export async function getServerSession(options: { allowPasswordChange?: boolean } = {}) {
  return resolveServerSession(Boolean(options.allowPasswordChange));
}

export async function getActiveSchoolId(): Promise<string | null> {
  return (await getServerSession())?.user.schoolId ?? null;
}

export async function requireAuth(options: { allowPasswordChange?: boolean } = {}) {
  const session = await getServerSession({ allowPasswordChange: true });
  if (!session) redirect('/login');
  if (session.user.mustChangePassword && !options.allowPasswordChange) {
    redirect(`/${session.user.locale || 'id'}/change-password`);
  }
  return session;
}

export async function requireRole(...roles: Role[]) {
  const session = await requireAuth();
  if (!roles.includes(session.user.role)) {
    throw new Error('Akses ditolak: Peran tidak diizinkan');
  }
  return session;
}

export async function requireSchool() {
  const session = await requireAuth();
  if (!session.user.schoolId) {
    throw new Error('Sekolah tidak ditemukan');
  }
  return { ...session, schoolId: session.user.schoolId };
}

'use server';

import { db } from '@/lib/db';
import { requireSchool, requireRole, hashPassword } from '@/lib/auth-utils';
import { hash } from 'bcryptjs';
import { resolveInitialPassword } from '@/lib/password-policy';
import { isMultiSchoolUser } from '@/lib/user-scope';
import { recordAuditLog } from '@/lib/audit-log';
import { Role } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { safeAction } from '@/lib/action-result';

const userSelect = {
  id: true, name: true, email: true, role: true, nis: true, nip: true, avatar: true,
  isActive: true, schoolId: true, createdAt: true, lastLoginAt: true, lockedUntil: true,
  failedLoginAttempts: true, lockoutCount: true,
  school: { select: { id: true, name: true, code: true } },
  assignedSchools: { select: { id: true, schoolId: true, school: { select: { id: true, name: true, code: true } } } },
} satisfies Prisma.UserSelect;

export async function getUsersInSchool(role?: Role) {
  await requireRole('ADMIN', 'SUPER_ADMIN');
  const session = await requireSchool();
  return db.user.findMany({
    where: {
      OR: [
        { schoolId: session.schoolId },
        { assignedSchools: { some: { schoolId: session.schoolId } } },
      ],
      ...(role && { role }),
    },
    select: userSelect,
    orderBy: { createdAt: 'desc' },
  });
}

export async function createUser(data: {
  name: string;
  email: string;
  role: Role;
  nis?: string;
  nip?: string;
  assignedSchoolIds?: string[];
}) {
  const session = await requireRole('ADMIN', 'SUPER_ADMIN');
  const schoolId = session.user.schoolId;
  if (!schoolId) throw new Error('No school selected');
  if (session.user.role !== 'SUPER_ADMIN' && data.assignedSchoolIds?.some((id) => id !== schoolId)) {
    throw new Error('Akses ditolak: Hanya Super Admin dapat menetapkan sekolah');
  }

  if (data.name && /[\r\n\t]/.test(data.name)) {
    throw new Error('Nama pengguna tidak boleh mengandung karakter baris baru atau tab');
  }

  // Cegah eskalasi wewenang: Admin sekolah dilarang membuat Super Admin
  if (session.user.role !== 'SUPER_ADMIN' && data.role === Role.SUPER_ADMIN) {
    throw new Error('Akses ditolak: Admin sekolah tidak dapat membuat akun dengan peran Super Admin.');
  }

  const { password: initialPassword, generated } = resolveInitialPassword(data.role, data.nis || data.nip);
  const passwordHash = hashPassword(initialPassword);

  const user = await db.user.create({
    data: {
      name: data.name,
      email: data.email,
      role: data.role,
      nis: data.nis || null,
      nip: data.nip || null,
      passwordHash,
      mustChangePassword: true,
      schoolId,
      isActive: true,
    },
    select: userSelect,
  });

  // Hubungkan ke sekolah yang dipilih atau default ke schoolId saat ini
  const targetSchoolIds = data.assignedSchoolIds && data.assignedSchoolIds.length > 0
    ? Array.from(new Set([...data.assignedSchoolIds, schoolId]))
    : [schoolId];

  for (const sId of targetSchoolIds) {
    await db.userSchool.upsert({
      where: { userId_schoolId: { userId: user.id, schoolId: sId } },
      update: {},
      create: { userId: user.id, schoolId: sId },
    });
  }

  revalidatePath('/[locale]/admin/users', 'page');
  return { ...user, temporaryPassword: generated ? initialPassword : undefined };
}

function normalizeImportRole(rawRole?: string): Role {
  const normalized = String(rawRole || 'STUDENT').trim().toUpperCase().replace(/\s+/g, '_');
  switch (normalized) {
    case 'STUDENT':
    case 'SISWA':
    case 'MURID':
    case 'PESERTA_DIDIK':
      return Role.STUDENT;
    case 'TEACHER':
    case 'GURU':
    case 'PENGAJAR':
      return Role.TEACHER;
    case 'COUNSELOR':
    case 'GURU_BK':
    case 'BK':
    case 'KONSELOR':
      return Role.COUNSELOR;
    case 'SUPERVISOR':
    case 'PENGAWAS':
    case 'KEPALA_SEKOLAH':
    case 'KEPSEK':
      return Role.SUPERVISOR;
    case 'ADMIN':
    case 'ADMIN_SEKOLAH':
    case 'ADMINISTRATOR':
      return Role.ADMIN;
    case 'SUPER_ADMIN':
    case 'SUPERADMIN':
      return Role.SUPER_ADMIN;
    default:
      throw new Error(
        `Peran "${rawRole}" tidak valid. Gunakan STUDENT/SISWA, TEACHER/GURU, SUPERVISOR/PENGAWAS, atau ADMIN.`
      );
  }
}

export async function bulkImportUsers(
  usersList: {
    name: string;
    email: string;
    role: Role | string;
    nis?: string;
    nip?: string;
    className?: string;
    cohortName?: string;
  }[]
) {
  const session = await requireRole('ADMIN', 'SUPER_ADMIN');
  const schoolId = session.user.schoolId;
  if (!schoolId) throw new Error('No school selected');

  // Preload existing cohorts for this school to avoid redundant queries
  const existingCohorts = await db.cohort.findMany({
    where: { schoolId },
    select: { id: true, name: true },
  });
  const cohortCache = new Map<string, string>(); // lowercase name -> cohort id
  existingCohorts.forEach((c) => cohortCache.set(c.name.trim().toLowerCase(), c.id));

  let successCount = 0;
  let cohortAssignedCount = 0;
  const generatedCredentials: { email: string; password: string }[] = [];
  const createdCredentials: { name: string; email: string; role: Role; password: string }[] = [];

  for (const item of usersList) {
    if (!item.email || !item.name) continue;
    if (/[\r\n\t]/.test(item.name)) {
      item.name = item.name.replace(/[\r\n\t]+/g, ' ').trim();
    }
    const normalizedRole = normalizeImportRole(item.role);
    const existingUser = await db.user.findUnique({ where: { email: item.email.trim().toLowerCase() } });
    if (existingUser && (existingUser.role === 'SUPER_ADMIN' || existingUser.schoolId !== schoolId)) {
      throw new Error(`Gagal mengimpor: Email ${item.email} sudah terdaftar`);
    }
    if (session.user.role !== 'SUPER_ADMIN' && normalizedRole === Role.SUPER_ADMIN) {
      throw new Error('Akses ditolak: Peran Super Admin tidak dapat diimpor');
    }
  }

  for (const item of usersList) {
    if (!item.email || !item.name) continue;

    const normalizedRole = normalizeImportRole(item.role);
    const targetRole =
      session.user.role !== 'SUPER_ADMIN' && normalizedRole === Role.SUPER_ADMIN
        ? Role.STUDENT
        : normalizedRole;

    const { password: initialPassword, generated } = resolveInitialPassword(targetRole, item.nis || item.nip);

    const existingNow = await db.user.findUnique({ where: { email: item.email.trim().toLowerCase() } });
    if (existingNow && (existingNow.schoolId !== schoolId || existingNow.role === 'SUPER_ADMIN' || existingNow.role !== targetRole)) {
      throw new Error(`Gagal mengimpor: Email ${item.email} sudah terdaftar atau peran tidak sesuai`);
    }
    const user = existingNow ? await db.user.update({
      where: { id: existingNow.id, schoolId, role: { not: 'SUPER_ADMIN' } },
      data: { name: item.name, nis: item.nis || null, nip: item.nip || null },
    }) : await db.user.create({
      data: {
        name: item.name,
        email: item.email.trim().toLowerCase(),
        role: targetRole,
        nis: item.nis || null,
        nip: item.nip || null,
        passwordHash: await hash(initialPassword, 10),
        mustChangePassword: true,
        schoolId,
        isActive: true,
      },
    });
    successCount++;
    if (!existingNow) {
      createdCredentials.push({ name: user.name, email: user.email, role: user.role, password: initialPassword });
      if (generated) generatedCredentials.push({ email: user.email, password: initialPassword });
    }

    // Process cohort / class assignment if provided and user is a student
    const targetCohortName = (item.className || item.cohortName || '').trim();
    if (targetCohortName && user.role === Role.STUDENT) {
      const lowerName = targetCohortName.toLowerCase();
      let cohortId = cohortCache.get(lowerName);

      if (!cohortId) {
        // Create new cohort automatically
        const newCohort = await db.cohort.create({
          data: {
            name: targetCohortName,
            schoolId,
            isActive: true,
          },
        });
        cohortId = newCohort.id;
        cohortCache.set(lowerName, cohortId);
      }

      // Assign student to cohort
      await db.cohortMember.upsert({
        where: {
          cohortId_userId: {
            cohortId,
            userId: user.id,
          },
        },
        create: {
          cohortId,
          userId: user.id,
        },
        update: {},
      });
      cohortAssignedCount++;
    }
  }

  revalidatePath('/[locale]/admin/users', 'page');
  revalidatePath('/[locale]/admin/cohorts', 'page');
  return { success: true, count: successCount, cohortAssignedCount, generatedCredentials, createdCredentials };
}

export async function toggleUserActive(userId: string) {
  const session = await requireRole('ADMIN', 'SUPER_ADMIN');
  const schoolId = session.user.schoolId;
  if (!schoolId) throw new Error('No school selected');

  const user = await db.user.findUnique({ where: { id: userId, schoolId } });
  if (!user) throw new Error('User not found');

  if (session.user.role !== 'SUPER_ADMIN' && user.role === Role.SUPER_ADMIN) {
    throw new Error('Akses ditolak: Admin sekolah tidak dapat mengubah status akun Super Admin.');
  }

  const updated = await db.user.update({
    where: { id: userId },
    data: { isActive: !user.isActive, sessionVersion: { increment: 1 } },
    select: userSelect,
  });

  await recordAuditLog({
    action: 'USER_STATUS_TOGGLE',
    userId: user.id,
    userEmail: user.email,
    details: `User status changed to ${!user.isActive ? 'ACTIVE' : 'INACTIVE'} by admin (${session.user.email})`,
  });

  revalidatePath('/[locale]/admin/users', 'page');
  return updated;
}

export async function resetUserPassword(userId: string) {
  const session = await requireRole('ADMIN', 'SUPER_ADMIN');
  const schoolId = session.user.schoolId;
  if (!schoolId) throw new Error('No school selected');

  const user = await db.user.findUnique({
    where: { id: userId, schoolId },
    include: { assignedSchools: { select: { schoolId: true } } },
  });
  if (!user) throw new Error('User not found');

  if (session.user.role !== 'SUPER_ADMIN' && user.role === Role.SUPER_ADMIN) {
    throw new Error('Akses ditolak: Admin sekolah tidak dapat mereset kata sandi akun Super Admin.');
  }
  if (session.user.role !== 'SUPER_ADMIN' && isMultiSchoolUser(user)) {
    throw new Error('Akses ditolak: Pengguna terdaftar di lebih dari satu sekolah, reset kata sandi memerlukan Super Admin.');
  }

  const { password: defaultPwd, generated } = resolveInitialPassword(user.role, user.nis || user.nip);
  const passwordHash = hashPassword(defaultPwd);

  const updated = await db.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      mustChangePassword: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      sessionVersion: { increment: 1 },
    },
    select: userSelect,
  });

  await recordAuditLog({
    action: 'USER_PASSWORD_RESET',
    userId: user.id,
    userEmail: user.email,
    details: `Password reset by admin (${session.user.email}) for user ${user.email} (${user.id})`,
  });

  revalidatePath('/[locale]/admin/users', 'page');
  return { ...updated, temporaryPassword: generated ? defaultPwd : undefined };
}

export async function updateUser(
  userId: string,
  data: {
    name: string;
    email: string;
    role: Role;
    nis?: string | null;
    nip?: string | null;
    isActive?: boolean;
    assignedSchoolIds?: string[];
  }
) {
  const session = await requireRole('ADMIN', 'SUPER_ADMIN');
  const schoolId = session.user.schoolId;
  if (!schoolId) throw new Error('No school selected');

  const user = await db.user.findUnique({
    where: { id: userId },
    include: { assignedSchools: true },
  });
  if (!user) throw new Error('Pengguna tidak ditemukan');

  if (data.name && /[\r\n\t]/.test(data.name)) {
    throw new Error('Nama pengguna tidak boleh mengandung karakter baris baru atau tab');
  }

  if (session.user.role !== 'SUPER_ADMIN' && data.assignedSchoolIds !== undefined) {
    const before = user.assignedSchools.map((assignment) => assignment.schoolId).sort();
    const after = [...new Set(data.assignedSchoolIds)].sort();
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      throw new Error('Akses ditolak: Hanya Super Admin dapat mengubah assignment sekolah');
    }
  }

  if (session.user.role !== 'SUPER_ADMIN') {
    // Cegah eskalasi wewenang: Admin sekolah dilarang mengubah role menjadi atau dari Super Admin
    if (data.role === Role.SUPER_ADMIN || user.role === Role.SUPER_ADMIN) {
      throw new Error('Akses ditolak: Admin sekolah tidak dapat mengubah pengguna dengan peran Super Admin.');
    }
    if (user.schoolId !== schoolId) throw new Error('Akses ditolak: Perubahan akun utama sekolah lain memerlukan Super Admin');
    if (data.role !== user.role && isMultiSchoolUser(user)) {
      throw new Error('Akses ditolak: Pengguna terdaftar di lebih dari satu sekolah, perubahan peran memerlukan Super Admin.');
    }
  }

  if (data.email !== user.email) {
    const existing = await db.user.findUnique({ where: { email: data.email } });
    if (existing && existing.id !== userId) {
      throw new Error('Email sudah digunakan oleh pengguna lain');
    }
  }

  const isTeachingRole = (r: Role) => r === Role.TEACHER || r === Role.COUNSELOR;
  if (data.role !== user.role && isTeachingRole(user.role) && !isTeachingRole(data.role)) {
    const teachingCoursesCount = await db.course.count({
      where: { teacherId: userId },
    });
    if (teachingCoursesCount > 0) {
      throw new Error(
        `Akses ditolak: Pengguna masih menjadi guru pengampu di ${teachingCoursesCount} kelas. Silakan alihkan guru pengampu terlebih dahulu sebelum mengubah peran.`
      );
    }
  }

  if (data.assignedSchoolIds !== undefined) {
    const currentAssigned = user.assignedSchools.map((s) => s.schoolId);
    const removedSchools = currentAssigned.filter((sId) => !data.assignedSchoolIds!.includes(sId));
    if (removedSchools.length > 0) {
      const coursesInRemoved = await db.course.count({
        where: {
          teacherId: userId,
          schoolId: { in: removedSchools },
        },
      });
      if (coursesInRemoved > 0) {
        throw new Error(
          `Akses ditolak: Pengguna masih menjadi guru pengampu di ${coursesInRemoved} kelas pada sekolah yang akan dicabut penugasannya. Silakan alihkan guru pengampu terlebih dahulu.`
        );
      }
    }
  }

  const updated = await db.user.update({
    where: { id: userId },
    data: {
      name: data.name,
      email: data.email,
      role: data.role,
      nis: data.nis !== undefined ? (data.nis || null) : user.nis,
      nip: data.nip !== undefined ? (data.nip || null) : user.nip,
      ...(data.isActive !== undefined && { isActive: data.isActive }),
      ...(data.role !== user.role || (data.isActive !== undefined && data.isActive !== user.isActive) || (data.assignedSchoolIds !== undefined && session.user.role === 'SUPER_ADMIN') ? { sessionVersion: { increment: 1 } } : {}),
    },
    select: userSelect,
  });

  if (data.assignedSchoolIds && session.user.role === 'SUPER_ADMIN') {
    await db.userSchool.deleteMany({
      where: {
        userId,
        schoolId: { notIn: data.assignedSchoolIds },
      },
    });

    for (const sId of data.assignedSchoolIds) {
      await db.userSchool.upsert({
        where: { userId_schoolId: { userId, schoolId: sId } },
        update: {},
        create: { userId, schoolId: sId },
      });
    }
  }

  revalidatePath('/[locale]/admin/users', 'page');
  return updated;
}

export async function deleteUser(userId: string, hardDelete = false) {
  try {
    const session = await requireRole('ADMIN', 'SUPER_ADMIN');
    const schoolId = session.user.schoolId;
    if (!schoolId && session.user.role !== 'SUPER_ADMIN') {
      return { success: false, error: 'Tidak ada sekolah aktif yang dipilih.' };
    }

    const user = await db.user.findFirst({
      where: {
        id: userId,
        ...(session.user.role !== 'SUPER_ADMIN' ? { schoolId: schoolId || undefined } : {}),
      },
    });
    if (!user) {
      return { success: false, error: 'Pengguna tidak ditemukan.' };
    }

    if (user.id === session.user.id) {
      return { success: false, error: 'Anda tidak dapat menghapus akun Anda sendiri.' };
    }

    if (session.user.role !== 'SUPER_ADMIN' && user.role === Role.SUPER_ADMIN) {
      return { success: false, error: 'Akses ditolak: Admin sekolah tidak dapat menghapus akun Super Admin.' };
    }

    if (hardDelete) {
      // 1. Validasi: Jangan izinkan hapus jika pengguna masih menjadi guru pengampu kelas
      const teachingCoursesCount = await db.course.count({
        where: { teacherId: userId },
      });
      if (teachingCoursesCount > 0) {
        return {
          success: false,
          error: `Pengguna tidak dapat dihapus permanen karena masih tercatat sebagai guru pengampu di ${teachingCoursesCount} kelas. Silakan ubah guru pengampu kelas tersebut terlebih dahulu.`,
        };
      }

      // 2. Transaksi cascade delete menyeluruh untuk seluruh data akademik pengguna
      await db.$transaction(async (tx) => {
        // a. Hapus pesan langsung yang dikirim oleh pengguna
        await tx.directMessage.deleteMany({ where: { senderId: userId } });

        // b. Hapus data kuis, tugas, dan nilai siswa
        await tx.quizAnswer.deleteMany({ where: { attempt: { userId } } });
        await tx.quizAttempt.deleteMany({ where: { userId } });
        await tx.assignmentSubmission.deleteMany({ where: { userId } });
        await tx.grade.deleteMany({ where: { userId } });

        // c. Hapus pengajuan kelas & penugasan multi-sekolah
        await tx.courseRequest.deleteMany({ where: { requesterId: userId } });
        await tx.userSchool.deleteMany({ where: { userId } });

        // d. Hapus record pengguna (akan meng-cascade relasi lain seperti membership, progress, dll.)
        await tx.user.delete({ where: { id: userId } });
      });

      await recordAuditLog({
        action: 'USER_DELETED',
        userId: user.id,
        userEmail: user.email,
        details: `User hard-deleted (permanently purged) by admin (${session.user.email})`,
      });

      revalidatePath('/[locale]/admin/users', 'page');
      revalidatePath('/[locale]/platform/users', 'page');
      return { success: true, mode: 'deleted' as const };
    } else {
      await db.user.update({
        where: { id: userId },
        data: { isActive: false, sessionVersion: { increment: 1 } },
      });

      await recordAuditLog({
        action: 'USER_DELETED',
        userId: user.id,
        userEmail: user.email,
        details: `User soft-deleted (deactivated) by admin (${session.user.email})`,
      });

      revalidatePath('/[locale]/admin/users', 'page');
      revalidatePath('/[locale]/platform/users', 'page');
      return { success: true, mode: 'deactivated' as const };
    }
  } catch (err: any) {
    console.error('deleteUser error:', err);
    return { success: false, error: err?.message || 'Gagal menghapus pengguna.' };
  }
}

export async function createUserSafe(data: Parameters<typeof createUser>[0]) {
  return safeAction(() => createUser(data), 'Gagal menambahkan pengguna.');
}

export async function updateUserSafe(
  userId: string,
  data: Parameters<typeof updateUser>[1]
) {
  return safeAction(() => updateUser(userId, data), 'Gagal memperbarui data pengguna.');
}

export async function bulkImportUsersSafe(usersList: Parameters<typeof bulkImportUsers>[0]) {
  return safeAction(() => bulkImportUsers(usersList), 'Gagal mengimpor pengguna.');
}

export async function toggleUserActiveSafe(userId: string) {
  return safeAction(() => toggleUserActive(userId), 'Gagal mengubah status pengguna.');
}

export async function resetUserPasswordSafe(userId: string) {
  return safeAction(() => resetUserPassword(userId), 'Gagal mereset kata sandi pengguna.');
}

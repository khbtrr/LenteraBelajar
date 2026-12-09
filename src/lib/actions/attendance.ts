'use server';

import { db } from '@/lib/db';
import { requireAuth, requireRole } from '@/lib/auth-utils';
import { revalidatePath } from 'next/cache';
import { AttendanceStatus } from '@prisma/client';
import { awardXp } from '@/lib/gamification';
import { checkSharedRateLimit } from '@/lib/shared-rate-limit';
import { assertCourseAccess } from '@/lib/access';

export interface AttendanceSessionItem {
  id: string;
  courseId: string;
  moduleId: string | null;
  moduleTitle?: string | null;
  title: string;
  date: Date;
  startTime: Date | null;
  endTime: Date | null;
  token: string | null;
  allowSelfCheckin: boolean;
  isOpen: boolean;
  createdAt: Date;
  counts: {
    total: number;
    present: number;
    sick: number;
    permission: number;
    absent: number;
  };
}

async function assertCourseAttendanceAccess(courseId: string, readOnly = false) {
  const session = readOnly ? (await assertCourseAccess(courseId, 'roster')).session : await requireRole('TEACHER', 'ADMIN', 'SUPER_ADMIN');

  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      enrollments: {
        include: {
          user: {
            select: { id: true, name: true, email: true, nis: true },
          },
        },
      },
      attendanceSessions: {
        orderBy: { date: 'asc' },
        include: {
          records: true,
        },
      },
    },
  });

  if (!course) throw new Error('Kursus tidak ditemukan');

  if (session.user.role === 'SUPER_ADMIN') {
    return { session, course };
  }

  if (session.user.role === 'ADMIN' || (readOnly && session.user.role === 'SUPERVISOR')) {
    if (course.schoolId !== session.user.schoolId) {
      throw new Error('Akses ditolak: Kelas tidak berada dalam sekolah Anda');
    }
    return { session, course };
  }

  // TEACHER
  if (course.teacherId !== session.user.id) {
    throw new Error('Akses ditolak: Anda bukan pengajar untuk kelas ini');
  }

  return { session, course };
}

async function assertAttendanceSessionAccess(sessionId: string) {
  const session = await requireRole('TEACHER', 'COUNSELOR', 'ADMIN', 'SUPER_ADMIN');

  const attSession = await db.attendanceSession.findUnique({
    where: { id: sessionId },
    include: {
      course: true,
    },
  });

  if (!attSession) throw new Error('Sesi presensi tidak ditemukan');

  if (session.user.role === 'SUPER_ADMIN') {
    return { session, attSession };
  }

  if (session.user.role === 'ADMIN') {
    if (attSession.course.schoolId !== session.user.schoolId) {
      throw new Error('Akses ditolak: Kelas tidak berada dalam sekolah Anda');
    }
    return { session, attSession };
  }

  // TEACHER
  if (attSession.course.teacherId !== session.user.id) {
    throw new Error('Akses ditolak: Anda bukan pengajar untuk kelas ini');
  }

  return { session, attSession };
}

async function assertAttendanceRecordAccess(recordId: string) {
  const session = await requireRole('TEACHER', 'COUNSELOR', 'ADMIN', 'SUPER_ADMIN');

  const record = await db.attendanceRecord.findUnique({
    where: { id: recordId },
    include: {
      session: {
        include: {
          course: true,
        },
      },
    },
  });

  if (!record) throw new Error('Data presensi tidak ditemukan');

  if (session.user.role === 'SUPER_ADMIN') {
    return { session, record };
  }

  if (session.user.role === 'ADMIN') {
    if (record.session.course.schoolId !== session.user.schoolId) {
      throw new Error('Akses ditolak: Kelas tidak berada dalam sekolah Anda');
    }
    return { session, record };
  }

  // TEACHER
  if (record.session.course.teacherId !== session.user.id) {
    throw new Error('Akses ditolak: Anda bukan pengajar untuk kelas ini');
  }

  return { session, record };
}

export async function createAttendanceSession(data: {
  courseId: string;
  moduleId?: string;
  title: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  allowSelfCheckin?: boolean;
  token?: string;
}) {
  const { course } = await assertCourseAttendanceAccess(data.courseId);

  // Generate 6 digit token if not provided
  const generatedToken =
    data.token && data.token.trim().length > 0
      ? data.token.trim().toUpperCase()
      : Math.floor(100000 + Math.random() * 900000).toString();

  const sessionDate = data.date ? new Date(data.date) : new Date();

  const newSession = await db.attendanceSession.create({
    data: {
      courseId: data.courseId,
      moduleId: data.moduleId || null,
      title: data.title,
      date: sessionDate,
      startTime: data.startTime ? new Date(data.startTime) : null,
      endTime: data.endTime ? new Date(data.endTime) : null,
      token: generatedToken,
      allowSelfCheckin: data.allowSelfCheckin ?? true,
      isOpen: true,
      records: {
        create: course.enrollments.map((enr) => ({
          userId: enr.userId,
          status: AttendanceStatus.ABSENT,
        })),
      },
    },
  });

  revalidatePath(`/teacher/course/${data.courseId}/attendance`);
  revalidatePath(`/student/course/${data.courseId}/attendance`);

  return newSession;
}

export async function toggleAttendanceSession(sessionId: string, isOpen: boolean) {
  const { attSession } = await assertAttendanceSessionAccess(sessionId);

  const updated = await db.attendanceSession.update({
    where: { id: sessionId },
    data: { isOpen },
  });

  revalidatePath(`/teacher/course/${attSession.courseId}/attendance`);
  revalidatePath(`/student/course/${attSession.courseId}/attendance`);
  return updated;
}

export async function deleteAttendanceSession(sessionId: string) {
  const { attSession } = await assertAttendanceSessionAccess(sessionId);

  // Delete records first, then session
  await db.attendanceRecord.deleteMany({
    where: { sessionId },
  });

  const session = await db.attendanceSession.delete({
    where: { id: sessionId },
  });

  revalidatePath(`/teacher/course/${session.courseId}/attendance`);
  revalidatePath(`/student/course/${session.courseId}/attendance`);
  return session;
}

export async function updateAttendanceRecord(
  recordId: string,
  status: AttendanceStatus,
  notes?: string,
  sessionId?: string
) {
  if (recordId.startsWith('temp-')) {
    if (!sessionId) throw new Error('Sesi presensi wajib diisi');
    const { attSession } = await assertAttendanceSessionAccess(sessionId);
    const userId = recordId.slice(5);
    if (!await db.enrollment.findUnique({ where: { courseId_userId: { courseId: attSession.courseId, userId } } })) throw new Error('Siswa tidak terdaftar di sesi ini');
    return db.attendanceRecord.upsert({ where: { sessionId_userId: { sessionId, userId } },
      create: { sessionId, userId, status, notes, checkInAt: status === AttendanceStatus.PRESENT ? new Date() : null },
      update: { status, notes, checkInAt: status === AttendanceStatus.PRESENT ? new Date() : null },
      include: { session: { select: { courseId: true } } },
    });
  }
  const { record } = await assertAttendanceRecordAccess(recordId);

  const updated = await db.attendanceRecord.update({
    where: { id: recordId },
    data: {
      status,
      notes: notes !== undefined ? notes : undefined,
      checkInAt: status === AttendanceStatus.PRESENT ? new Date() : null,
    },
    include: {
      session: { select: { courseId: true } },
    },
  });

  revalidatePath(`/teacher/course/${updated.session.courseId}/attendance`);
  return updated;
}

export async function bulkUpdateAttendanceRecords(
  sessionId: string,
  updates: Array<{ recordId: string; status: AttendanceStatus; notes?: string }>
) {
  const { attSession } = await assertAttendanceSessionAccess(sessionId);
  const recordCount = await db.attendanceRecord.count({ where: { sessionId, id: { in: [...new Set(updates.map((item) => item.recordId))] } } });
  if (recordCount !== new Set(updates.map((item) => item.recordId)).size) {
    throw new Error('Akses ditolak: Data presensi bukan bagian sesi ini');
  }

  await db.$transaction(
    updates.map((item) =>
      db.attendanceRecord.update({
        where: { id: item.recordId, sessionId },
        data: {
          status: item.status,
          notes: item.notes,
          checkInAt: item.status === AttendanceStatus.PRESENT ? new Date() : null,
        },
      })
    )
  );

  revalidatePath(`/teacher/course/${attSession.courseId}/attendance`);

  return { success: true };
}

export async function studentCheckIn(sessionId: string, token: string) {
  const userSession = await requireAuth();
  const userId = userSession.user.id;

  // Rate limit: max 5 check-in attempts per minute per user to prevent token brute-forcing
  const rateLimit = await checkSharedRateLimit(`attendance-checkin:${userId}`, 5, 60 * 1000);
  if (!rateLimit.success) {
    return {
      success: false,
      error: `Terlalu banyak percobaan check-in. Harap tunggu ${rateLimit.resetInSeconds} detik.`,
    };
  }

  const attendanceSession = await db.attendanceSession.findUnique({
    where: { id: sessionId },
    include: {
      course: {
        include: {
          enrollments: { where: { userId } },
        },
      },
    },
  });

  if (!attendanceSession) {
    return { success: false, error: 'Sesi presensi tidak ditemukan.' };
  }

  if (!attendanceSession.isOpen) {
    return { success: false, error: 'Sesi presensi telah ditutup oleh guru.' };
  }

  if (!attendanceSession.allowSelfCheckin) {
    return { success: false, error: 'Check-in mandiri tidak diizinkan untuk sesi ini.' };
  }

  if (attendanceSession.course.enrollments.length === 0) {
    return { success: false, error: 'Anda tidak terdaftar dalam mata pelajaran ini.' };
  }

  if (attendanceSession.token && attendanceSession.token.toUpperCase() !== token.trim().toUpperCase()) {
    return { success: false, error: 'Kode token presensi tidak sesuai.' };
  }

  if (attendanceSession.startTime && new Date() < attendanceSession.startTime) {
    return { success: false, error: 'Sesi presensi belum dimulai.' };
  }
  // Check end time if defined
  if (attendanceSession.endTime && new Date() > new Date(attendanceSession.endTime)) {
    return { success: false, error: 'Batas waktu sesi presensi telah berakhir.' };
  }

  const existingRecord = await db.attendanceRecord.findUnique({
    where: {
      sessionId_userId: {
        sessionId,
        userId,
      },
    },
  });

  const wasAlreadyPresent = existingRecord?.status === AttendanceStatus.PRESENT;

  // Upsert attendance record
  await db.attendanceRecord.upsert({
    where: {
      sessionId_userId: {
        sessionId,
        userId,
      },
    },
    update: {
      status: AttendanceStatus.PRESENT,
      checkInAt: new Date(),
    },
    create: {
      sessionId,
      userId,
      status: AttendanceStatus.PRESENT,
      checkInAt: new Date(),
    },
  });

  if (!wasAlreadyPresent) {
    try {
      await awardXp(
        userId,
        15,
        `Melakukan presensi mandiri: ${attendanceSession.title}`,
        'ATTENDANCE',
        attendanceSession.courseId,
        `ATTENDANCE:${sessionId}:${userId}`
      );
    } catch (xpErr) {
      console.error('Failed to award XP for attendance check-in:', xpErr);
    }
  }

  revalidatePath(`/student/course/${attendanceSession.courseId}/attendance`);
  revalidatePath(`/teacher/course/${attendanceSession.courseId}/attendance`);

  return { success: true };
}

export async function getCourseAttendanceSessions(courseId: string): Promise<AttendanceSessionItem[]> {
  const session = await requireAuth();

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      teacherId: true,
      schoolId: true,
      enrollments: {
        where: { userId: session.user.id },
        select: { id: true },
      },
    },
  });

  if (!course) throw new Error('Kursus tidak ditemukan');

  const isTeacher = course.teacherId === session.user.id;
  const isEnrolled = course.enrollments.length > 0;
  const isAdmin = session.user.role === 'ADMIN' && course.schoolId === session.user.schoolId;
  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
  const isSupervisor = session.user.role === 'SUPERVISOR' && course.schoolId === session.user.schoolId;

  if (!isTeacher && !isEnrolled && !isAdmin && !isSuperAdmin && !isSupervisor) {
    throw new Error('Akses ditolak');
  }

  const sessions = await db.attendanceSession.findMany({
    where: { courseId },
    orderBy: { date: 'desc' },
    include: {
      module: { select: { title: true } },
      records: {
        select: { status: true },
      },
    },
  });

  return sessions.map((s) => {
    const counts = {
      total: s.records.length,
      present: s.records.filter((r) => r.status === AttendanceStatus.PRESENT).length,
      sick: s.records.filter((r) => r.status === AttendanceStatus.SICK).length,
      permission: s.records.filter((r) => r.status === AttendanceStatus.PERMISSION).length,
      absent: s.records.filter((r) => r.status === AttendanceStatus.ABSENT).length,
    };
    return {
      id: s.id,
      courseId: s.courseId,
      moduleId: s.moduleId,
      moduleTitle: s.module?.title || null,
      title: s.title,
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      token: (isTeacher || isAdmin || isSuperAdmin) ? s.token : null,
      allowSelfCheckin: s.allowSelfCheckin,
      isOpen: s.isOpen,
      createdAt: s.createdAt,
      counts,
    };
  });
}

export async function getSessionDetails(sessionId: string) {
  const sessionUser = await requireAuth();

  const session = await db.attendanceSession.findUnique({
    where: { id: sessionId },
    include: {
      module: { select: { id: true, title: true } },
      course: {
        select: {
          id: true,
          title: true,
          teacherId: true,
          schoolId: true,
          enrollments: {
            include: {
              user: {
                select: { id: true, name: true, email: true, nis: true },
              },
            },
          },
        },
      },
      records: {
        include: {
          user: {
            select: { id: true, name: true, email: true, nis: true },
          },
        },
      },
    },
  });

  if (!session) return null;

  const isTeacher = session.course.teacherId === sessionUser.user.id;
  const isEnrolled = session.course.enrollments.some((e) => e.user.id === sessionUser.user.id);
  const isAdmin = sessionUser.user.role === 'ADMIN' && session.course.schoolId === sessionUser.user.schoolId;
  const isSuperAdmin = sessionUser.user.role === 'SUPER_ADMIN';
  const isSupervisor = sessionUser.user.role === 'SUPERVISOR' && session.course.schoolId === sessionUser.user.schoolId;

  if (!isTeacher && !isEnrolled && !isAdmin && !isSuperAdmin && !isSupervisor) {
    throw new Error('Akses ditolak');
  }

  // Make sure every enrolled student has a record in view
  const recordUserMap = new Map(session.records.map((r) => [r.userId, r]));
  const combinedRecords = session.course.enrollments.map((enr) => {
    const existing = recordUserMap.get(enr.userId);
    if (existing) return existing;
    return {
      id: `temp-${enr.userId}`,
      sessionId: session.id,
      userId: enr.userId,
      status: AttendanceStatus.ABSENT,
      checkInAt: null,
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      user: enr.user,
    };
  });

  return {
    ...session,
    course: sessionUser.user.role === 'STUDENT' ? { ...session.course, enrollments: session.course.enrollments.filter((enrollment) => enrollment.userId === sessionUser.user.id) } : session.course,
    token: (isTeacher || isAdmin || isSuperAdmin) ? session.token : null,
    records: sessionUser.user.role === 'STUDENT' ? combinedRecords.filter((record) => record.userId === sessionUser.user.id) : combinedRecords,
  };
}

export async function getStudentAttendanceOverview(courseId: string, targetStudentId?: string) {
  await assertCourseAccess(courseId);
  const session = await requireAuth();
  const studentId = targetStudentId || session.user.id;

  if (targetStudentId && targetStudentId !== session.user.id) {
    if (!['TEACHER', 'ADMIN', 'SUPER_ADMIN', 'SUPERVISOR'].includes(session.user.role)) {
      throw new Error('Akses ditolak');
    }
  }

  const sessions = await db.attendanceSession.findMany({
    where: { courseId },
    orderBy: { date: 'asc' },
    include: {
      module: { select: { title: true } },
      records: {
        where: { userId: studentId },
      },
    },
  });

  const history = sessions.map((s) => {
    const record = s.records[0];
    return {
      sessionId: s.id,
      title: s.title,
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      isOpen: s.isOpen,
      allowSelfCheckin: s.allowSelfCheckin,
      moduleTitle: s.module?.title || null,
      status: record ? record.status : AttendanceStatus.ABSENT,
      checkInAt: record?.checkInAt || null,
      notes: record?.notes || null,
    };
  });

  const totalSessions = history.length;
  const presentCount = history.filter((h) => h.status === AttendanceStatus.PRESENT).length;
  const sickCount = history.filter((h) => h.status === AttendanceStatus.SICK).length;
  const permissionCount = history.filter((h) => h.status === AttendanceStatus.PERMISSION).length;
  const absentCount = history.filter((h) => h.status === AttendanceStatus.ABSENT).length;

  const attendanceRate = totalSessions > 0 ? Math.round(((presentCount + permissionCount) / totalSessions) * 100) : 100;

  return {
    totalSessions,
    presentCount,
    sickCount,
    permissionCount,
    absentCount,
    attendanceRate,
    history,
  };
}

export async function getCourseAttendanceRecap(courseId: string) {
  const { course } = await assertCourseAttendanceAccess(courseId, true);

  const totalSessions = course.attendanceSessions.length;

  const studentRecap = course.enrollments.map((enr) => {
    let present = 0;
    let sick = 0;
    let permission = 0;
    let absent = 0;

    const sessionStatusList = course.attendanceSessions.map((sess) => {
      const rec = sess.records.find((r) => r.userId === enr.userId);
      const status = rec ? rec.status : AttendanceStatus.ABSENT;
      if (status === AttendanceStatus.PRESENT) present++;
      else if (status === AttendanceStatus.SICK) sick++;
      else if (status === AttendanceStatus.PERMISSION) permission++;
      else absent++;

      return {
        sessionId: sess.id,
        sessionTitle: sess.title,
        date: sess.date,
        status,
      };
    });

    const rate = totalSessions > 0 ? Math.round(((present + permission) / totalSessions) * 100) : 100;

    return {
      student: enr.user,
      present,
      sick,
      permission,
      absent,
      totalSessions,
      rate,
      sessions: sessionStatusList,
    };
  });

  return {
    sessions: course.attendanceSessions.map((s) => ({
      id: s.id,
      title: s.title,
      date: s.date,
    })),
    students: studentRecap,
  };
}

export async function syncAttendanceToGradebook(
  courseId: string,
  label: string = 'Nilai Kehadiran',
  maxScore: number = 100
) {
  await requireRole('TEACHER', 'COUNSELOR', 'ADMIN', 'SUPER_ADMIN');
  if (!Number.isFinite(maxScore) || maxScore <= 0) throw new Error('Skala nilai tidak valid');

  const recap = await getCourseAttendanceRecap(courseId);

  if (recap.sessions.length === 0) {
    throw new Error('Belum ada sesi presensi untuk disinkronkan');
  }

  for (const item of recap.students) {
    const score = Number(((item.rate / 100) * maxScore).toFixed(1));

    const existingGrade = await db.grade.findFirst({
      where: {
        courseId,
        userId: item.student.id,
        type: 'ATTENDANCE',
      },
    });

    if (existingGrade) {
      await db.grade.update({
        where: { id: existingGrade.id },
        data: {
          label,
          score,
          maxScore,
          includeInAverage: true,
        },
      });
    } else {
      await db.grade.create({
        data: {
          courseId,
          userId: item.student.id,
          label,
          score,
          maxScore,
          type: 'ATTENDANCE',
          includeInAverage: true,
        },
      });
    }
  }

  revalidatePath(`/teacher/course/${courseId}/gradebook`);
  revalidatePath(`/student/course/${courseId}/grades`);
  return { success: true, count: recap.students.length };
}

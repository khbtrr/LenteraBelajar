'use server';

import { db } from '@/lib/db';
import { requireAuth, requireRole } from '@/lib/auth-utils';
import { checkSharedRateLimit } from '@/lib/shared-rate-limit';
import { revalidatePath } from 'next/cache';
import { finalizeSystemAttempt, heartbeatQuiz, recordQuizViolation, extendQuizTime, voidQuizAttempt } from '@/lib/cbt';

export interface ProctorStudentData {
  userId: string;
  name: string;
  email: string;
  nis: string | null;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED' | 'TERMINATED';
  attemptId: string | null;
  startedAt: Date | null;
  submittedAt: Date | null;
  tabSwitchCount: number;
  extraTimeMinutes: number;
  score: number | null;
  isOnline: boolean;
  lastActiveAt: Date | null;
  remainingSeconds: number | null;
  terminationReason: string | null;
}

export interface LiveProctorData {
  quiz: {
    id: string;
    title: string;
    courseId: string;
    duration: number | null;
    deadline: Date | null;
    requireToken: boolean;
    token: string | null;
    enableLockdown: boolean;
    maxTabSwitches: number;
    questionsCount: number;
  };
  students: ProctorStudentData[];
  stats: {
    total: number;
    notStarted: number;
    inProgress: number;
    submitted: number;
    terminated: number;
    violationsCount: number;
  };
}

async function assertQuizProctorAccess(quizId: string) {
  const session = await requireRole('TEACHER', 'COUNSELOR', 'ADMIN', 'SUPER_ADMIN');

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    include: {
      module: {
        select: {
          courseId: true,
          course: {
            include: {
              enrollments: {
                include: {
                  user: {
                    select: { id: true, name: true, email: true, nis: true },
                  },
                },
              },
            },
          },
        },
      },
      attempts: {
        orderBy: { startedAt: 'desc' },
      },
      _count: {
        select: { questions: true },
      },
    },
  });

  if (!quiz) throw new Error('Kuis tidak ditemukan');

  if (session.user.role === 'SUPER_ADMIN') {
    return { session, quiz };
  }

  if (session.user.role === 'ADMIN') {
    if (quiz.module.course.schoolId !== session.user.schoolId) {
      throw new Error('Akses ditolak: Kuis tidak berada dalam sekolah Anda');
    }
    return { session, quiz };
  }

  // TEACHER
  if (quiz.module.course.teacherId !== session.user.id) {
    throw new Error('Akses ditolak: Anda bukan pengajar untuk kelas ini');
  }

  return { session, quiz };
}

async function assertAttemptProctorAccess(attemptId: string) {
  const session = await requireRole('TEACHER', 'COUNSELOR', 'ADMIN', 'SUPER_ADMIN');

  const attempt = await db.quizAttempt.findUnique({
    where: { id: attemptId },
    include: {
      quiz: {
        include: {
          module: {
            include: {
              course: true,
            },
          },
        },
      },
      answers: true,
    },
  });

  if (!attempt) throw new Error('Attempt tidak ditemukan');

  if (session.user.role === 'SUPER_ADMIN') {
    return { session, attempt };
  }

  if (session.user.role === 'ADMIN') {
    if (attempt.quiz.module.course.schoolId !== session.user.schoolId) {
      throw new Error('Akses ditolak: Attempt tidak berada dalam sekolah Anda');
    }
    return { session, attempt };
  }

  // TEACHER
  if (attempt.quiz.module.course.teacherId !== session.user.id) {
    throw new Error('Akses ditolak: Anda bukan pengajar untuk kelas ini');
  }

  return { session, attempt };
}

export async function verifyQuizToken(quizId: string, token: string) {
  const session = await requireAuth();

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    include: {
      module: {
        select: {
          courseId: true,
          course: {
            select: { schoolId: true },
          },
        },
      },
    },
  });

  if (!quiz) throw new Error('Kuis tidak ditemukan');

  if (session.user.role !== 'SUPER_ADMIN' && session.user.schoolId) {
    if (quiz.module.course.schoolId !== session.user.schoolId) {
      throw new Error('Akses ditolak: Kuis tidak berada dalam sekolah Anda');
    }
  }

  if (!quiz.requireToken) return { valid: true };

  // Rate limit token verification to prevent brute force attacks (max 5 attempts per minute per user)
  const rateLimitKey = `quiz-token:${session.user.id}:${quizId}`;
  const rateLimit = await checkSharedRateLimit(rateLimitKey, 5, 60 * 1000);
  if (!rateLimit.success) {
    throw new Error(`Terlalu banyak percobaan token ujian. Silakan coba lagi dalam ${rateLimit.resetInSeconds} detik.`);
  }

  const inputToken = token.trim().toUpperCase();
  const quizToken = (quiz.token || '').trim().toUpperCase();

  return { valid: inputToken === quizToken };
}

export async function recordTabSwitch(attemptId: string) {
  return recordQuizViolation(attemptId);
}

export async function pingAttemptHeartbeat(attemptId: string) {
  return heartbeatQuiz(attemptId);
}

export async function getLiveProctorData(quizId: string): Promise<LiveProctorData> {
  const { quiz } = await assertQuizProctorAccess(quizId);

  const enrolledStudents = quiz.module.course.enrollments.map((enr) => enr.user);
  const now = new Date();

  const latestAttemptByUser = new Map<string, (typeof quiz.attempts)[number]>();
  for (const attempt of quiz.attempts) {
    if (!latestAttemptByUser.has(attempt.userId)) {
      latestAttemptByUser.set(attempt.userId, attempt);
    }
  }

  const studentDataList: ProctorStudentData[] = enrolledStudents.map((student) => {
    const latestAttempt = latestAttemptByUser.get(student.id) || null;

    let status: 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED' | 'TERMINATED' = 'NOT_STARTED';
    let isOnline = false;
    let remainingSeconds: number | null = null;

    if (latestAttempt) {
      if (latestAttempt.isTerminated) {
        status = 'TERMINATED';
      } else if (latestAttempt.submittedAt !== null) {
        status = 'SUBMITTED';
      } else {
        status = 'IN_PROGRESS';
      }

      // Check online status (active in last 40 seconds)
      const diffMs = now.getTime() - new Date(latestAttempt.lastActiveAt).getTime();
      isOnline = diffMs < 40000 && latestAttempt.submittedAt === null;

      // Compute remaining time if in progress
      if (status === 'IN_PROGRESS' && quiz.duration) {
        const totalMinutes = quiz.duration + (latestAttempt.extraTimeMinutes || 0);
        const elapsedSeconds = Math.floor(
          (now.getTime() - new Date(latestAttempt.startedAt).getTime()) / 1000
        );
        const totalSeconds = totalMinutes * 60;
        remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds);
      }
    }

    return {
      userId: student.id,
      name: student.name,
      email: student.email,
      nis: student.nis,
      status,
      attemptId: latestAttempt?.id || null,
      startedAt: latestAttempt?.startedAt || null,
      submittedAt: latestAttempt?.submittedAt || null,
      tabSwitchCount: latestAttempt?.tabSwitchCount || 0,
      extraTimeMinutes: latestAttempt?.extraTimeMinutes || 0,
      score: latestAttempt?.score ?? null,
      isOnline,
      lastActiveAt: latestAttempt?.lastActiveAt || null,
      remainingSeconds,
      terminationReason: latestAttempt?.terminationReason || null,
    };
  });

  const stats = {
    total: studentDataList.length,
    notStarted: studentDataList.filter((s) => s.status === 'NOT_STARTED').length,
    inProgress: studentDataList.filter((s) => s.status === 'IN_PROGRESS').length,
    submitted: studentDataList.filter((s) => s.status === 'SUBMITTED').length,
    terminated: studentDataList.filter((s) => s.status === 'TERMINATED').length,
    violationsCount: studentDataList.reduce((acc, curr) => acc + curr.tabSwitchCount, 0),
  };

  return {
    quiz: {
      id: quiz.id,
      title: quiz.title,
      courseId: quiz.module.courseId,
      duration: quiz.duration,
      deadline: quiz.deadline,
      requireToken: quiz.requireToken,
      token: quiz.token,
      enableLockdown: quiz.enableLockdown,
      maxTabSwitches: quiz.maxTabSwitches,
      questionsCount: quiz._count.questions,
    },
    students: studentDataList,
    stats,
  };
}

export async function grantExtraTime(attemptId: string, minutes: number) {
  await assertAttemptProctorAccess(attemptId);
  return extendQuizTime(attemptId, minutes);
}

export async function forceSubmitAttempt(attemptId: string, reason?: string) {
  await assertAttemptProctorAccess(attemptId);
  return finalizeSystemAttempt(attemptId, 'PROCTOR', reason);
}

export async function resetStudentAttempt(attemptId: string) {
  await assertAttemptProctorAccess(attemptId);
  return voidQuizAttempt(attemptId);
}

export async function updateQuizSecuritySettings(
  quizId: string,
  data: {
    requireToken: boolean;
    token?: string;
    enableLockdown: boolean;
    maxTabSwitches: number;
  }
) {
  await assertQuizProctorAccess(quizId);

  const updated = await db.quiz.update({
    where: { id: quizId },
    data: {
      requireToken: data.requireToken,
      token: data.requireToken ? (data.token || null) : null,
      enableLockdown: data.enableLockdown,
      maxTabSwitches: data.maxTabSwitches,
    },
  });

  return updated;
}

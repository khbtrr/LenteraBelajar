'use server';

import { db } from '@/lib/db';
import { requireAuth, requireRole } from '@/lib/auth-utils';
import { QuestionType } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { assertCourseAccess, assertBankResource } from '@/lib/access';
import { assertFileReferences, bindFileReferences, bindRecentCourseAssets } from '@/lib/files';
import { sanitizeRichText } from '@/lib/rich-text';

export async function getQuestionBankByCategory(courseId: string) {
  const session = await requireRole('TEACHER', 'COUNSELOR', 'ADMIN', 'SUPER_ADMIN');

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { teacherId: true, schoolId: true },
  });
  if (!course) throw new Error('Kursus tidak ditemukan');

  if (session.user.role === 'TEACHER' && course.teacherId !== session.user.id) {
    throw new Error('Akses ditolak: Anda bukan pengajar untuk kelas ini');
  }
  if (session.user.role === 'ADMIN' && session.user.schoolId && course.schoolId !== session.user.schoolId) {
    throw new Error('Akses ditolak: Kelas tidak berada dalam sekolah Anda');
  }

  const categories = await db.questionBankCategory.findMany({
    where: { courseId },
    include: {
      questions: {
        orderBy: { createdAt: 'desc' },
      },
      _count: {
        select: { questions: true },
      },
    },
    orderBy: { name: 'asc' },
  });

  const uncategorized = await db.questionBank.findMany({
    where: { courseId, categoryId: null },
    orderBy: { createdAt: 'desc' },
  });

  return {
    categories,
    uncategorized,
    uncategorizedCount: uncategorized.length,
  };
}

export async function createQuestionBankCategory(courseId: string, name: string) {
  await assertCourseAccess(courseId, 'manage');

  if (!name.trim()) {
    throw new Error('Nama kategori tidak boleh kosong');
  }

  const category = await db.questionBankCategory.create({
    data: {
      name,
      courseId,
    },
  });

  revalidatePath('/[locale]/teacher/course/[courseId]', 'layout');
  return category;
}

export async function updateQuestionBankCategory(categoryId: string, name: string) {
  await assertBankResource('category', categoryId);

  if (!name.trim()) {
    throw new Error('Nama kategori tidak boleh kosong');
  }

  const category = await db.questionBankCategory.update({
    where: { id: categoryId },
    data: { name },
  });

  revalidatePath('/[locale]/teacher/course/[courseId]', 'layout');
  return category;
}

export async function deleteQuestionBankCategory(categoryId: string) {
  await assertBankResource('category', categoryId);

  // Pertanyaan di dalam kategori ini akan menjadi "uncategorized" (categoryId menjadi null)
  // berdasarkan aturan Prisma schema: onDelete: SetNull
  const deleted = await db.questionBankCategory.delete({
    where: { id: categoryId },
  });

  revalidatePath('/[locale]/teacher/course/[courseId]', 'layout');
  return deleted;
}

export async function addQuestionToBank(data: {
  courseId: string;
  categoryId?: string | null;
  type: QuestionType;
  text: string;
  options?: { id: string; text: string; isCorrect: boolean }[];
  points?: number;
}) {
  await assertCourseAccess(data.courseId, 'manage');
  await assertFileReferences(data);
  if (data.points !== undefined && (!Number.isFinite(data.points) || data.points <= 0)) throw new Error('Poin soal tidak valid');
  if (data.categoryId) {
    const { course } = await assertBankResource('category', data.categoryId);
    if (course.id !== data.courseId) throw new Error('Akses ditolak: Kategori bukan bagian course');
  }

  if (!data.text.trim()) {
    throw new Error('Teks pertanyaan tidak boleh kosong');
  }

  const sanitizedText = sanitizeRichText(data.text);
  const sanitizedOptions = Array.isArray(data.options)
    ? data.options.map((opt: any) => ({
        ...opt,
        text: typeof opt.text === 'string' ? sanitizeRichText(opt.text) : opt.text,
      }))
    : data.options ? (data.options as any) : undefined;

  const question = await db.questionBank.create({
    data: {
      courseId: data.courseId,
      categoryId: data.categoryId || null,
      type: data.type,
      text: sanitizedText,
      options: sanitizedOptions,
      points: data.points ? Number(data.points) : 1,
    },
  });

  revalidatePath('/[locale]/teacher/course/[courseId]', 'layout');
  await bindFileReferences('BANK_QUESTION', question.id, question);
  return question;
}

export async function updateBankQuestion(
  questionId: string,
  data: {
    text?: string;
    type?: QuestionType;
    options?: any;
    points?: number;
    categoryId?: string | null;
  }
) {
  const { course } = await assertBankResource('question', questionId);
  await assertFileReferences(data);
  if (data.points !== undefined && (!Number.isFinite(data.points) || data.points <= 0)) throw new Error('Poin soal tidak valid');
  if (data.categoryId) {
    const target = await assertBankResource('category', data.categoryId);
    if (target.course.id !== course.id) throw new Error('Akses ditolak: Kategori bukan bagian course');
  }

  if (data.text !== undefined && !data.text.trim()) {
    throw new Error('Teks pertanyaan tidak boleh kosong');
  }

  const sanitizedText = data.text !== undefined ? sanitizeRichText(data.text) : undefined;
  const sanitizedOptions = Array.isArray(data.options)
    ? data.options.map((opt: any) => ({
        ...opt,
        text: typeof opt.text === 'string' ? sanitizeRichText(opt.text) : opt.text,
      }))
    : data.options !== undefined ? data.options : undefined;

  const question = await db.questionBank.update({
    where: { id: questionId },
    data: {
      ...(sanitizedText !== undefined && { text: sanitizedText }),
      ...(data.type && { type: data.type }),
      ...(sanitizedOptions !== undefined && { options: sanitizedOptions }),
      ...(data.points !== undefined && { points: Number(data.points) }),
      ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
    },
  });

  revalidatePath('/[locale]/teacher/course/[courseId]', 'layout');
  await bindFileReferences('BANK_QUESTION', question.id, question);
  return question;
}

export async function deleteBankQuestion(questionId: string) {
  await assertBankResource('question', questionId);

  const deleted = await db.questionBank.delete({
    where: { id: questionId },
  });

  revalidatePath('/[locale]/teacher/course/[courseId]', 'layout');
  return deleted;
}

export async function bulkAddQuestionsToBank(
  courseId: string,
  categoryId: string | null,
  questions: {
    type: QuestionType;
    text: string;
    options?: { id: string; text: string; isCorrect: boolean }[];
    points?: number;
  }[]
) {
  await assertCourseAccess(courseId, 'manage');
  const startedAt = new Date();
  await assertFileReferences(questions);
  if (categoryId) {
    const target = await assertBankResource('category', categoryId);
    if (target.course.id !== courseId) throw new Error('Akses ditolak: Kategori bukan bagian course');
  }

  if (!questions || questions.length === 0) {
    throw new Error('Tidak ada pertanyaan untuk ditambahkan');
  }

  const created = await db.questionBank.createMany({
    data: questions.map((q) => ({
      courseId,
      categoryId,
      type: q.type,
      text: q.text,
      options: q.options ? (q.options as any) : undefined,
      points: q.points || 1,
    })),
  });

  revalidatePath('/[locale]/teacher/course/[courseId]', 'layout');
  await bindRecentCourseAssets(courseId, startedAt);
  return created;
}

export async function getQuestionBankStats(courseId: string) {
  await assertCourseAccess(courseId, 'roster');

  const [totalCount, typeGroups, categoryGroups] = await Promise.all([
    db.questionBank.count({ where: { courseId } }),
    db.questionBank.groupBy({
      by: ['type'],
      where: { courseId },
      _count: { _all: true },
    }),
    db.questionBank.groupBy({
      by: ['categoryId'],
      where: { courseId },
      _count: { _all: true },
    }),
  ]);

  const categories = await db.questionBankCategory.findMany({
    where: { courseId },
    select: { id: true, name: true },
  });

  const categoryMap = categories.reduce((acc, cat) => {
    acc[cat.id] = cat.name;
    return acc;
  }, {} as Record<string, string>);

  const types = typeGroups.map((g) => ({
    type: g.type,
    count: g._count._all,
  }));

  const byCategory = categoryGroups.map((g) => ({
    categoryId: g.categoryId,
    categoryName: g.categoryId
      ? categoryMap[g.categoryId] || 'Tidak Diketahui'
      : 'Belum Berkategori',
    count: g._count._all,
  }));

  return {
    totalQuestions: totalCount,
    types,
    byCategory,
  };
}

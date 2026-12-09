'use server';

import { db } from '@/lib/db';
import { requireAuth, requireRole, requireSchool } from '@/lib/auth-utils';
import { isUserInSchool } from '@/lib/user-scope';
import {
  BkAccessMode,
  BkAssessmentStatus,
  BkQuestionType,
  BkRecordValidity,
  BkReviewStatus,
  Prisma,
} from '@prisma/client';
import { revalidatePath } from 'next/cache';
import {
  BkIdentityField,
  BkOption,
  computeBkAssessmentScore,
  DEFAULT_LIKERT_4_OPTIONS,
  DEFAULT_PPDB_IDENTITY_FIELDS,
  isDuplicateCandidate,
  parseBkOptions,
  slugifyAssessmentTitle,
  SubmittedAnswerInput,
} from '@/lib/bk-assessment-scoring';
import { buildPpdbTemplatePayload } from '@/lib/bk-ppdb-template';
import { safeAction } from '@/lib/action-result';

async function requireBkManager() {
  const session = await requireRole('COUNSELOR', 'ADMIN', 'SUPER_ADMIN');
  const { schoolId } = await requireSchool();
  return { session, schoolId };
}

async function assertBkAssessmentAccess(assessmentId: string) {
  const { session, schoolId } = await requireBkManager();
  const assessment = await db.bkAssessment.findUnique({
    where: { id: assessmentId },
    select: { id: true, schoolId: true, isStructureLocked: true, slug: true },
  });
  if (!assessment) throw new Error('Asesmen BK tidak ditemukan');
  if (session.user.role !== 'SUPER_ADMIN' && !isUserInSchool(session.user, assessment.schoolId) && assessment.schoolId !== schoolId) {
    throw new Error('Akses ditolak: Asesmen berada di sekolah lain');
  }
  return { session, schoolId, assessment };
}

export async function listBkAssessments() {
  const { schoolId } = await requireBkManager();

  const assessments = await db.bkAssessment.findMany({
    where: { schoolId },
    orderBy: [{ createdAt: 'desc' }],
    include: {
      academicYear: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true } },
      _count: {
        select: {
          questions: true,
          aspects: true,
          submissions: true,
        },
      },
      submissions: {
        select: {
          reviewStatus: true,
          validityStatus: true,
          isPotentialDuplicate: true,
        },
      },
    },
  });

  return assessments.map((item) => {
    const validSubs = item.submissions.filter((s) => s.validityStatus === 'VALID');
    const pendingReviewCount = validSubs.filter((s) => s.reviewStatus === 'SUBMITTED').length;
    const duplicateFlagCount = validSubs.filter((s) => s.isPotentialDuplicate).length;
    const { submissions: _ignored, ...rest } = item;
    return {
      ...rest,
      validSubmissionCount: validSubs.length,
      pendingReviewCount,
      duplicateFlagCount,
    };
  });
}

export async function createBkAssessmentFromPpdbTemplate(periodLabel = 'SPMB 2027') {
  const { session, schoolId } = await requireBkManager();
  const template = buildPpdbTemplatePayload(periodLabel.trim() || 'SPMB 2027');
  const slug = slugifyAssessmentTitle(`pemetaan-awal-${template.periodLabel}`);

  const created = await db.$transaction(async (tx) => {
    const assessment = await tx.bkAssessment.create({
      data: {
        schoolId,
        creatorId: session.user.id,
        title: template.title,
        slug,
        periodLabel: template.periodLabel,
        accessMode: BkAccessMode.PUBLIC,
        status: BkAssessmentStatus.DRAFT,
        purposeText: template.purposeText,
        usageDisclaimer: template.usageDisclaimer,
        instructionsText: template.instructionsText,
        scaleLegendText: template.scaleLegendText,
        followUpPolicyText: template.followUpPolicyText,
        completionMessage: template.completionMessage,
        showResultToRespondent: false,
        identityFields: template.identityFields as unknown as Prisma.InputJsonValue,
      },
    });

    const sectionA = await tx.bkAssessmentSection.create({
      data: {
        assessmentId: assessment.id,
        title: 'Bagian A: Pemetaan Kebiasaan dan Sikap',
        description: 'Pilih tingkat kesesuaian setiap pernyataan dengan keadaan dan kebiasaan diri Anda.',
        isScored: true,
        order: 0,
      },
    });

    const sectionB = await tx.bkAssessmentSection.create({
      data: {
        assessmentId: assessment.id,
        title: 'Bagian B: Kebutuhan Dukungan Belajar (Tidak Diberi Skor)',
        description: 'Jawablah secara terbuka agar guru BK dapat memahami dukungan belajar yang mungkin Anda butuhkan.',
        isScored: false,
        order: 1,
      },
    });

    const aspectIdByKey = new Map<string, string>();
    for (let i = 0; i < template.aspects.length; i++) {
      const asp = template.aspects[i];
      const createdAspect = await tx.bkAssessmentAspect.create({
        data: {
          assessmentId: assessment.id,
          name: asp.name,
          shortName: asp.shortName,
          order: i,
        },
      });
      aspectIdByKey.set(asp.key, createdAspect.id);
    }

    const questionRows: Prisma.BkAssessmentQuestionCreateManyInput[] = [];
    template.partAQuestions.forEach((q, idx) => {
      questionRows.push({
        assessmentId: assessment.id,
        sectionId: sectionA.id,
        aspectId: aspectIdByKey.get(q.aspectKey) ?? null,
        type: BkQuestionType.LIKERT,
        text: q.text,
        isRequired: true,
        isScored: true,
        options: template.likertOptions as unknown as Prisma.InputJsonValue,
        maxScore: 4,
        order: idx,
      });
    });

    template.partBQuestions.forEach((q, idx) => {
      questionRows.push({
        assessmentId: assessment.id,
        sectionId: sectionB.id,
        aspectId: null,
        type: BkQuestionType.LONG_TEXT,
        text: q.text,
        helpText: q.helpText ?? null,
        isRequired: false,
        isScored: false,
        options: Prisma.JsonNull,
        maxScore: 0,
        order: idx,
      });
    });

    await tx.bkAssessmentQuestion.createMany({ data: questionRows });

    await tx.bkAssessmentScoreBand.createMany({
      data: template.scoreBands.map((band, idx) => ({
        assessmentId: assessment.id,
        aspectId: null,
        minScore: band.minScore,
        maxScore: band.maxScore,
        isPercentage: band.isPercentage,
        label: band.label,
        description: band.description,
        colorToken: band.colorToken,
        order: idx,
      })),
    });

    return assessment;
  });

  revalidatePath('/[locale]/counselor/assessments', 'page');
  return created;
}

export async function createBlankBkAssessment(data: {
  title: string;
  periodLabel?: string;
  accessMode: BkAccessMode;
}) {
  const { session, schoolId } = await requireBkManager();
  const title = data.title.trim();
  if (!title) throw new Error('Judul asesmen wajib diisi');

  const created = await db.$transaction(async (tx) => {
    const assessment = await tx.bkAssessment.create({
      data: {
        schoolId,
        creatorId: session.user.id,
        title,
        slug: slugifyAssessmentTitle(title),
        periodLabel: data.periodLabel?.trim() || null,
        accessMode: data.accessMode,
        status: BkAssessmentStatus.DRAFT,
        showResultToRespondent: false,
        scaleLegendText: '1 = Sangat Tidak Sesuai | 2 = Kurang Sesuai | 3 = Sesuai | 4 = Sangat Sesuai',
        completionMessage: 'Terima kasih telah menyelesaikan asesmen ini. Jawaban Anda telah diterima oleh tim BK.',
        identityFields: DEFAULT_PPDB_IDENTITY_FIELDS as unknown as Prisma.InputJsonValue,
      },
    });

    const section = await tx.bkAssessmentSection.create({
      data: {
        assessmentId: assessment.id,
        title: 'Bagian Utama',
        isScored: true,
        order: 0,
      },
    });

    const aspect = await tx.bkAssessmentAspect.create({
      data: {
        assessmentId: assessment.id,
        name: 'Aspek Umum',
        shortName: 'Umum',
        order: 0,
      },
    });

    await tx.bkAssessmentQuestion.create({
      data: {
        assessmentId: assessment.id,
        sectionId: section.id,
        aspectId: aspect.id,
        type: BkQuestionType.LIKERT,
        text: 'Tuliskan pernyataan pertama di sini.',
        isRequired: true,
        isScored: true,
        options: DEFAULT_LIKERT_4_OPTIONS as unknown as Prisma.InputJsonValue,
        maxScore: 4,
        order: 0,
      },
    });

    return assessment;
  });

  revalidatePath('/[locale]/counselor/assessments', 'page');
  return created;
}

export async function cloneBkAssessment(assessmentId: string, newTitle?: string, periodLabel?: string) {
  const { session, schoolId } = await assertBkAssessmentAccess(assessmentId);

  const source = await db.bkAssessment.findUniqueOrThrow({
    where: { id: assessmentId },
    include: {
      sections: { orderBy: { order: 'asc' } },
      aspects: { orderBy: { order: 'asc' } },
      questions: { orderBy: { order: 'asc' } },
      scoreBands: { orderBy: { order: 'asc' } },
      cohortAccess: true,
    },
  });

  const resolvedTitle = (newTitle?.trim() || `${source.title} (Salinan)`).slice(0, 180);

  const cloned = await db.$transaction(async (tx) => {
    const created = await tx.bkAssessment.create({
      data: {
        schoolId,
        academicYearId: source.academicYearId,
        creatorId: session.user.id,
        title: resolvedTitle,
        slug: slugifyAssessmentTitle(resolvedTitle),
        periodLabel: periodLabel?.trim() || source.periodLabel,
        accessMode: source.accessMode,
        status: BkAssessmentStatus.DRAFT,
        isTemplate: false,
        purposeText: source.purposeText,
        usageDisclaimer: source.usageDisclaimer,
        instructionsText: source.instructionsText,
        scaleLegendText: source.scaleLegendText,
        followUpPolicyText: source.followUpPolicyText,
        completionMessage: source.completionMessage,
        requireAccessCode: source.requireAccessCode,
        accessCode: source.accessCode,
        showResultToRespondent: source.showResultToRespondent,
        allowMultipleInternal: source.allowMultipleInternal,
        identityFields: source.identityFields ?? Prisma.JsonNull,
        isStructureLocked: false,
      },
    });

    const sectionMap = new Map<string, string>();
    for (const sec of source.sections) {
      const s = await tx.bkAssessmentSection.create({
        data: {
          assessmentId: created.id,
          title: sec.title,
          description: sec.description,
          isScored: sec.isScored,
          order: sec.order,
        },
      });
      sectionMap.set(sec.id, s.id);
    }

    const aspectMap = new Map<string, string>();
    for (const asp of source.aspects) {
      const a = await tx.bkAssessmentAspect.create({
        data: {
          assessmentId: created.id,
          name: asp.name,
          shortName: asp.shortName,
          description: asp.description,
          order: asp.order,
        },
      });
      aspectMap.set(asp.id, a.id);
    }

    if (source.questions.length > 0) {
      await tx.bkAssessmentQuestion.createMany({
        data: source.questions.map((q) => ({
          assessmentId: created.id,
          sectionId: sectionMap.get(q.sectionId)!,
          aspectId: q.aspectId ? (aspectMap.get(q.aspectId) ?? null) : null,
          type: q.type,
          text: q.text,
          helpText: q.helpText,
          isRequired: q.isRequired,
          isScored: q.isScored,
          options: q.options ?? Prisma.JsonNull,
          maxScore: q.maxScore,
          order: q.order,
        })),
      });
    }

    if (source.scoreBands.length > 0) {
      await tx.bkAssessmentScoreBand.createMany({
        data: source.scoreBands.map((b) => ({
          assessmentId: created.id,
          aspectId: b.aspectId ? (aspectMap.get(b.aspectId) ?? null) : null,
          minScore: b.minScore,
          maxScore: b.maxScore,
          isPercentage: b.isPercentage,
          label: b.label,
          description: b.description,
          defaultRecommendation: b.defaultRecommendation,
          colorToken: b.colorToken,
          order: b.order,
        })),
      });
    }

    if (source.cohortAccess.length > 0) {
      await tx.bkAssessmentCohortAccess.createMany({
        data: source.cohortAccess.map((c) => ({
          assessmentId: created.id,
          cohortId: c.cohortId,
        })),
      });
    }

    return created;
  });

  revalidatePath('/[locale]/counselor/assessments', 'page');
  return cloned;
}

export async function deleteBkAssessment(assessmentId: string) {
  await assertBkAssessmentAccess(assessmentId);
  await db.bkAssessment.delete({ where: { id: assessmentId } });
  revalidatePath('/[locale]/counselor/assessments', 'page');
  return { success: true };
}

export async function getBkAssessmentForEditor(assessmentId: string) {
  const { schoolId } = await assertBkAssessmentAccess(assessmentId);

  const [assessment, cohorts, academicYears] = await Promise.all([
    db.bkAssessment.findUnique({
      where: { id: assessmentId },
      include: {
        sections: { orderBy: { order: 'asc' } },
        aspects: { orderBy: { order: 'asc' } },
        questions: { orderBy: [{ order: 'asc' }] },
        scoreBands: { orderBy: [{ order: 'asc' }] },
        cohortAccess: { select: { cohortId: true } },
        _count: { select: { submissions: true } },
      },
    }),
    db.cohort.findMany({
      where: { schoolId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    db.academicYear.findMany({
      where: { schoolId },
      select: { id: true, name: true, status: true },
      orderBy: { startDate: 'desc' },
    }),
  ]);

  if (!assessment) throw new Error('Asesmen BK tidak ditemukan');
  return { assessment, cohorts, academicYears };
}

export async function updateBkAssessmentMeta(
  assessmentId: string,
  data: {
    title: string;
    slug?: string;
    periodLabel?: string | null;
    academicYearId?: string | null;
    accessMode: BkAccessMode;
    status: BkAssessmentStatus;
    isTemplate?: boolean;
    purposeText?: string | null;
    usageDisclaimer?: string | null;
    instructionsText?: string | null;
    scaleLegendText?: string | null;
    followUpPolicyText?: string | null;
    completionMessage?: string | null;
    opensAt?: string | null;
    closesAt?: string | null;
    requireAccessCode?: boolean;
    accessCode?: string | null;
    showResultToRespondent?: boolean;
    allowMultipleInternal?: boolean;
    identityFields?: BkIdentityField[];
    cohortIds?: string[];
  }
) {
  const { assessment: current, schoolId } = await assertBkAssessmentAccess(assessmentId);

  const cleanTitle = data.title.trim();
  if (!cleanTitle) throw new Error('Judul asesmen wajib diisi');

  const cleanSlug = data.slug
    ? data.slug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
    : current.slug;

  if (!cleanSlug || cleanSlug.length < 3) {
    throw new Error('Slug URL minimal 3 karakter (huruf kecil, angka, atau tanda hubung)');
  }

  if (cleanSlug !== current.slug) {
    const existingSlug = await db.bkAssessment.findUnique({ where: { slug: cleanSlug }, select: { id: true } });
    if (existingSlug && existingSlug.id !== assessmentId) {
      throw new Error('Slug URL sudah digunakan oleh asesmen lain');
    }
  }

  if (data.cohortIds?.length) {
    const validCohorts = await db.cohort.count({
      where: { id: { in: data.cohortIds }, schoolId },
    });
    if (validCohorts !== data.cohortIds.length) {
      throw new Error('Salah satu kohort tidak valid untuk sekolah ini');
    }
  }

  const parseScheduleDate = (raw?: string | null): Date | null => {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const hasTz = /[zZ]$|[+-]\d{2}:\d{2}$/.test(trimmed);
    const parsed = new Date(hasTz ? trimmed : `${trimmed}+07:00`);
    if (Number.isNaN(parsed.getTime())) throw new Error('Format tanggal jadwal tidak valid');
    return parsed;
  };

  const updated = await db.$transaction(async (tx) => {
    const record = await tx.bkAssessment.update({
      where: { id: assessmentId },
      data: {
        title: cleanTitle,
        slug: cleanSlug,
        periodLabel: data.periodLabel?.trim() || null,
        academicYearId: data.academicYearId || null,
        accessMode: data.accessMode,
        status: data.status,
        isTemplate: data.isTemplate ?? false,
        purposeText: data.purposeText?.trim() || null,
        usageDisclaimer: data.usageDisclaimer?.trim() || null,
        instructionsText: data.instructionsText?.trim() || null,
        scaleLegendText: data.scaleLegendText?.trim() || null,
        followUpPolicyText: data.followUpPolicyText?.trim() || null,
        completionMessage: data.completionMessage?.trim() || null,
        opensAt: parseScheduleDate(data.opensAt),
        closesAt: parseScheduleDate(data.closesAt),
        requireAccessCode: Boolean(data.requireAccessCode),
        accessCode: data.requireAccessCode ? (data.accessCode?.trim().toUpperCase() || null) : null,
        showResultToRespondent: Boolean(data.showResultToRespondent),
        allowMultipleInternal: Boolean(data.allowMultipleInternal),
        identityFields: data.identityFields
          ? (data.identityFields as unknown as Prisma.InputJsonValue)
          : undefined,
      },
    });

    if (data.cohortIds !== undefined) {
      await tx.bkAssessmentCohortAccess.deleteMany({ where: { assessmentId } });
      if (data.cohortIds.length > 0) {
        await tx.bkAssessmentCohortAccess.createMany({
          data: data.cohortIds.map((cohortId) => ({ assessmentId, cohortId })),
        });
      }
    }

    return record;
  });

  revalidatePath('/[locale]/counselor/assessments', 'page');
  revalidatePath(`/[locale]/counselor/assessments/${assessmentId}/edit`, 'page');
  return updated;
}

export async function saveBkAssessmentStructure(
  assessmentId: string,
  payload: {
    sections: { tempId: string; title: string; description?: string | null; isScored: boolean }[];
    aspects: { tempId: string; name: string; shortName?: string | null; description?: string | null }[];
    questions: {
      sectionTempId: string;
      aspectTempId?: string | null;
      type: BkQuestionType;
      text: string;
      helpText?: string | null;
      isRequired: boolean;
      isScored: boolean;
      options?: BkOption[];
    }[];
    scoreBands: {
      aspectTempId?: string | null;
      minScore: number;
      maxScore: number;
      isPercentage: boolean;
      label: string;
      description?: string | null;
      defaultRecommendation?: string | null;
      colorToken?: string | null;
    }[];
  }
) {
  const { assessment } = await assertBkAssessmentAccess(assessmentId);

  if (assessment.isStructureLocked) {
    throw new Error(
      'Struktur soal sudah dikunci karena asesmen ini telah memiliki responden. Gunakan fitur Duplikat untuk membuat revisi baru.'
    );
  }

  if (payload.sections.length === 0) {
    throw new Error('Minimal harus ada 1 bagian (section) dalam asesmen');
  }
  if (payload.questions.length === 0) {
    throw new Error('Minimal harus ada 1 pertanyaan dalam asesmen');
  }

  await db.$transaction(async (tx) => {
    await tx.bkAssessmentQuestion.deleteMany({ where: { assessmentId } });
    await tx.bkAssessmentScoreBand.deleteMany({ where: { assessmentId } });
    await tx.bkAssessmentAspect.deleteMany({ where: { assessmentId } });
    await tx.bkAssessmentSection.deleteMany({ where: { assessmentId } });

    const sectionIdMap = new Map<string, string>();
    for (let i = 0; i < payload.sections.length; i++) {
      const sec = payload.sections[i];
      const createdSec = await tx.bkAssessmentSection.create({
        data: {
          assessmentId,
          title: sec.title.trim() || `Bagian ${i + 1}`,
          description: sec.description?.trim() || null,
          isScored: sec.isScored,
          order: i,
        },
      });
      sectionIdMap.set(sec.tempId, createdSec.id);
    }

    const aspectIdMap = new Map<string, string>();
    for (let i = 0; i < payload.aspects.length; i++) {
      const asp = payload.aspects[i];
      const createdAsp = await tx.bkAssessmentAspect.create({
        data: {
          assessmentId,
          name: asp.name.trim() || `Aspek ${i + 1}`,
          shortName: asp.shortName?.trim() || null,
          description: asp.description?.trim() || null,
          order: i,
        },
      });
      aspectIdMap.set(asp.tempId, createdAsp.id);
    }

    const questionRows: Prisma.BkAssessmentQuestionCreateManyInput[] = payload.questions.map((q, idx) => {
      const sectionId = sectionIdMap.get(q.sectionTempId);
      if (!sectionId) throw new Error('Referensi bagian pertanyaan tidak valid');
      const isChoice = q.type === 'LIKERT' || q.type === 'SINGLE_CHOICE';
      const parsedOptions = isChoice ? parseBkOptions(q.options) : [];
      if (isChoice && parsedOptions.length < 2) {
        throw new Error(`Pertanyaan pilihan "${q.text.slice(0, 40)}" minimal harus memiliki 2 opsi`);
      }
      const maxScore = q.isScored && isChoice ? Math.max(...parsedOptions.map((o) => o.score), 0) : 0;

      return {
        assessmentId,
        sectionId,
        aspectId: q.aspectTempId ? (aspectIdMap.get(q.aspectTempId) ?? null) : null,
        type: q.type,
        text: q.text.trim(),
        helpText: q.helpText?.trim() || null,
        isRequired: q.isRequired,
        isScored: q.isScored && isChoice,
        options: isChoice ? (parsedOptions as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
        maxScore,
        order: idx,
      };
    });

    await tx.bkAssessmentQuestion.createMany({ data: questionRows });

    if (payload.scoreBands.length > 0) {
      await tx.bkAssessmentScoreBand.createMany({
        data: payload.scoreBands.map((band, idx) => ({
          assessmentId,
          aspectId: band.aspectTempId ? (aspectIdMap.get(band.aspectTempId) ?? null) : null,
          minScore: Number(band.minScore),
          maxScore: Number(band.maxScore),
          isPercentage: Boolean(band.isPercentage),
          label: band.label.trim(),
          description: band.description?.trim() || null,
          defaultRecommendation: band.defaultRecommendation?.trim() || null,
          colorToken: band.colorToken || null,
          order: idx,
        })),
      });
    }
  });

  revalidatePath(`/[locale]/counselor/assessments/${assessmentId}/edit`, 'page');
  return { success: true };
}

export async function getBkRecapData(assessmentId: string) {
  const { schoolId } = await assertBkAssessmentAccess(assessmentId);

  const [assessment, submissions, schoolStudents] = await Promise.all([
    db.bkAssessment.findUniqueOrThrow({
      where: { id: assessmentId },
      include: {
        aspects: { orderBy: { order: 'asc' } },
        scoreBands: { orderBy: { order: 'asc' } },
        school: { select: { name: true } },
      },
    }),
    db.bkAssessmentSubmission.findMany({
      where: { assessmentId },
      orderBy: [{ submittedAt: 'desc' }],
      include: {
        aspectScores: true,
        user: { select: { id: true, name: true, nis: true, email: true } },
        reviewer: { select: { id: true, name: true } },
      },
    }),
    db.user.findMany({
      where: { schoolId, role: 'STUDENT', isActive: true },
      select: { id: true, name: true, nis: true, email: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  return { assessment, submissions, schoolStudents };
}

export async function getBkSubmissionDetail(submissionId: string) {
  const submission = await db.bkAssessmentSubmission.findUnique({
    where: { id: submissionId },
    include: {
      assessment: {
        include: {
          school: { select: { id: true, name: true, logo: true } },
          sections: { orderBy: { order: 'asc' } },
          aspects: { orderBy: { order: 'asc' } },
          questions: { orderBy: [{ order: 'asc' }] },
          scoreBands: { orderBy: [{ order: 'asc' }] },
        },
      },
      answers: true,
      aspectScores: true,
      user: { select: { id: true, name: true, nis: true, email: true } },
      reviewer: { select: { id: true, name: true } },
    },
  });

  if (!submission) throw new Error('Data hasil asesmen tidak ditemukan');
  await assertBkAssessmentAccess(submission.assessmentId);

  return submission;
}

export async function saveBkSubmissionReview(
  submissionId: string,
  data: {
    reviewStatus: BkReviewStatus;
    validityStatus?: BkRecordValidity;
    overallFollowUpNote?: string | null;
    aspectFollowUps?: { aspectScoreId: string; followUpNote: string | null }[];
  }
) {
  const existing = await db.bkAssessmentSubmission.findUnique({
    where: { id: submissionId },
    select: { id: true, assessmentId: true },
  });
  if (!existing) throw new Error('Data hasil asesmen tidak ditemukan');
  const { session } = await assertBkAssessmentAccess(existing.assessmentId);

  await db.$transaction(async (tx) => {
    await tx.bkAssessmentSubmission.update({
      where: { id: submissionId },
      data: {
        reviewStatus: data.reviewStatus,
        validityStatus: data.validityStatus,
        overallFollowUpNote: data.overallFollowUpNote?.trim() || null,
        reviewedById: session.user.id,
        reviewedAt: new Date(),
      },
    });

    if (data.aspectFollowUps && data.aspectFollowUps.length > 0) {
      for (const item of data.aspectFollowUps) {
        await tx.bkAssessmentAspectScore.updateMany({
          where: { id: item.aspectScoreId, submissionId },
          data: { followUpNote: item.followUpNote?.trim() || null },
        });
      }
    }
  });

  revalidatePath(`/[locale]/counselor/assessments/${existing.assessmentId}/recap`, 'page');
  revalidatePath(`/[locale]/counselor/assessments/${existing.assessmentId}/submissions/${submissionId}`, 'page');
  return { success: true };
}

export async function linkBkSubmissionToUser(submissionId: string, userId: string | null) {
  const existing = await db.bkAssessmentSubmission.findUnique({
    where: { id: submissionId },
    select: { id: true, assessmentId: true },
  });
  if (!existing) throw new Error('Data hasil asesmen tidak ditemukan');
  const { schoolId } = await assertBkAssessmentAccess(existing.assessmentId);

  if (userId) {
    const student = await db.user.findFirst({
      where: { id: userId, schoolId, role: 'STUDENT' },
      select: { id: true },
    });
    if (!student) throw new Error('Akun murid tidak ditemukan di sekolah ini');
  }

  await db.bkAssessmentSubmission.update({
    where: { id: submissionId },
    data: { userId },
  });

  revalidatePath(`/[locale]/counselor/assessments/${existing.assessmentId}/recap`, 'page');
  return { success: true };
}

export async function listStudentBkAssessments() {
  const session = await requireAuth();
  if (session.user.role !== 'STUDENT' || !session.user.schoolId) {
    throw new Error('Akses khusus murid');
  }

  const memberships = await db.cohortMember.findMany({
    where: { userId: session.user.id },
    select: { cohortId: true },
  });
  const cohortIds = memberships.map((m) => m.cohortId);

  const assessments = await db.bkAssessment.findMany({
    where: {
      schoolId: session.user.schoolId,
      accessMode: 'INTERNAL',
      status: 'PUBLISHED',
      OR: [
        { cohortAccess: { none: {} } },
        ...(cohortIds.length > 0 ? [{ cohortAccess: { some: { cohortId: { in: cohortIds } } } }] : []),
      ],
    },
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { questions: true } },
      submissions: {
        where: { userId: session.user.id, validityStatus: 'VALID' },
        orderBy: { submittedAt: 'desc' },
        select: { id: true, submittedAt: true, totalScore: true, maxTotalScore: true, categoryLabel: true },
      },
    },
  });

  return assessments;
}

export async function getStudentBkAssessmentForRun(assessmentId: string) {
  const session = await requireAuth();
  if (session.user.role !== 'STUDENT' || !session.user.schoolId) {
    throw new Error('Akses khusus murid');
  }

  const assessment = await db.bkAssessment.findUnique({
    where: { id: assessmentId },
    include: {
      school: { select: { name: true, logo: true } },
      sections: { orderBy: { order: 'asc' } },
      aspects: { orderBy: { order: 'asc' } },
      questions: { orderBy: [{ order: 'asc' }] },
      cohortAccess: { select: { cohortId: true } },
      submissions: {
        where: { userId: session.user.id, validityStatus: 'VALID' },
        orderBy: { submittedAt: 'desc' },
        take: 1,
        select: { id: true, submittedAt: true, totalScore: true, maxTotalScore: true, totalPercentage: true, categoryLabel: true, categoryDescription: true },
      },
    },
  });

  if (!assessment || assessment.schoolId !== session.user.schoolId || assessment.accessMode !== 'INTERNAL' || assessment.status !== 'PUBLISHED') {
    throw new Error('Asesmen tidak tersedia');
  }

  if (assessment.cohortAccess.length > 0) {
    const allowedIds = assessment.cohortAccess.map((c) => c.cohortId);
    const member = await db.cohortMember.findFirst({
      where: { userId: session.user.id, cohortId: { in: allowedIds } },
      select: { id: true },
    });
    if (!member) throw new Error('Anda tidak termasuk dalam kelompok target asesmen ini');
  }

  return assessment;
}

export async function submitInternalBkAssessment(
  assessmentId: string,
  answers: SubmittedAnswerInput[]
) {
  const session = await requireAuth();
  if (session.user.role !== 'STUDENT' || !session.user.schoolId) {
    throw new Error('Akses khusus murid');
  }

  const assessment = await db.bkAssessment.findUnique({
    where: { id: assessmentId },
    include: {
      aspects: { orderBy: { order: 'asc' } },
      questions: { orderBy: [{ order: 'asc' }] },
      scoreBands: { orderBy: [{ order: 'asc' }] },
      cohortAccess: { select: { cohortId: true } },
    },
  });

  if (!assessment || assessment.schoolId !== session.user.schoolId || assessment.accessMode !== 'INTERNAL' || assessment.status !== 'PUBLISHED') {
    throw new Error('Asesmen tidak tersedia atau sudah ditutup');
  }

  const now = new Date();
  if (assessment.opensAt && now < assessment.opensAt) {
    throw new Error('Asesmen belum dibuka');
  }
  if (assessment.closesAt && now > assessment.closesAt) {
    throw new Error('Batas waktu pengisian asesmen telah berakhir');
  }

  if (!assessment.allowMultipleInternal) {
    const existing = await db.bkAssessmentSubmission.findFirst({
      where: { assessmentId, userId: session.user.id, validityStatus: 'VALID' },
      select: { id: true },
    });
    if (existing) {
      throw new Error('Anda sudah mengisi asesmen ini sebelumnya');
    }
  }

  const computed = computeBkAssessmentScore({
    aspects: assessment.aspects,
    questions: assessment.questions,
    scoreBands: assessment.scoreBands,
    submittedAnswers: answers,
  });

  const existingValid = await db.bkAssessmentSubmission.findMany({
    where: { assessmentId, validityStatus: 'VALID' },
    select: { respondentName: true, originSchool: true, registrationNumber: true },
  });

  const studentRecord = await db.user.findUnique({
    where: { id: session.user.id },
    select: { nis: true },
  });

  const duplicate = isDuplicateCandidate(existingValid, {
    respondentName: session.user.name,
    registrationNumber: studentRecord?.nis ?? null,
  });

  const created = await db.$transaction(async (tx) => {
    const sub = await tx.bkAssessmentSubmission.create({
      data: {
        assessmentId,
        userId: session.user.id,
        respondentName: session.user.name,
        registrationNumber: studentRecord?.nis || null,
        totalScore: computed.totalScore,
        maxTotalScore: computed.maxTotalScore,
        totalPercentage: computed.totalPercentage,
        categoryLabel: computed.categoryLabel,
        categoryDescription: computed.categoryDescription,
        overallFollowUpNote: computed.defaultOverallRecommendation,
        isPotentialDuplicate: duplicate,
        answers: {
          createMany: {
            data: computed.answers,
          },
        },
        aspectScores: {
          createMany: {
            data: computed.aspectScores,
          },
        },
      },
    });

    if (!assessment.isStructureLocked) {
      await tx.bkAssessment.update({
        where: { id: assessmentId },
        data: { isStructureLocked: true },
      });
    }

    return sub;
  });

  revalidatePath('/[locale]/student/assessments', 'page');
  return {
    success: true,
    submissionId: created.id,
    showResult: assessment.showResultToRespondent,
    completionMessage: assessment.completionMessage,
    result: assessment.showResultToRespondent
      ? {
          totalScore: computed.totalScore,
          maxTotalScore: computed.maxTotalScore,
          totalPercentage: computed.totalPercentage,
          categoryLabel: computed.categoryLabel,
          categoryDescription: computed.categoryDescription,
          aspectScores: computed.aspectScores,
        }
      : null,
  };
}

export async function createBkAssessmentFromPpdbTemplateSafe(periodLabel?: string) {
  return safeAction(() => createBkAssessmentFromPpdbTemplate(periodLabel), 'Gagal membuat instrumen dari template SPMB.');
}

export async function createBlankBkAssessmentSafe(data: Parameters<typeof createBlankBkAssessment>[0]) {
  return safeAction(() => createBlankBkAssessment(data), 'Gagal membuat asesmen BK baru.');
}

export async function cloneBkAssessmentSafe(assessmentId: string, newTitle?: string, periodLabel?: string) {
  return safeAction(() => cloneBkAssessment(assessmentId, newTitle, periodLabel), 'Gagal menduplikasi asesmen.');
}

export async function deleteBkAssessmentSafe(assessmentId: string) {
  return safeAction(() => deleteBkAssessment(assessmentId), 'Gagal menghapus asesmen.');
}

export async function updateBkAssessmentMetaSafe(
  assessmentId: string,
  data: Parameters<typeof updateBkAssessmentMeta>[1]
) {
  return safeAction(() => updateBkAssessmentMeta(assessmentId, data), 'Gagal menyimpan pengaturan asesmen.');
}

export async function saveBkAssessmentStructureSafe(
  assessmentId: string,
  payload: Parameters<typeof saveBkAssessmentStructure>[1]
) {
  return safeAction(() => saveBkAssessmentStructure(assessmentId, payload), 'Gagal menyimpan struktur asesmen.');
}

export async function saveBkSubmissionReviewSafe(
  submissionId: string,
  data: Parameters<typeof saveBkSubmissionReview>[1]
) {
  return safeAction(() => saveBkSubmissionReview(submissionId, data), 'Gagal menyimpan tinjauan BK.');
}

export async function linkBkSubmissionToUserSafe(submissionId: string, userId: string | null) {
  return safeAction(() => linkBkSubmissionToUser(submissionId, userId), 'Gagal menautkan akun murid.');
}

export async function submitInternalBkAssessmentSafe(
  assessmentId: string,
  answers: SubmittedAnswerInput[]
) {
  return safeAction(() => submitInternalBkAssessment(assessmentId, answers), 'Gagal mengirim jawaban asesmen.');
}

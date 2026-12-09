import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { Prisma } from '@prisma/client';
import { checkSharedRateLimit } from '@/lib/shared-rate-limit';
import {
  computeBkAssessmentScore,
  isDuplicateCandidate,
  parseIdentityFields,
  SubmittedAnswerInput,
} from '@/lib/bk-assessment-scoring';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const ipAddress = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
  const userAgent = req.headers.get('user-agent')?.slice(0, 300) || null;

  const rateLimit = await checkSharedRateLimit(`bk-public-submit:${slug}:${ipAddress}`, 8, 5 * 60 * 1000);
  if (!rateLimit.success) {
    return NextResponse.json(
      { error: `Terlalu banyak pengiriman dari jaringan ini. Silakan coba lagi dalam ${rateLimit.resetInSeconds} detik.` },
      { status: 429, headers: { 'Retry-After': String(rateLimit.resetInSeconds) } }
    );
  }

  try {
    const body = await req.json();
    const assessment = await db.bkAssessment.findUnique({
      where: { slug },
      include: {
        aspects: { orderBy: { order: 'asc' } },
        questions: { orderBy: [{ order: 'asc' }] },
        scoreBands: { orderBy: [{ order: 'asc' }] },
      },
    });

    if (!assessment || assessment.accessMode !== 'PUBLIC' || assessment.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Asesmen tidak ditemukan atau sudah tidak menerima tanggapan.' }, { status: 404 });
    }

    const now = new Date();
    if (assessment.opensAt && now < assessment.opensAt) {
      return NextResponse.json({ error: 'Asesmen belum dibuka.' }, { status: 403 });
    }
    if (assessment.closesAt && now > assessment.closesAt) {
      return NextResponse.json({ error: 'Batas waktu pengisian asesmen telah berakhir.' }, { status: 403 });
    }

    if (assessment.requireAccessCode) {
      const providedCode = typeof body.accessCode === 'string' ? body.accessCode.trim().toUpperCase() : '';
      if (!assessment.accessCode || providedCode !== assessment.accessCode.trim().toUpperCase()) {
        return NextResponse.json({ error: 'Kode akses tidak sesuai. Periksa kembali kode dari panitia/guru BK.' }, { status: 403 });
      }
    }

    const identityFields = parseIdentityFields(assessment.identityFields);
    const identityInput: Record<string, string> =
      body.identity && typeof body.identity === 'object' ? body.identity : {};

    for (const field of identityFields) {
      const val = String(identityInput[field.key] ?? '').trim();
      if (field.required && !val) {
        return NextResponse.json({ error: `${field.label} wajib diisi.` }, { status: 400 });
      }
      if (val.length > 200) {
        return NextResponse.json({ error: `${field.label} terlalu panjang (maksimal 200 karakter).` }, { status: 400 });
      }
    }

    const respondentName = String(identityInput.fullName ?? '').trim();
    if (!respondentName) {
      return NextResponse.json({ error: 'Nama lengkap wajib diisi.' }, { status: 400 });
    }
    const originSchool = String(identityInput.originSchool ?? '').trim() || null;
    const registrationNumber = String(identityInput.registrationNumber ?? '').trim() || null;

    const answers: SubmittedAnswerInput[] = Array.isArray(body.answers) ? body.answers : [];

    const computed = computeBkAssessmentScore({
      aspects: assessment.aspects,
      questions: assessment.questions,
      scoreBands: assessment.scoreBands,
      submittedAnswers: answers,
    });

    const existingValid = await db.bkAssessmentSubmission.findMany({
      where: { assessmentId: assessment.id, validityStatus: 'VALID' },
      select: { respondentName: true, originSchool: true, registrationNumber: true },
    });

    const duplicate = isDuplicateCandidate(existingValid, {
      respondentName,
      originSchool,
      registrationNumber,
    });

    const submission = await db.$transaction(async (tx) => {
      const created = await tx.bkAssessmentSubmission.create({
        data: {
          assessmentId: assessment.id,
          respondentName,
          originSchool,
          registrationNumber,
          respondentMeta: identityInput as unknown as Prisma.InputJsonValue,
          totalScore: computed.totalScore,
          maxTotalScore: computed.maxTotalScore,
          totalPercentage: computed.totalPercentage,
          categoryLabel: computed.categoryLabel,
          categoryDescription: computed.categoryDescription,
          overallFollowUpNote: computed.defaultOverallRecommendation,
          isPotentialDuplicate: duplicate,
          submitIp: ipAddress,
          userAgent,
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
          where: { id: assessment.id },
          data: { isStructureLocked: true },
        });
      }

      return created;
    });

    return NextResponse.json({
      success: true,
      submissionId: submission.id,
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
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Gagal mengirim jawaban asesmen.' },
      { status: 400 }
    );
  }
}

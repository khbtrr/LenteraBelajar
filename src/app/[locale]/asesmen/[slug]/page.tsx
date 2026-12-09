import { db } from '@/lib/db';
import { notFound } from 'next/navigation';
import { AssessmentRunner } from '@/components/bk-assessment/assessment-runner';
import { Card, CardContent } from '@/components/ui/card';
import { Clock } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function PublicBkAssessmentPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const assessment = await db.bkAssessment.findUnique({
    where: { slug },
    include: {
      school: { select: { name: true, logo: true } },
      sections: { orderBy: { order: 'asc' } },
      aspects: { orderBy: { order: 'asc' } },
      questions: { orderBy: [{ order: 'asc' }] },
    },
  });

  if (!assessment || assessment.accessMode !== 'PUBLIC') {
    notFound();
  }

  const now = new Date();
  const isNotPublished = assessment.status !== 'PUBLISHED';
  const isNotOpenYet = Boolean(assessment.opensAt && now < assessment.opensAt);
  const isClosed = Boolean(assessment.closesAt && now > assessment.closesAt);

  if (isNotPublished || isNotOpenYet || isClosed) {
    return (
      <main className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <Card className="mx-auto max-w-lg w-full border-slate-200 dark:border-slate-800">
          <CardContent className="p-8 text-center space-y-3">
            <Clock className="h-10 w-10 mx-auto text-[#002446] dark:text-slate-300" />
            <h1 className="text-lg font-bold text-[#002446] dark:text-white">{assessment.title}</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isNotOpenYet
                ? `Asesmen ini baru akan dibuka pada ${assessment.opensAt!.toLocaleString('id-ID', {
                    timeZone: 'Asia/Jakarta',
                    dateStyle: 'long',
                    timeStyle: 'short',
                  })} WIB.`
                : 'Pengisian asesmen ini sedang ditutup. Silakan hubungi panitia atau guru BK sekolah.'}
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }

  const aspectNameMap = new Map(assessment.aspects.map((a) => [a.id, a.name]));

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <AssessmentRunner
        mode="PUBLIC"
        assessment={{
          id: assessment.id,
          slug: assessment.slug,
          title: assessment.title,
          periodLabel: assessment.periodLabel,
          schoolName: assessment.school.name,
          schoolLogo: assessment.school.logo,
          purposeText: assessment.purposeText,
          usageDisclaimer: assessment.usageDisclaimer,
          instructionsText: assessment.instructionsText,
          scaleLegendText: assessment.scaleLegendText,
          followUpPolicyText: assessment.followUpPolicyText,
          completionMessage: assessment.completionMessage,
          requireAccessCode: assessment.requireAccessCode,
          identityFields: assessment.identityFields,
          sections: assessment.sections,
          questions: assessment.questions.map((q) => ({
            ...q,
            aspectName: q.aspectId ? (aspectNameMap.get(q.aspectId) ?? null) : null,
          })),
        }}
      />
    </main>
  );
}

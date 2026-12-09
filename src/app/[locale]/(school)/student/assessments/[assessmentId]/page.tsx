import { requireAuth } from '@/lib/auth-utils';
import { getStudentBkAssessmentForRun } from '@/lib/actions/bk-assessment';
import { AssessmentRunner } from '@/components/bk-assessment/assessment-runner';

export const dynamic = 'force-dynamic';

export default async function StudentBkAssessmentRunPage({
  params,
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  const { assessmentId } = await params;
  const session = await requireAuth();
  const assessment = await getStudentBkAssessmentForRun(assessmentId);

  const aspectNameMap = new Map(assessment.aspects.map((a) => [a.id, a.name]));
  const alreadyDone = !assessment.allowMultipleInternal && assessment.submissions.length > 0;

  return (
    <AssessmentRunner
      mode="INTERNAL"
      studentName={session.user.name}
      alreadySubmittedMessage={
        alreadyDone
          ? assessment.completionMessage ||
            'Anda sudah mengisi asesmen ini. Terima kasih atas partisipasi Anda.'
          : null
      }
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
        requireAccessCode: false,
        identityFields: assessment.identityFields,
        sections: assessment.sections,
        questions: assessment.questions.map((q) => ({
          ...q,
          aspectName: q.aspectId ? (aspectNameMap.get(q.aspectId) ?? null) : null,
        })),
      }}
    />
  );
}

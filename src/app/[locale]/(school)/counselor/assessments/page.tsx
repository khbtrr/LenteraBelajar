import { listBkAssessments } from '@/lib/actions/bk-assessment';
import { CounselorAssessmentsClient } from './client';

export const dynamic = 'force-dynamic';

export default async function CounselorAssessmentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const assessments = await listBkAssessments();

  return <CounselorAssessmentsClient locale={locale} initialAssessments={assessments} />;
}

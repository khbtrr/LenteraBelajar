import { getBkSubmissionDetail } from '@/lib/actions/bk-assessment';
import { BkSubmissionDetailClient } from './client';

export const dynamic = 'force-dynamic';

export default async function BkSubmissionDetailPage({
  params,
}: {
  params: Promise<{ locale: string; assessmentId: string; submissionId: string }>;
}) {
  const { locale, assessmentId, submissionId } = await params;
  const submission = await getBkSubmissionDetail(submissionId);

  return (
    <BkSubmissionDetailClient
      locale={locale}
      assessmentId={assessmentId}
      submission={submission}
    />
  );
}

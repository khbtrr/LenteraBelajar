import { getBkRecapData } from '@/lib/actions/bk-assessment';
import { BkRecapClient } from './client';

export const dynamic = 'force-dynamic';

export default async function BkAssessmentRecapPage({
  params,
}: {
  params: Promise<{ locale: string; assessmentId: string }>;
}) {
  const { locale, assessmentId } = await params;
  const { assessment, submissions, schoolStudents } = await getBkRecapData(assessmentId);

  return (
    <BkRecapClient
      locale={locale}
      assessment={assessment}
      initialSubmissions={submissions}
      schoolStudents={schoolStudents}
    />
  );
}

import { getBkAssessmentForEditor } from '@/lib/actions/bk-assessment';
import { BkAssessmentEditorClient } from './client';

export const dynamic = 'force-dynamic';

export default async function BkAssessmentEditPage({
  params,
}: {
  params: Promise<{ locale: string; assessmentId: string }>;
}) {
  const { locale, assessmentId } = await params;
  const { assessment, cohorts, academicYears } = await getBkAssessmentForEditor(assessmentId);

  return (
    <BkAssessmentEditorClient
      locale={locale}
      assessment={assessment}
      cohorts={cohorts}
      academicYears={academicYears}
    />
  );
}

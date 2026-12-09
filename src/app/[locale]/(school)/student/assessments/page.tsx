import Link from 'next/link';
import { listStudentBkAssessments } from '@/lib/actions/bk-assessment';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ClipboardList, CheckCircle2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function StudentBkAssessmentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const assessments = await listStudentBkAssessments();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[#002446] dark:text-white">Asesmen BK</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Daftar instrumen pemetaan dan angket layanan Bimbingan dan Konseling yang tersedia untuk Anda.
        </p>
      </div>

      {assessments.length === 0 ? (
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-10 text-center space-y-2">
            <ClipboardList className="h-10 w-10 mx-auto text-slate-400" />
            <h2 className="text-base font-semibold text-slate-800 dark:text-slate-200">
              Belum ada asesmen BK yang dibuka
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Jika guru BK menerbitkan angket atau pemetaan baru untuk kelas Anda, daftarnya akan muncul di halaman ini.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {assessments.map((item) => {
            const completed = item.submissions.length > 0;
            return (
              <Card key={item.id} className="border-slate-200 dark:border-slate-800">
                <CardContent className="p-5 flex flex-col justify-between gap-4 h-full">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      {item.periodLabel && (
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {item.periodLabel}
                        </span>
                      )}
                      {completed ? (
                        <Badge className="bg-emerald-600 text-white">
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                          Sudah Diisi
                        </Badge>
                      ) : (
                        <Badge className="bg-[#FF8928] text-white">Belum Diisi</Badge>
                      )}
                    </div>
                    <h2 className="text-base font-semibold text-[#002446] dark:text-white">
                      {item.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item._count.questions} butir pertanyaan
                    </p>
                  </div>

                  <div className="pt-2">
                    <Button asChild className="w-full min-h-[44px] bg-[#002446] hover:bg-[#053561] text-white">
                      <Link href={`/${locale}/student/assessments/${item.id}`}>
                        {completed ? 'Lihat Status Pengisian' : 'Mulai Mengisi'}
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

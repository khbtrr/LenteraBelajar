'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ArrowLeft, Printer, Save, AlertTriangle } from 'lucide-react';
import { BkRecordValidity, BkReviewStatus } from '@prisma/client';
import { saveBkSubmissionReviewSafe } from '@/lib/actions/bk-assessment';

export function BkSubmissionDetailClient({
  locale,
  assessmentId,
  submission,
}: {
  locale: string;
  assessmentId: string;
  submission: any;
}) {
  const router = useRouter();
  const [reviewStatus, setReviewStatus] = useState<BkReviewStatus>(submission.reviewStatus);
  const [validityStatus, setValidityStatus] = useState<BkRecordValidity>(submission.validityStatus);
  const [overallNote, setOverallNote] = useState<string>(submission.overallFollowUpNote ?? '');
  const [aspectNotes, setAspectNotes] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const sc of submission.aspectScores) {
      map[sc.id] = sc.followUpNote ?? '';
    }
    return map;
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const answerByQuestionId = new Map<string, any>(
    submission.answers.map((a: any) => [a.questionId, a])
  );

  const nonScoredSections = submission.assessment.sections.filter((s: any) => !s.isScored);
  const totalBands = submission.assessment.scoreBands.filter((b: any) => b.aspectId === null);

  async function handleSaveReview() {
    setSaving(true);
    setNotice(null);
    try {
      const res = await saveBkSubmissionReviewSafe(submission.id, {
        reviewStatus,
        validityStatus,
        overallFollowUpNote: overallNote,
        aspectFollowUps: submission.aspectScores.map((sc: any) => ({
          aspectScoreId: sc.id,
          followUpNote: aspectNotes[sc.id] ?? '',
        })),
      });
      if (!res.ok) {
        setNotice({ type: 'error', text: res.error });
        return;
      }
      setNotice({ type: 'success', text: 'Hasil tinjauan dan catatan tindak lanjut BK berhasil disimpan.' });
      router.refresh();
    } catch (e) {
      setNotice({ type: 'error', text: e instanceof Error ? e.message : 'Gagal menyimpan catatan BK.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header & Aksi */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
        <Link
          href={`/${locale}/counselor/assessments/${assessmentId}/recap`}
          className="inline-flex items-center text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#002446]"
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" />
          Kembali ke Rekapitulasi (Tab 4)
        </Link>

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={() => window.print()} className="min-h-[40px]">
            <Printer className="h-4 w-4 mr-1.5" />
            Cetak / Simpan PDF
          </Button>
          <Button
            type="button"
            onClick={handleSaveReview}
            disabled={saving}
            className="min-h-[40px] bg-[#002446] hover:bg-[#053561] text-white"
          >
            <Save className="h-4 w-4 mr-1.5" />
            {saving ? 'Menyimpan...' : 'Simpan Tinjauan BK'}
          </Button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`print:hidden rounded-lg border px-4 py-3 text-sm ${
            notice.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {submission.isPotentialDuplicate && (
        <div className="print:hidden flex items-center gap-2.5 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Sistem mendeteksi potensi pengisian ganda untuk responden ini. Anda dapat mengubah status validitas data menjadi Duplikat di bawah jika diperlukan.
          </span>
        </div>
      )}

      {/* Kop Laporan Individual (Tab 3) */}
      <Card className="border-slate-200 dark:border-slate-800">
        <CardHeader className="border-b border-slate-100 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500">{submission.assessment.school.name}</p>
          <CardTitle className="text-xl text-[#002446] dark:text-white">
            Hasil Pemetaan dan Rekomendasi Tindak Lanjut BK
          </CardTitle>
          <p className="text-xs text-slate-500">{submission.assessment.title}</p>
        </CardHeader>
        <CardContent className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Nama Calon Murid / Responden</p>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{submission.respondentName}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Asal Sekolah SMP</p>
            <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">{submission.originSchool || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Nomor Pendaftaran</p>
            <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">{submission.registrationNumber || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Tanggal Pengisian</p>
            <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
              {new Date(submission.submittedAt).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Tabel Skor per Aspek & Total (Tab 3) */}
      <Card className="border-slate-200 dark:border-slate-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-[#002446] dark:text-white">Ringkasan Skor per Aspek</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 dark:bg-slate-900">
                <TableHead>Aspek</TableHead>
                <TableHead className="text-center">Skor Diperoleh</TableHead>
                <TableHead className="text-center">Skor Maksimal</TableHead>
                <TableHead className="text-center">Persentase</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {submission.aspectScores.map((sc: any) => (
                <TableRow key={sc.id}>
                  <TableCell className="font-medium text-slate-800 dark:text-slate-200">
                    {sc.aspectName}
                    {sc.bandLabel && (
                      <Badge variant="outline" className="ml-2 text-[11px]">
                        {sc.bandLabel}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-center font-semibold">{sc.score}</TableCell>
                  <TableCell className="text-center text-slate-500">{sc.maxScore}</TableCell>
                  <TableCell className="text-center font-medium">{sc.percentage}%</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-slate-50 dark:bg-slate-900 font-bold">
                <TableCell className="text-[#002446] dark:text-white">Total</TableCell>
                <TableCell className="text-center text-[#002446] dark:text-white">{submission.totalScore}</TableCell>
                <TableCell className="text-center text-[#002446] dark:text-white">{submission.maxTotalScore}</TableCell>
                <TableCell className="text-center text-[#002446] dark:text-white">{submission.totalPercentage}%</TableCell>
              </TableRow>
            </TableBody>
          </Table>

          {submission.categoryLabel && (
            <div className="p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1">
              <p className="text-xs font-medium text-slate-500">Kategori Pemetaan Awal</p>
              <p className="text-base font-bold text-[#002446] dark:text-white">{submission.categoryLabel}</p>
              {submission.categoryDescription && (
                <p className="text-sm text-slate-600 dark:text-slate-300">{submission.categoryDescription}</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Jawaban Bagian B — Kebutuhan Dukungan Belajar (Kualitatif) */}
      {nonScoredSections.map((sec: any) => {
        const secQuestions = submission.assessment.questions.filter((q: any) => q.sectionId === sec.id);
        if (secQuestions.length === 0) return null;

        return (
          <Card key={sec.id} className="border-slate-200 dark:border-slate-800">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-[#002446] dark:text-white">{sec.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {secQuestions.map((q: any, idx: number) => {
                const ans = answerByQuestionId.get(q.id);
                const val = ans?.textValue || ans?.selectedLabel || '';
                return (
                  <div key={q.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {idx + 1}. {q.text}
                    </p>
                    <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line bg-slate-50 dark:bg-slate-900 rounded p-3">
                      {val || <span className="italic text-slate-400">Tidak diisi oleh responden</span>}
                    </p>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        );
      })}

      {/* Form Tindak Lanjut per Aspek & Ringkasan BK (Tab 3 -> Tab 4) */}
      <Card className="border-slate-200 dark:border-slate-800">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-[#002446] dark:text-white">
            Catatan & Rencana Tindak Lanjut BK
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 print:hidden">
            <div className="space-y-1.5">
              <Label htmlFor="rev-status">Status Tinjauan BK</Label>
              <select
                id="rev-status"
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value as BkReviewStatus)}
                className="w-full min-h-[42px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
              >
                <option value="SUBMITTED">Menunggu Tinjauan</option>
                <option value="REVIEWED">Sudah Ditinjau</option>
                <option value="FOLLOWED_UP">Sudah Ditindaklanjuti</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="val-status">Status Validitas Data</Label>
              <select
                id="val-status"
                value={validityStatus}
                onChange={(e) => setValidityStatus(e.target.value as BkRecordValidity)}
                className="w-full min-h-[42px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
              >
                <option value="VALID">Valid (Masuk Rekapitulasi)</option>
                <option value="DUPLICATE">Duplikat (Dikecualikan dari Rekap)</option>
                <option value="ARCHIVED">Diarsipkan</option>
              </select>
            </div>
          </div>

          <div className="space-y-3">
            <Label className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Tindak Lanjut per Aspek
            </Label>
            {submission.aspectScores.map((sc: any) => (
              <div key={sc.id} className="space-y-1">
                <Label htmlFor={`asp-note-${sc.id}`} className="text-xs text-slate-600 dark:text-slate-400">
                  {sc.aspectName} ({sc.score}/{sc.maxScore} - {sc.percentage}%)
                </Label>
                <textarea
                  id={`asp-note-${sc.id}`}
                  rows={2}
                  value={aspectNotes[sc.id] ?? ''}
                  onChange={(e) => setAspectNotes((prev) => ({ ...prev, [sc.id]: e.target.value }))}
                  placeholder="Tuliskan rencana tindak lanjut BK untuk aspek ini..."
                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                />
              </div>
            ))}
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Label htmlFor="overall-note" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Ringkasan Tindak Lanjut BK (Tampil di Tabel Rekapitulasi Tab 4)
            </Label>
            <textarea
              id="overall-note"
              rows={3}
              value={overallNote}
              onChange={(e) => setOverallNote(e.target.value)}
              placeholder="Tuliskan ringkasan rekomendasi layanan BK untuk calon murid ini..."
              className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end print:hidden">
            <Button
              type="button"
              onClick={handleSaveReview}
              disabled={saving}
              className="min-h-[44px] bg-[#002446] hover:bg-[#053561] text-white px-6"
            >
              <Save className="h-4 w-4 mr-2" />
              {saving ? 'Menyimpan...' : 'Simpan Tinjauan BK'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Tabel Referensi Kategori Skor */}
      {totalBands.length > 0 && (
        <Card className="border-slate-200 dark:border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-slate-700 dark:text-slate-300">
              Acuan Kategori Total Skor
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 dark:bg-slate-900">
                  <TableHead className="w-32">Total Skor</TableHead>
                  <TableHead className="w-48">Kategori</TableHead>
                  <TableHead>Keterangan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {totalBands.map((band: any) => (
                  <TableRow key={band.id}>
                    <TableCell className="text-xs font-medium">
                      {band.minScore} - {band.maxScore}
                    </TableCell>
                    <TableCell className="text-xs font-semibold">{band.label}</TableCell>
                    <TableCell className="text-xs text-slate-600 dark:text-slate-300">
                      {band.description || '-'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

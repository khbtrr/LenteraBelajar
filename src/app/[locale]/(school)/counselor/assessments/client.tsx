'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Plus,
  FileSpreadsheet,
  Pencil,
  Copy,
  Trash2,
  Link2,
  Check,
  ClipboardList,
  AlertTriangle,
  BookTemplate,
} from 'lucide-react';
import {
  cloneBkAssessmentSafe,
  createBlankBkAssessmentSafe,
  createBkAssessmentFromPpdbTemplateSafe,
  deleteBkAssessmentSafe,
} from '@/lib/actions/bk-assessment';
import { BkAccessMode, BkAssessmentStatus } from '@prisma/client';

interface AssessmentListItem {
  id: string;
  title: string;
  slug: string;
  periodLabel: string | null;
  accessMode: BkAccessMode;
  status: BkAssessmentStatus;
  isStructureLocked: boolean;
  createdAt: Date | string;
  academicYear: { id: string; name: string } | null;
  creator: { id: string; name: string };
  _count: { questions: number; aspects: number; submissions: number };
  validSubmissionCount: number;
  pendingReviewCount: number;
  duplicateFlagCount: number;
}

const statusLabel: Record<BkAssessmentStatus, { text: string; className: string }> = {
  DRAFT: { text: 'Draft', className: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200' },
  PUBLISHED: { text: 'Aktif / Dibuka', className: 'bg-emerald-600 text-white' },
  CLOSED: { text: 'Ditutup', className: 'bg-amber-600 text-white' },
  ARCHIVED: { text: 'Diarsipkan', className: 'bg-slate-500 text-white' },
};

export function CounselorAssessmentsClient({
  locale,
  initialAssessments,
}: {
  locale: string;
  initialAssessments: AssessmentListItem[];
}) {
  const router = useRouter();
  const [assessments, setAssessments] = useState(initialAssessments);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isNewOpen, setIsNewOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPeriod, setNewPeriod] = useState('SPMB 2027');
  const [newMode, setNewMode] = useState<BkAccessMode>('PUBLIC');

  const [isTemplateOpen, setIsTemplateOpen] = useState(false);
  const [templatePeriod, setTemplatePeriod] = useState('SPMB 2027');

  async function handleCreateFromTemplate() {
    setBusyAction('template');
    setErrorMsg(null);
    try {
      const res = await createBkAssessmentFromPpdbTemplateSafe(templatePeriod);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setIsTemplateOpen(false);
      router.push(`/${locale}/counselor/assessments/${res.data.id}/edit`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal membuat instrumen dari template.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateBlank() {
    if (!newTitle.trim()) {
      setErrorMsg('Judul asesmen wajib diisi.');
      return;
    }
    setBusyAction('blank');
    setErrorMsg(null);
    try {
      const res = await createBlankBkAssessmentSafe({
        title: newTitle,
        periodLabel: newPeriod,
        accessMode: newMode,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setIsNewOpen(false);
      setNewTitle('');
      router.push(`/${locale}/counselor/assessments/${res.data.id}/edit`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal membuat asesmen baru.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClone(item: AssessmentListItem) {
    setBusyAction(`clone:${item.id}`);
    setErrorMsg(null);
    try {
      const res = await cloneBkAssessmentSafe(item.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      router.push(`/${locale}/counselor/assessments/${res.data.id}/edit`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal menduplikasi asesmen.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDelete(item: AssessmentListItem) {
    const confirmed = window.confirm(
      `Hapus asesmen "${item.title}" beserta seluruh ${item.validSubmissionCount} data tanggapannya? Tindakan ini tidak dapat dibatalkan.`
    );
    if (!confirmed) return;

    setBusyAction(`delete:${item.id}`);
    setErrorMsg(null);
    try {
      const res = await deleteBkAssessmentSafe(item.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setAssessments((prev) => prev.filter((a) => a.id !== item.id));
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal menghapus asesmen.');
    } finally {
      setBusyAction(null);
    }
  }

  function handleCopyPublicLink(item: AssessmentListItem) {
    const url = `${window.location.origin}/${locale}/asesmen/${item.slug}`;
    navigator.clipboard.writeText(url);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#002446] dark:text-white">
            Asesmen Non-Kognitif & Pemetaan BK
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Kelola angket pemetaan awal SPMB dan instrumen asesmen BK berkala untuk perencanaan layanan dukungan murid.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsTemplateOpen(true)}
            className="min-h-[44px] border-[#002446] text-[#002446] hover:bg-[#002446]/5 dark:border-slate-600 dark:text-slate-200"
          >
            <BookTemplate className="h-4 w-4 mr-2" />
            Gunakan Template SPMB
          </Button>
          <Button
            type="button"
            onClick={() => setIsNewOpen(true)}
            className="min-h-[44px] bg-[#002446] hover:bg-[#053561] text-white"
          >
            <Plus className="h-4 w-4 mr-2" />
            Buat Asesmen Baru
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {assessments.length === 0 ? (
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-10 text-center space-y-4">
            <ClipboardList className="h-12 w-12 mx-auto text-slate-400" />
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-lg font-semibold text-[#002446] dark:text-white">
                Belum ada instrumen asesmen BK
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Mulai cepat dengan template Instrumen Pemetaan Awal SPMB (33 pernyataan, 6 aspek, 6 pertanyaan dukungan belajar), atau buat instrumen kosong sesuai kebutuhan BK.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <Button
                type="button"
                onClick={() => setIsTemplateOpen(true)}
                className="min-h-[44px] bg-[#FF8928] hover:bg-[#ea580c] text-white font-semibold"
              >
                <BookTemplate className="h-4 w-4 mr-2" />
                Buat dari Template SPMB
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsNewOpen(true)}
                className="min-h-[44px]"
              >
                Buat Asesmen Kosong
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {assessments.map((item) => {
            const st = statusLabel[item.status];
            return (
              <Card key={item.id} className="border-slate-200 dark:border-slate-800">
                <CardContent className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={st.className}>{st.text}</Badge>
                      <Badge variant="outline" className="text-xs">
                        {item.accessMode === 'PUBLIC' ? 'Publik (SPMB / Tanpa Login)' : 'Internal (Murid Login)'}
                      </Badge>
                      {item.periodLabel && (
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Periode: {item.periodLabel}
                        </span>
                      )}
                    </div>

                    <h2 className="text-lg font-semibold text-[#002446] dark:text-white truncate">
                      {item.title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span>{item._count.aspects} aspek</span>
                      <span>{item._count.questions} butir pertanyaan</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {item.validSubmissionCount} tanggapan valid
                      </span>
                      {item.pendingReviewCount > 0 && (
                        <span className="font-semibold text-[#ea580c]">
                          {item.pendingReviewCount} menunggu tinjauan BK
                        </span>
                      )}
                      {item.duplicateFlagCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {item.duplicateFlagCount} potensi duplikat
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.accessMode === 'PUBLIC' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleCopyPublicLink(item)}
                        className="min-h-[40px]"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="h-4 w-4 mr-1.5 text-emerald-600" />
                            Tautan Disalin
                          </>
                        ) : (
                          <>
                            <Link2 className="h-4 w-4 mr-1.5" />
                            Salin Tautan Publik
                          </>
                        )}
                      </Button>
                    )}

                    <Button asChild size="sm" className="min-h-[40px] bg-[#002446] hover:bg-[#053561] text-white">
                      <Link href={`/${locale}/counselor/assessments/${item.id}/recap`}>
                        <FileSpreadsheet className="h-4 w-4 mr-1.5" />
                        Rekap & Tinjauan
                      </Link>
                    </Button>

                    <Button asChild variant="outline" size="sm" className="min-h-[40px]">
                      <Link href={`/${locale}/counselor/assessments/${item.id}/edit`}>
                        <Pencil className="h-4 w-4 mr-1.5" />
                        Kelola Instrumen
                      </Link>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyAction === `clone:${item.id}`}
                      onClick={() => handleClone(item)}
                      title="Duplikat instrumen untuk periode atau kelas lain"
                      className="min-h-[40px]"
                    >
                      <Copy className="h-4 w-4" />
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyAction === `delete:${item.id}`}
                      onClick={() => handleDelete(item)}
                      title="Hapus asesmen"
                      className="min-h-[40px] text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Dialog Template SPMB */}
      <Dialog open={isTemplateOpen} onOpenChange={setIsTemplateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buat dari Template SPMB SMA Plus PGRI Cibinong</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm text-slate-600 dark:text-slate-300">
            <p>
              Template ini langsung menyiapkan 33 pernyataan Bagian A (6 aspek, skala 1-4, skor maksimal 132), 6 pertanyaan reflektif Bagian B (tanpa skor), panduan pengisian, dan 4 kategori rentang skor.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="template-period">Label Periode / Tahun SPMB</Label>
              <Input
                id="template-period"
                value={templatePeriod}
                onChange={(e) => setTemplatePeriod(e.target.value)}
                placeholder="Contoh: SPMB 2027"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsTemplateOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={handleCreateFromTemplate}
              disabled={busyAction === 'template'}
              className="bg-[#002446] hover:bg-[#053561] text-white"
            >
              {busyAction === 'template' ? 'Menyiapkan...' : 'Buat Instrumen'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Buat Kosong */}
      <Dialog open={isNewOpen} onOpenChange={setIsNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buat Asesmen BK Baru</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="new-title">Judul Asesmen</Label>
              <Input
                id="new-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Contoh: Angket Kesiapan Belajar Kelas X"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-period">Periode (Opsional)</Label>
              <Input
                id="new-period"
                value={newPeriod}
                onChange={(e) => setNewPeriod(e.target.value)}
                placeholder="Contoh: Semester Ganjil 2026/2027"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-mode">Mode Akses Responden</Label>
              <select
                id="new-mode"
                value={newMode}
                onChange={(e) => setNewMode(e.target.value as BkAccessMode)}
                className="w-full min-h-[42px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
              >
                <option value="PUBLIC">Publik (Calon Murid SPMB / Tanpa Login)</option>
                <option value="INTERNAL">Internal (Murid Aktif Login)</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsNewOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={handleCreateBlank}
              disabled={busyAction === 'blank'}
              className="bg-[#002446] hover:bg-[#053561] text-white"
            >
              {busyAction === 'blank' ? 'Menyimpan...' : 'Buat & Lanjut Edit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

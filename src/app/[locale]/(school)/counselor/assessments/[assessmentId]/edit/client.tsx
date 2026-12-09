'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  Lock,
  Copy,
  Check,
  Link2,
  FileSpreadsheet,
  ArrowUpDown,
} from 'lucide-react';
import {
  BkAccessMode,
  BkAssessmentStatus,
  BkQuestionType,
} from '@prisma/client';
import {
  BkIdentityField,
  BkOption,
  DEFAULT_LIKERT_4_OPTIONS,
  parseBkOptions,
  parseIdentityFields,
} from '@/lib/bk-assessment-scoring';
import {
  cloneBkAssessmentSafe,
  saveBkAssessmentStructureSafe,
  updateBkAssessmentMetaSafe,
} from '@/lib/actions/bk-assessment';

interface EditorProps {
  locale: string;
  assessment: any;
  cohorts: { id: string; name: string }[];
  academicYears: { id: string; name: string; status: string }[];
}

interface LocalSection {
  tempId: string;
  title: string;
  description: string;
  isScored: boolean;
}

interface LocalAspect {
  tempId: string;
  name: string;
  shortName: string;
  description: string;
}

interface LocalQuestion {
  tempId: string;
  sectionTempId: string;
  aspectTempId: string;
  type: BkQuestionType;
  text: string;
  helpText: string;
  isRequired: boolean;
  isScored: boolean;
  options: BkOption[];
}

interface LocalScoreBand {
  tempId: string;
  aspectTempId: string; // '' means Total Score
  minScore: number;
  maxScore: number;
  isPercentage: boolean;
  label: string;
  description: string;
  defaultRecommendation: string;
  colorToken: string;
}

function toDatetimeLocal(value: Date | string | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function BkAssessmentEditorClient({
  locale,
  assessment,
  cohorts,
  academicYears,
}: EditorProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'meta' | 'identity' | 'questions' | 'bands'>('meta');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Meta & Guide state
  const [title, setTitle] = useState<string>(assessment.title);
  const [slug, setSlug] = useState<string>(assessment.slug);
  const [periodLabel, setPeriodLabel] = useState<string>(assessment.periodLabel ?? '');
  const [academicYearId, setAcademicYearId] = useState<string>(assessment.academicYearId ?? '');
  const [accessMode, setAccessMode] = useState<BkAccessMode>(assessment.accessMode);
  const [status, setStatus] = useState<BkAssessmentStatus>(assessment.status);
  const [opensAt, setOpensAt] = useState<string>(toDatetimeLocal(assessment.opensAt));
  const [closesAt, setClosesAt] = useState<string>(toDatetimeLocal(assessment.closesAt));
  const [requireAccessCode, setRequireAccessCode] = useState<boolean>(assessment.requireAccessCode);
  const [accessCode, setAccessCode] = useState<string>(assessment.accessCode ?? '');
  const [showResultToRespondent, setShowResultToRespondent] = useState<boolean>(assessment.showResultToRespondent);
  const [allowMultipleInternal, setAllowMultipleInternal] = useState<boolean>(assessment.allowMultipleInternal);
  const [selectedCohortIds, setSelectedCohortIds] = useState<string[]>(
    assessment.cohortAccess.map((c: { cohortId: string }) => c.cohortId)
  );

  // Tab 1 Guide texts
  const [purposeText, setPurposeText] = useState<string>(assessment.purposeText ?? '');
  const [usageDisclaimer, setUsageDisclaimer] = useState<string>(assessment.usageDisclaimer ?? '');
  const [instructionsText, setInstructionsText] = useState<string>(assessment.instructionsText ?? '');
  const [scaleLegendText, setScaleLegendText] = useState<string>(assessment.scaleLegendText ?? '');
  const [followUpPolicyText, setFollowUpPolicyText] = useState<string>(assessment.followUpPolicyText ?? '');
  const [completionMessage, setCompletionMessage] = useState<string>(assessment.completionMessage ?? '');

  // Identity fields
  const [identityFields, setIdentityFields] = useState<BkIdentityField[]>(() =>
    parseIdentityFields(assessment.identityFields)
  );

  // Structure state
  const [sections, setSections] = useState<LocalSection[]>(() =>
    assessment.sections.map((s: any) => ({
      tempId: s.id,
      title: s.title,
      description: s.description ?? '',
      isScored: s.isScored,
    }))
  );

  const [aspects, setAspects] = useState<LocalAspect[]>(() =>
    assessment.aspects.map((a: any) => ({
      tempId: a.id,
      name: a.name,
      shortName: a.shortName ?? '',
      description: a.description ?? '',
    }))
  );

  const [questions, setQuestions] = useState<LocalQuestion[]>(() =>
    assessment.questions.map((q: any) => ({
      tempId: q.id,
      sectionTempId: q.sectionId,
      aspectTempId: q.aspectId ?? '',
      type: q.type,
      text: q.text,
      helpText: q.helpText ?? '',
      isRequired: q.isRequired,
      isScored: q.isScored,
      options: parseBkOptions(q.options),
    }))
  );

  const [scoreBands, setScoreBands] = useState<LocalScoreBand[]>(() =>
    assessment.scoreBands.map((b: any) => ({
      tempId: b.id,
      aspectTempId: b.aspectId ?? '',
      minScore: b.minScore,
      maxScore: b.maxScore,
      isPercentage: b.isPercentage,
      label: b.label,
      description: b.description ?? '',
      defaultRecommendation: b.defaultRecommendation ?? '',
      colorToken: b.colorToken ?? 'sky',
    }))
  );

  const isLocked = Boolean(assessment.isStructureLocked);

  async function handleSaveMeta() {
    setSaving(true);
    setNotice(null);
    try {
      const res = await updateBkAssessmentMetaSafe(assessment.id, {
        title,
        slug,
        periodLabel,
        academicYearId: academicYearId || null,
        accessMode,
        status,
        purposeText,
        usageDisclaimer,
        instructionsText,
        scaleLegendText,
        followUpPolicyText,
        completionMessage,
        opensAt: opensAt ? new Date(opensAt).toISOString() : null,
        closesAt: closesAt ? new Date(closesAt).toISOString() : null,
        requireAccessCode,
        accessCode,
        showResultToRespondent,
        allowMultipleInternal,
        identityFields,
        cohortIds: selectedCohortIds,
      });
      if (!res.ok) {
        setNotice({ type: 'error', text: res.error });
        return;
      }
      setNotice({ type: 'success', text: 'Pengaturan dan panduan asesmen berhasil disimpan.' });
      router.refresh();
    } catch (e) {
      setNotice({ type: 'error', text: e instanceof Error ? e.message : 'Gagal menyimpan pengaturan.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveStructure() {
    setSaving(true);
    setNotice(null);
    try {
      const res = await saveBkAssessmentStructureSafe(assessment.id, {
        sections,
        aspects,
        questions: questions.map((q) => ({
          sectionTempId: q.sectionTempId,
          aspectTempId: q.aspectTempId || null,
          type: q.type,
          text: q.text,
          helpText: q.helpText || null,
          isRequired: q.isRequired,
          isScored: q.isScored,
          options: q.options,
        })),
        scoreBands: scoreBands.map((b) => ({
          aspectTempId: b.aspectTempId || null,
          minScore: Number(b.minScore),
          maxScore: Number(b.maxScore),
          isPercentage: b.isPercentage,
          label: b.label,
          description: b.description || null,
          defaultRecommendation: b.defaultRecommendation || null,
          colorToken: b.colorToken || null,
        })),
      });
      if (!res.ok) {
        setNotice({ type: 'error', text: res.error });
        return;
      }
      setNotice({ type: 'success', text: 'Struktur bagian, aspek, pertanyaan, dan rentang skor berhasil disimpan.' });
      router.refresh();
    } catch (e) {
      setNotice({ type: 'error', text: e instanceof Error ? e.message : 'Gagal menyimpan struktur asesmen.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleCloneForRevision() {
    setSaving(true);
    try {
      const res = await cloneBkAssessmentSafe(assessment.id);
      if (!res.ok) {
        setNotice({ type: 'error', text: res.error });
        return;
      }
      router.push(`/${locale}/counselor/assessments/${res.data.id}/edit`);
    } catch (e) {
      setNotice({ type: 'error', text: e instanceof Error ? e.message : 'Gagal menduplikasi asesmen.' });
    } finally {
      setSaving(false);
    }
  }

  function copyPublicUrl() {
    const url = `${window.location.origin}/${locale}/asesmen/${slug}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  function reverseQuestionScores(qTempId: string) {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.tempId !== qTempId || q.options.length < 2) return q;
        const scores = q.options.map((o) => o.score).reverse();
        return {
          ...q,
          options: q.options.map((o, idx) => ({ ...o, score: scores[idx] })),
        };
      })
    );
  }

  const tabs = [
    { id: 'meta', label: 'Pengaturan & Panduan' },
    { id: 'identity', label: 'Identitas Publik' },
    { id: 'questions', label: `Bagian, Aspek & Soal (${questions.length})` },
    { id: 'bands', label: `Rentang Skor (${scoreBands.length})` },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <Link
            href={`/${locale}/counselor/assessments`}
            className="inline-flex items-center text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#002446]"
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1" />
            Kembali ke Daftar Asesmen BK
          </Link>
          <h1 className="text-xl sm:text-2xl font-bold text-[#002446] dark:text-white">
            {title || 'Kelola Instrumen Asesmen'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {accessMode === 'PUBLIC' && (
            <Button type="button" variant="outline" size="sm" onClick={copyPublicUrl} className="min-h-[40px]">
              {copiedLink ? <Check className="h-4 w-4 mr-1.5 text-emerald-600" /> : <Link2 className="h-4 w-4 mr-1.5" />}
              {copiedLink ? 'Tautan Disalin' : 'Salin Tautan Publik'}
            </Button>
          )}
          <Button asChild variant="outline" size="sm" className="min-h-[40px]">
            <Link href={`/${locale}/counselor/assessments/${assessment.id}/recap`}>
              <FileSpreadsheet className="h-4 w-4 mr-1.5" />
              Rekap ({assessment._count.submissions})
            </Link>
          </Button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm ${
            notice.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Tab bar */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#002446] ${
              activeTab === tab.id
                ? 'bg-[#002446] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Pengaturan & Panduan */}
      {activeTab === 'meta' && (
        <div className="space-y-6">
          <Card className="border-slate-200 dark:border-slate-800">
            <CardHeader>
              <CardTitle className="text-base text-[#002446] dark:text-white">Pengaturan Umum & Akses</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <Label htmlFor="ed-title">Judul Instrumen</Label>
                <Input id="ed-title" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ed-period">Label Periode (mis. SPMB 2027)</Label>
                <Input id="ed-period" value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ed-year">Tahun Ajaran (Opsional)</Label>
                <select
                  id="ed-year"
                  value={academicYearId}
                  onChange={(e) => setAcademicYearId(e.target.value)}
                  className="w-full min-h-[40px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                >
                  <option value="">Tidak terikat tahun ajaran</option>
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} ({y.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ed-status">Status Publikasi</Label>
                <select
                  id="ed-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as BkAssessmentStatus)}
                  className="w-full min-h-[40px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                >
                  <option value="DRAFT">Draft (Belum dibuka)</option>
                  <option value="PUBLISHED">Aktif / Dibuka untuk Responden</option>
                  <option value="CLOSED">Ditutup</option>
                  <option value="ARCHIVED">Diarsipkan</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ed-mode">Mode Akses Responden</Label>
                <select
                  id="ed-mode"
                  value={accessMode}
                  onChange={(e) => setAccessMode(e.target.value as BkAccessMode)}
                  className="w-full min-h-[40px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm"
                >
                  <option value="PUBLIC">Publik (SPMB / Tanpa Login)</option>
                  <option value="INTERNAL">Internal (Murid Aktif Login)</option>
                </select>
              </div>

              {accessMode === 'PUBLIC' && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="ed-slug">Slug URL Publik (/asesmen/...)</Label>
                    <Input id="ed-slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requireAccessCode}
                        onChange={(e) => setRequireAccessCode(e.target.checked)}
                      />
                      Wajibkan Kode Akses Pengisian
                    </Label>
                    {requireAccessCode && (
                      <Input
                        value={accessCode}
                        onChange={(e) => setAccessCode(e.target.value)}
                        placeholder="Contoh: SPMB2027"
                        className="uppercase"
                      />
                    )}
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="ed-opens">Waktu Buka (Opsional)</Label>
                <Input id="ed-opens" type="datetime-local" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ed-closes">Waktu Tutup (Opsional)</Label>
                <Input id="ed-closes" type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />
              </div>

              <div className="md:col-span-2 flex flex-col sm:flex-row gap-4 pt-2">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showResultToRespondent}
                    onChange={(e) => setShowResultToRespondent(e.target.checked)}
                  />
                  Tampilkan ringkasan skor & kategori ke responden setelah mengirim (default: tersembunyi)
                </label>

                {accessMode === 'INTERNAL' && (
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowMultipleInternal}
                      onChange={(e) => setAllowMultipleInternal(e.target.checked)}
                    />
                    Izinkan murid mengisi lebih dari satu kali
                  </label>
                )}
              </div>

              {accessMode === 'INTERNAL' && cohorts.length > 0 && (
                <div className="md:col-span-2 space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Label>Target Grup Kohort / Kelas (kosongkan jika untuk semua murid di sekolah)</Label>
                  <div className="flex flex-wrap gap-2">
                    {cohorts.map((cohort) => {
                      const active = selectedCohortIds.includes(cohort.id);
                      return (
                        <button
                          key={cohort.id}
                          type="button"
                          onClick={() =>
                            setSelectedCohortIds((prev) =>
                              active ? prev.filter((id) => id !== cohort.id) : [...prev, cohort.id]
                            )
                          }
                          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#002446] bg-[#002446] text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {cohort.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-slate-200 dark:border-slate-800">
            <CardHeader>
              <CardTitle className="text-base text-[#002446] dark:text-white">
                Konten Halaman Panduan Pengisian (Tab 1)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {[
                { label: 'Tujuan', val: purposeText, set: setPurposeText },
                { label: 'Prinsip Penggunaan / Disclaimer', val: usageDisclaimer, set: setUsageDisclaimer },
                { label: 'Cara Mengisi', val: instructionsText, set: setInstructionsText },
                { label: 'Keterangan Skala Jawaban', val: scaleLegendText, set: setScaleLegendText },
                { label: 'Prinsip Tindak Lanjut BK', val: followUpPolicyText, set: setFollowUpPolicyText },
                { label: 'Pesan Terima Kasih Setelah Mengirim', val: completionMessage, set: setCompletionMessage },
              ].map((item) => (
                <div key={item.label} className="space-y-1.5">
                  <Label>{item.label}</Label>
                  <textarea
                    rows={2}
                    value={item.val}
                    onChange={(e) => item.set(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button
              type="button"
              onClick={handleSaveMeta}
              disabled={saving}
              className="min-h-[44px] bg-[#002446] hover:bg-[#053561] text-white px-6"
            >
              <Save className="h-4 w-4 mr-2" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan & Panduan'}
            </Button>
          </div>
        </div>
      )}

      {/* TAB 2: Identitas Publik */}
      {activeTab === 'identity' && (
        <Card className="border-slate-200 dark:border-slate-800">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base text-[#002446] dark:text-white">
              Konfigurasi Field Identitas Responden (Mode Publik)
            </CardTitle>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setIdentityFields((prev) => [
                  ...prev,
                  {
                    key: `field_${Date.now()}`,
                    label: 'Field Tambahan',
                    placeholder: '',
                    required: false,
                    type: 'text',
                  },
                ])
              }
            >
              <Plus className="h-4 w-4 mr-1" />
              Tambah Field
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Field standar SPMB menggunakan kunci <code>fullName</code>, <code>originSchool</code>, dan <code>registrationNumber</code> agar otomatis muncul di kolom Rekapitulasi Tab 4.
            </p>
            {identityFields.map((field, idx) => (
              <div key={field.key} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <div className="md:col-span-3 space-y-1">
                  <Label className="text-xs">Kunci</Label>
                  <Input
                    value={field.key}
                    disabled={field.key === 'fullName'}
                    onChange={(e) =>
                      setIdentityFields((prev) =>
                        prev.map((f, i) => (i === idx ? { ...f, key: e.target.value } : f))
                      )
                    }
                  />
                </div>
                <div className="md:col-span-4 space-y-1">
                  <Label className="text-xs">Label Tampilan</Label>
                  <Input
                    value={field.label}
                    onChange={(e) =>
                      setIdentityFields((prev) =>
                        prev.map((f, i) => (i === idx ? { ...f, label: e.target.value } : f))
                      )
                    }
                  />
                </div>
                <div className="md:col-span-3 space-y-1">
                  <Label className="text-xs">Placeholder</Label>
                  <Input
                    value={field.placeholder ?? ''}
                    onChange={(e) =>
                      setIdentityFields((prev) =>
                        prev.map((f, i) => (i === idx ? { ...f, placeholder: e.target.value } : f))
                      )
                    }
                  />
                </div>
                <div className="md:col-span-2 flex items-center justify-between gap-2 pb-1">
                  <label className="inline-flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={field.required}
                      disabled={field.key === 'fullName'}
                      onChange={(e) =>
                        setIdentityFields((prev) =>
                          prev.map((f, i) => (i === idx ? { ...f, required: e.target.checked } : f))
                        )
                      }
                    />
                    Wajib
                  </label>
                  {field.key !== 'fullName' && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setIdentityFields((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
            <div className="flex justify-end pt-2">
              <Button
                type="button"
                onClick={handleSaveMeta}
                disabled={saving}
                className="min-h-[44px] bg-[#002446] hover:bg-[#053561] text-white"
              >
                <Save className="h-4 w-4 mr-2" />
                Simpan Konfigurasi Identitas
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 3: Bagian, Aspek & Pertanyaan */}
      {activeTab === 'questions' && (
        <div className="space-y-6">
          {isLocked && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-4 text-sm text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-2.5">
                <Lock className="h-5 w-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Struktur soal dikunci demi keutuhan data historis</p>
                  <p className="text-xs mt-0.5">
                    Asesmen ini sudah memiliki tanggapan responden. Untuk mengubah soal atau bobot, duplikat asesmen ini menjadi instrumen baru.
                  </p>
                </div>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={handleCloneForRevision} disabled={saving}>
                <Copy className="h-4 w-4 mr-1.5" />
                Duplikat Asesmen
              </Button>
            </div>
          )}

          {/* Daftar Bagian */}
          <Card className="border-slate-200 dark:border-slate-800">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base text-[#002446] dark:text-white">Bagian (Section)</CardTitle>
              {!isLocked && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setSections((prev) => [
                      ...prev,
                      { tempId: `sec_${Date.now()}`, title: `Bagian ${prev.length + 1}`, description: '', isScored: true },
                    ])
                  }
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Tambah Bagian
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {sections.map((sec, idx) => (
                <div key={sec.tempId} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <Input
                    disabled={isLocked}
                    value={sec.title}
                    onChange={(e) =>
                      setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s)))
                    }
                    className="md:col-span-5"
                    placeholder="Judul Bagian"
                  />
                  <Input
                    disabled={isLocked}
                    value={sec.description}
                    onChange={(e) =>
                      setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, description: e.target.value } : s)))
                    }
                    className="md:col-span-4"
                    placeholder="Deskripsi singkat (opsional)"
                  />
                  <label className="md:col-span-2 inline-flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      disabled={isLocked}
                      checked={sec.isScored}
                      onChange={(e) =>
                        setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, isScored: e.target.checked } : s)))
                      }
                    />
                    Diberi Skor
                  </label>
                  {!isLocked && sections.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSections((prev) => prev.filter((_, i) => i !== idx))}
                      className="md:col-span-1 text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Daftar Aspek */}
          <Card className="border-slate-200 dark:border-slate-800">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base text-[#002446] dark:text-white">Aspek Pemetaan</CardTitle>
              {!isLocked && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setAspects((prev) => [
                      ...prev,
                      { tempId: `asp_${Date.now()}`, name: `Aspek ${prev.length + 1}`, shortName: '', description: '' },
                    ])
                  }
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Tambah Aspek
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {aspects.map((asp, idx) => (
                <div key={asp.tempId} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <Input
                    disabled={isLocked}
                    value={asp.name}
                    onChange={(e) =>
                      setAspects((prev) => prev.map((a, i) => (i === idx ? { ...a, name: e.target.value } : a)))
                    }
                    className="md:col-span-6"
                    placeholder="Nama lengkap aspek"
                  />
                  <Input
                    disabled={isLocked}
                    value={asp.shortName}
                    onChange={(e) =>
                      setAspects((prev) => prev.map((a, i) => (i === idx ? { ...a, shortName: e.target.value } : a)))
                    }
                    className="md:col-span-5"
                    placeholder="Nama singkat (untuk kolom tabel rekap)"
                  />
                  {!isLocked && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAspects((prev) => prev.filter((_, i) => i !== idx))}
                      className="md:col-span-1 text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Daftar Pertanyaan */}
          <Card className="border-slate-200 dark:border-slate-800">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base text-[#002446] dark:text-white">
                Daftar Pertanyaan ({questions.length})
              </CardTitle>
              {!isLocked && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setQuestions((prev) => [
                      ...prev,
                      {
                        tempId: `q_${Date.now()}`,
                        sectionTempId: sections[0]?.tempId ?? '',
                        aspectTempId: aspects[0]?.tempId ?? '',
                        type: 'LIKERT',
                        text: '',
                        helpText: '',
                        isRequired: true,
                        isScored: true,
                        options: [...DEFAULT_LIKERT_4_OPTIONS],
                      },
                    ])
                  }
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Tambah Pertanyaan
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {questions.map((q, idx) => {
                const isChoice = q.type === 'LIKERT' || q.type === 'SINGLE_CHOICE';
                return (
                  <div key={q.tempId} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="outline">No. {idx + 1}</Badge>
                      <div className="flex flex-wrap items-center gap-2">
                        {isChoice && !isLocked && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => reverseQuestionScores(q.tempId)}
                            title="Balik bobot skor (untuk pernyataan negatif / reverse scoring)"
                          >
                            <ArrowUpDown className="h-3.5 w-3.5 mr-1" />
                            Balik Skor
                          </Button>
                        )}
                        {!isLocked && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      <select
                        disabled={isLocked}
                        value={q.sectionTempId}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, sectionTempId: e.target.value } : item))
                          )
                        }
                        className="min-h-[38px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                      >
                        {sections.map((s) => (
                          <option key={s.tempId} value={s.tempId}>
                            {s.title}
                          </option>
                        ))}
                      </select>

                      <select
                        disabled={isLocked}
                        value={q.aspectTempId}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, aspectTempId: e.target.value } : item))
                          )
                        }
                        className="min-h-[38px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                      >
                        <option value="">Tanpa Aspek (Kualitatif)</option>
                        {aspects.map((a) => (
                          <option key={a.tempId} value={a.tempId}>
                            {a.name}
                          </option>
                        ))}
                      </select>

                      <select
                        disabled={isLocked}
                        value={q.type}
                        onChange={(e) => {
                          const nextType = e.target.value as BkQuestionType;
                          const nextIsChoice = nextType === 'LIKERT' || nextType === 'SINGLE_CHOICE';
                          setQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    type: nextType,
                                    isScored: nextIsChoice ? item.isScored : false,
                                    options: nextIsChoice && item.options.length === 0 ? [...DEFAULT_LIKERT_4_OPTIONS] : item.options,
                                  }
                                : item
                            )
                          );
                        }}
                        className="min-h-[38px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                      >
                        <option value="LIKERT">Skala Likert</option>
                        <option value="SINGLE_CHOICE">Pilihan Tunggal</option>
                        <option value="SHORT_TEXT">Teks Singkat (Tanpa Skor)</option>
                        <option value="LONG_TEXT">Esai / Teks Panjang (Tanpa Skor)</option>
                      </select>
                    </div>

                    <textarea
                      rows={2}
                      disabled={isLocked}
                      value={q.text}
                      onChange={(e) =>
                        setQuestions((prev) => prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item)))
                      }
                      placeholder="Tuliskan pernyataan atau pertanyaan..."
                      className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    />

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          disabled={isLocked}
                          checked={q.isRequired}
                          onChange={(e) =>
                            setQuestions((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, isRequired: e.target.checked } : item))
                            )
                          }
                        />
                        Wajib diisi
                      </label>
                      {isChoice && (
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={q.isScored}
                            onChange={(e) =>
                              setQuestions((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, isScored: e.target.checked } : item))
                              )
                            }
                          />
                          Dihitung ke skor
                        </label>
                      )}
                    </div>

                    {isChoice && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                        {q.options.map((opt, optIdx) => (
                          <div key={opt.id} className="flex items-center gap-1.5 rounded border border-slate-200 dark:border-slate-800 p-2 text-xs">
                            <Input
                              disabled={isLocked}
                              value={opt.label}
                              onChange={(e) =>
                                setQuestions((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          options: item.options.map((o, oi) =>
                                            oi === optIdx ? { ...o, label: e.target.value } : o
                                          ),
                                        }
                                      : item
                                  )
                                )
                              }
                              className="h-8 text-xs"
                            />
                            <Input
                              type="number"
                              disabled={isLocked || !q.isScored}
                              value={opt.score}
                              onChange={(e) =>
                                setQuestions((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          options: item.options.map((o, oi) =>
                                            oi === optIdx ? { ...o, score: Number(e.target.value) } : o
                                          ),
                                        }
                                      : item
                                  )
                                )
                              }
                              className="h-8 w-16 text-xs text-center"
                              title="Bobot skor opsi"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {!isLocked && (
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={handleSaveStructure}
                disabled={saving}
                className="min-h-[44px] bg-[#002446] hover:bg-[#053561] text-white px-6"
              >
                <Save className="h-4 w-4 mr-2" />
                {saving ? 'Menyimpan...' : 'Simpan Struktur Soal'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Rentang Skor & Interpretasi */}
      {activeTab === 'bands' && (
        <Card className="border-slate-200 dark:border-slate-800">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base text-[#002446] dark:text-white">
              Kategori Rentang Skor & Interpretasi (Total & per Aspek)
            </CardTitle>
            {!isLocked && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setScoreBands((prev) => [
                    ...prev,
                    {
                      tempId: `band_${Date.now()}`,
                      aspectTempId: '',
                      minScore: 0,
                      maxScore: 100,
                      isPercentage: false,
                      label: 'Kategori Baru',
                      description: '',
                      defaultRecommendation: '',
                      colorToken: 'sky',
                    },
                  ])
                }
              >
                <Plus className="h-4 w-4 mr-1" />
                Tambah Rentang
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {scoreBands.map((band, idx) => (
              <div key={band.tempId} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                  <div className="md:col-span-3 space-y-1">
                    <Label className="text-xs">Target Skor</Label>
                    <select
                      disabled={isLocked}
                      value={band.aspectTempId}
                      onChange={(e) =>
                        setScoreBands((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, aspectTempId: e.target.value } : b))
                        )
                      }
                      className="w-full min-h-[38px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
                    >
                      <option value="">Total Skor Keseluruhan</option>
                      {aspects.map((a) => (
                        <option key={a.tempId} value={a.tempId}>
                          Aspek: {a.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 space-y-1">
                    <Label className="text-xs">Min</Label>
                    <Input
                      type="number"
                      disabled={isLocked}
                      value={band.minScore}
                      onChange={(e) =>
                        setScoreBands((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, minScore: Number(e.target.value) } : b))
                        )
                      }
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1">
                    <Label className="text-xs">Maks</Label>
                    <Input
                      type="number"
                      disabled={isLocked}
                      value={band.maxScore}
                      onChange={(e) =>
                        setScoreBands((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, maxScore: Number(e.target.value) } : b))
                        )
                      }
                    />
                  </div>

                  <div className="md:col-span-4 space-y-1">
                    <Label className="text-xs">Label Kategori</Label>
                    <Input
                      disabled={isLocked}
                      value={band.label}
                      onChange={(e) =>
                        setScoreBands((prev) =>
                          prev.map((b, i) => (i === idx ? { ...b, label: e.target.value } : b))
                        )
                      }
                    />
                  </div>

                  <div className="md:col-span-1 flex justify-end">
                    {!isLocked && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setScoreBands((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <Input
                    disabled={isLocked}
                    value={band.description}
                    onChange={(e) =>
                      setScoreBands((prev) =>
                        prev.map((b, i) => (i === idx ? { ...b, description: e.target.value } : b))
                      )
                    }
                    placeholder="Keterangan interpretasi (Tab 3)"
                  />
                  <Input
                    disabled={isLocked}
                    value={band.defaultRecommendation}
                    onChange={(e) =>
                      setScoreBands((prev) =>
                        prev.map((b, i) => (i === idx ? { ...b, defaultRecommendation: e.target.value } : b))
                      )
                    }
                    placeholder="Template rekomendasi tindak lanjut BK awal (opsional)"
                  />
                </div>
              </div>
            ))}

            {!isLocked && (
              <div className="flex justify-end pt-2">
                <Button
                  type="button"
                  onClick={handleSaveStructure}
                  disabled={saving}
                  className="min-h-[44px] bg-[#002446] hover:bg-[#053561] text-white px-6"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {saving ? 'Menyimpan...' : 'Simpan Rentang Skor'}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

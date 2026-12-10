'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CheckCircle2, AlertCircle, ShieldCheck, Lock } from 'lucide-react';
import {
  BkIdentityField,
  BkOption,
  parseBkOptions,
  parseIdentityFields,
  SubmittedAnswerInput,
} from '@/lib/bk-assessment-scoring';
import { submitInternalBkAssessmentSafe } from '@/lib/actions/bk-assessment';

export interface RunnerSection {
  id: string;
  title: string;
  description: string | null;
  isScored: boolean;
  order: number;
}

export interface RunnerQuestion {
  id: string;
  sectionId: string;
  aspectId: string | null;
  aspectName?: string | null;
  type: 'LIKERT' | 'SINGLE_CHOICE' | 'SHORT_TEXT' | 'LONG_TEXT';
  text: string;
  helpText: string | null;
  isRequired: boolean;
  isScored: boolean;
  options: unknown;
  order: number;
}

export interface RunnerAssessmentProps {
  mode: 'PUBLIC' | 'INTERNAL';
  assessment: {
    id: string;
    slug: string;
    title: string;
    periodLabel: string | null;
    schoolName: string;
    schoolLogo?: string | null;
    purposeText: string | null;
    usageDisclaimer: string | null;
    instructionsText: string | null;
    scaleLegendText: string | null;
    followUpPolicyText: string | null;
    completionMessage: string | null;
    requireAccessCode: boolean;
    identityFields: unknown;
    sections: RunnerSection[];
    questions: RunnerQuestion[];
  };
  studentName?: string;
  alreadySubmittedMessage?: string | null;
}

interface AnswerState {
  selectedOptionId?: string;
  textValue?: string;
}

interface CompletionPayload {
  showResult: boolean;
  completionMessage: string | null;
  result: {
    totalScore: number;
    maxTotalScore: number;
    totalPercentage: number;
    categoryLabel: string | null;
    categoryDescription: string | null;
    aspectScores: {
      aspectName: string;
      score: number;
      maxScore: number;
      percentage: number;
    }[];
  } | null;
}

export function AssessmentRunner({
  mode,
  assessment,
  studentName,
  alreadySubmittedMessage,
}: RunnerAssessmentProps) {
  const storageKey = `lentera:bk-draft:${assessment.id}`;
  const identityFields: BkIdentityField[] = useMemo(
    () => parseIdentityFields(assessment.identityFields),
    [assessment.identityFields]
  );

  // Steps: 'guide' -> ('identity' if PUBLIC) -> section indices 0..N-1 -> 'done'
  const stepList = useMemo(() => {
    const list: string[] = ['guide'];
    if (mode === 'PUBLIC') list.push('identity');
    assessment.sections.forEach((sec) => list.push(`section:${sec.id}`));
    return list;
  }, [mode, assessment.sections]);

  const [stepIndex, setStepIndex] = useState(0);
  const [accessCode, setAccessCode] = useState('');
  const [identity, setIdentity] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completed, setCompleted] = useState<CompletionPayload | null>(null);

  // Restore local draft
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.identity && typeof parsed.identity === 'object') setIdentity(parsed.identity);
      if (parsed.answers && typeof parsed.answers === 'object') setAnswers(parsed.answers);
    } catch {
      // Ignore corrupt draft
    }
  }, [storageKey]);

  // Autosave local draft
  useEffect(() => {
    if (completed) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ identity, answers }));
    } catch {
      // Ignore storage quota issues
    }
  }, [identity, answers, completed, storageKey]);

  const currentStep = stepList[stepIndex];
  const isLastStep = stepIndex === stepList.length - 1;

  const questionsBySection = useMemo(() => {
    const map = new Map<string, RunnerQuestion[]>();
    for (const sec of assessment.sections) {
      map.set(sec.id, []);
    }
    for (const q of assessment.questions) {
      const arr = map.get(q.sectionId) ?? [];
      arr.push(q);
      map.set(q.sectionId, arr);
    }
    return map;
  }, [assessment.sections, assessment.questions]);

  const requiredQuestions = useMemo(
    () => assessment.questions.filter((q) => q.isRequired),
    [assessment.questions]
  );

  const answeredRequiredCount = useMemo(() => {
    return requiredQuestions.filter((q) => {
      const state = answers[q.id];
      if (q.type === 'LIKERT' || q.type === 'SINGLE_CHOICE') {
        return Boolean(state?.selectedOptionId);
      }
      return Boolean(state?.textValue?.trim());
    }).length;
  }, [requiredQuestions, answers]);

  function validateCurrentStep(): string | null {
    if (currentStep === 'guide') {
      if (mode === 'PUBLIC' && assessment.requireAccessCode && !accessCode.trim()) {
        return 'Masukkan kode akses dari panitia atau guru BK sebelum melanjutkan.';
      }
      return null;
    }

    if (currentStep === 'identity') {
      for (const field of identityFields) {
        if (field.required && !String(identity[field.key] ?? '').trim()) {
          return `${field.label} wajib diisi sebelum melanjutkan.`;
        }
      }
      return null;
    }

    if (currentStep.startsWith('section:')) {
      const sectionId = currentStep.slice('section:'.length);
      const secQuestions = questionsBySection.get(sectionId) ?? [];
      for (let i = 0; i < secQuestions.length; i++) {
        const q = secQuestions[i];
        if (!q.isRequired) continue;
        const state = answers[q.id];
        const isChoice = q.type === 'LIKERT' || q.type === 'SINGLE_CHOICE';
        if (isChoice && !state?.selectedOptionId) {
          return `Pernyataan nomor ${i + 1} pada bagian ini belum dipilih.`;
        }
        if (!isChoice && !state?.textValue?.trim()) {
          return `Pertanyaan nomor ${i + 1} pada bagian ini wajib diisi.`;
        }
      }
    }

    return null;
  }

  function handleNext() {
    setErrorMsg(null);
    const err = validateCurrentStep();
    if (err) {
      setErrorMsg(err);
      return;
    }
    setStepIndex((prev) => Math.min(prev + 1, stepList.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handlePrev() {
    setErrorMsg(null);
    setStepIndex((prev) => Math.max(prev - 1, 0));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit() {
    setErrorMsg(null);
    const err = validateCurrentStep();
    if (err) {
      setErrorMsg(err);
      return;
    }

    const payloadAnswers: SubmittedAnswerInput[] = assessment.questions.map((q) => {
      const state = answers[q.id];
      if (q.type === 'LIKERT' || q.type === 'SINGLE_CHOICE') {
        return { questionId: q.id, selectedOptionId: state?.selectedOptionId ?? null };
      }
      return { questionId: q.id, textValue: state?.textValue ?? null };
    });

    setSubmitting(true);
    try {
      if (mode === 'PUBLIC') {
        const res = await fetch(`/api/bk-assessment/${encodeURIComponent(assessment.slug)}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accessCode: accessCode.trim() || undefined,
            identity,
            answers: payloadAnswers,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal mengirim jawaban asesmen.');
        }
        window.localStorage.removeItem(storageKey);
        setCompleted({
          showResult: Boolean(data.showResult),
          completionMessage: data.completionMessage ?? null,
          result: data.result ?? null,
        });
      } else {
        const res = await submitInternalBkAssessmentSafe(assessment.id, payloadAnswers);
        if (!res.ok) {
          throw new Error(res.error);
        }
        const data = res.data;
        window.localStorage.removeItem(storageKey);
        setCompleted({
          showResult: Boolean(data.showResult),
          completionMessage: data.completionMessage ?? null,
          result: data.result ?? null,
        });
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Terjadi kesalahan saat mengirim jawaban.');
    } finally {
      setSubmitting(false);
    }
  }

  if (alreadySubmittedMessage) {
    return (
      <div className="mx-auto max-w-2xl py-8 px-4">
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-8 text-center space-y-4">
            <CheckCircle2 className="h-12 w-12 mx-auto text-emerald-600" />
            <h1 className="text-xl font-bold text-[#002446] dark:text-white">{assessment.title}</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {alreadySubmittedMessage}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="mx-auto max-w-2xl py-8 px-4 space-y-6">
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-8 space-y-5">
            <div className="flex items-start gap-4">
              <CheckCircle2 className="h-10 w-10 shrink-0 text-emerald-600 mt-0.5" />
              <div className="space-y-2">
                <h1 className="text-xl font-bold text-[#002446] dark:text-white">
                  Jawaban Anda Telah Diterima
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {completed.completionMessage ||
                    'Terima kasih telah mengisi asesmen ini dengan jujur. Data Anda akan ditinjau oleh guru BK sekolah.'}
                </p>
              </div>
            </div>

            {completed.showResult && completed.result && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-900 p-4 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500">Ringkasan Hasil</p>
                  <p className="text-lg font-bold text-[#002446] dark:text-white mt-1">
                    {completed.result.categoryLabel || `${completed.result.totalScore} / ${completed.result.maxTotalScore}`}
                  </p>
                  {completed.result.categoryDescription && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                      {completed.result.categoryDescription}
                    </p>
                  )}
                </div>

                {completed.result.aspectScores.length > 0 && (
                  <div className="space-y-2">
                    <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      Ringkasan per Aspek
                    </h2>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                      {completed.result.aspectScores.map((asp) => (
                        <div key={asp.aspectName} className="flex items-center justify-between px-4 py-3 text-sm">
                          <span className="text-slate-700 dark:text-slate-300">{asp.aspectName}</span>
                          <span className="font-semibold text-[#002446] dark:text-white">
                            {asp.score} / {asp.maxScore} ({asp.percentage}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl py-6 px-4 sm:py-10 space-y-6">
      {/* Header Institusi & Progres */}
      <header className="rounded-xl bg-[#002446] text-white p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
          <span className="font-medium">{assessment.schoolName}</span>
          {assessment.periodLabel && (
            <span className="rounded bg-white/15 px-2.5 py-0.5 font-medium text-white">
              {assessment.periodLabel}
            </span>
          )}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold leading-snug">{assessment.title}</h1>
        {studentName && (
          <p className="text-sm text-slate-200">Responden: {studentName}</p>
        )}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200 border-t border-white/15">
          <span>
            Tahap {stepIndex + 1} dari {stepList.length}
          </span>
          {requiredQuestions.length > 0 && (
            <span>
              Pertanyaan wajib terjawab: {answeredRequiredCount} / {requiredQuestions.length}
            </span>
          )}
        </div>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 p-4 text-sm text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Tahap 1: Panduan (Tab 1) */}
      {currentStep === 'guide' && (
        <Card className="border-slate-200 dark:border-slate-800">
          <CardHeader className="border-b border-slate-100 dark:border-slate-800">
            <CardTitle className="text-lg text-[#002446] dark:text-white">
              Petunjuk Pengisian Instrumen
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {assessment.purposeText && (
              <div className="space-y-1">
                <h2 className="font-semibold text-slate-900 dark:text-white">Tujuan</h2>
                <p className="whitespace-pre-line">{assessment.purposeText}</p>
              </div>
            )}

            {assessment.usageDisclaimer && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-4 space-y-1">
                <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Prinsip Penggunaan</span>
                </div>
                <p className="text-amber-900/90 dark:text-amber-100/90 whitespace-pre-line">
                  {assessment.usageDisclaimer}
                </p>
              </div>
            )}

            {assessment.instructionsText && (
              <div className="space-y-1">
                <h2 className="font-semibold text-slate-900 dark:text-white">Cara Mengisi</h2>
                <p className="whitespace-pre-line">{assessment.instructionsText}</p>
              </div>
            )}

            {assessment.scaleLegendText && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                <h2 className="font-semibold text-slate-900 dark:text-white">Skala Jawaban</h2>
                <p className="font-medium text-[#002446] dark:text-slate-200">{assessment.scaleLegendText}</p>
              </div>
            )}

            {assessment.followUpPolicyText && (
              <div className="space-y-1">
                <h2 className="font-semibold text-slate-900 dark:text-white">Tindak Lanjut</h2>
                <p className="whitespace-pre-line">{assessment.followUpPolicyText}</p>
              </div>
            )}

            {mode === 'PUBLIC' && assessment.requireAccessCode && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <Label htmlFor="bk-access-code" className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <Lock className="h-4 w-4 text-[#002446] dark:text-slate-300" />
                  Kode Akses Pengisian
                </Label>
                <Input
                  id="bk-access-code"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  placeholder="Masukkan kode akses dari panitia atau guru BK"
                  className="max-w-sm uppercase"
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tahap 2: Identitas Responden (Mode PUBLIC) */}
      {currentStep === 'identity' && (
        <Card className="border-slate-200 dark:border-slate-800">
          <CardHeader className="border-b border-slate-100 dark:border-slate-800">
            <CardTitle className="text-lg text-[#002446] dark:text-white">
              Identitas Responden
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 space-y-4">
            {identityFields.map((field) => (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={`id-${field.key}`} className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {field.label}
                  {field.required && <span className="text-rose-600 ml-1">*</span>}
                </Label>
                <Input
                  id={`id-${field.key}`}
                  type={field.type || 'text'}
                  value={identity[field.key] ?? ''}
                  onChange={(e) => setIdentity((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  placeholder={field.placeholder || ''}
                  className="min-h-[44px]"
                />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Tahap Bagian Pertanyaan (Bagian A / Bagian B / dst.) */}
      {currentStep.startsWith('section:') && (() => {
        const sectionId = currentStep.slice('section:'.length);
        const section = assessment.sections.find((s) => s.id === sectionId);
        const secQuestions = questionsBySection.get(sectionId) ?? [];
        if (!section) return null;

        return (
          <div className="space-y-4">
            <Card className="border-slate-200 dark:border-slate-800">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg text-[#002446] dark:text-white">
                  {section.title.replace(/\s*\(tidak diberi skor\)\s*/gi, '').trim()}
                </CardTitle>
                {section.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-300">{section.description}</p>
                )}
                {section.isScored && assessment.scaleLegendText && (
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 rounded-md px-3 py-2 border border-slate-200 dark:border-slate-800 mt-2">
                    {assessment.scaleLegendText}
                  </p>
                )}
              </CardHeader>
            </Card>

            {secQuestions.map((question, idx) => {
              const isChoice = question.type === 'LIKERT' || question.type === 'SINGLE_CHOICE';
              const options: BkOption[] = isChoice ? parseBkOptions(question.options) : [];
              const state = answers[question.id];

              return (
                <Card key={question.id} className="border-slate-200 dark:border-slate-800">
                  <CardContent className="p-5 space-y-3">
                    <div className="space-y-1">
                      {question.aspectName && (
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Aspek: {question.aspectName}
                        </p>
                      )}
                      <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-white leading-relaxed">
                        <span className="font-semibold text-[#002446] dark:text-slate-300 mr-2">
                          {idx + 1}.
                        </span>
                        {question.text}
                        {question.isRequired && <span className="text-rose-600 ml-1">*</span>}
                      </p>
                      {question.helpText && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">{question.helpText}</p>
                      )}
                    </div>

                    {isChoice ? (
                      <div
                        role="radiogroup"
                        aria-label={question.text}
                        className={
                          question.type === 'LIKERT'
                            ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1'
                            : 'space-y-2 pt-1'
                        }
                      >
                        {options.map((opt) => {
                          const selected = state?.selectedOptionId === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() =>
                                setAnswers((prev) => ({
                                  ...prev,
                                  [question.id]: { selectedOptionId: opt.id },
                                }))
                              }
                              className={`min-h-[44px] w-full rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#002446] ${
                                selected
                                  ? 'border-[#002446] bg-[#002446] text-white font-medium'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="inline-flex items-center gap-2">
                                {question.type === 'LIKERT' && (
                                  <span
                                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                                      selected
                                        ? 'bg-[#FF8928] text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    {opt.id}
                                  </span>
                                )}
                                <span>{opt.label}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : question.type === 'SHORT_TEXT' ? (
                      <Input
                        value={state?.textValue ?? ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            [question.id]: { textValue: e.target.value },
                          }))
                        }
                        placeholder="Tuliskan jawaban singkat Anda di sini"
                        className="min-h-[44px]"
                      />
                    ) : (
                      <textarea
                        rows={3}
                        value={state?.textValue ?? ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            [question.id]: { textValue: e.target.value },
                          }))
                        }
                        placeholder={
                          question.isRequired
                            ? 'Tuliskan jawaban Anda di sini'
                            : 'Tuliskan jawaban Anda di sini (boleh dikosongkan jika tidak ada)'
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#002446]"
                      />
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        );
      })()}

      {/* Navigasi Bawah */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={handlePrev}
          disabled={stepIndex === 0 || submitting}
          className="min-h-[44px] px-5"
        >
          Sebelumnya
        </Button>

        {!isLastStep ? (
          <Button
            type="button"
            onClick={handleNext}
            className="min-h-[44px] px-6 bg-[#002446] hover:bg-[#053561] text-white"
          >
            Lanjutkan
          </Button>
        ) : (
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="min-h-[44px] px-6 bg-[#FF8928] hover:bg-[#ea580c] text-white font-semibold"
          >
            {submitting ? 'Mengirim Jawaban...' : 'Kirim Jawaban'}
          </Button>
        )}
      </div>
    </div>
  );
}

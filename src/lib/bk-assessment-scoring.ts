import { BkQuestionType } from '@prisma/client';

export interface BkOption {
  id: string;
  label: string;
  score: number;
}

export interface BkIdentityField {
  key: string;
  label: string;
  placeholder?: string;
  required: boolean;
  type?: 'text' | 'tel' | 'email';
}

export const DEFAULT_PPDB_IDENTITY_FIELDS: BkIdentityField[] = [
  {
    key: 'fullName',
    label: 'Nama Lengkap',
    placeholder: 'Masukkan nama lengkap sesuai ijazah/akta',
    required: true,
    type: 'text',
  },
  {
    key: 'originSchool',
    label: 'Asal Sekolah SMP',
    placeholder: 'Contoh: SMPN 1 Cibinong',
    required: true,
    type: 'text',
  },
  {
    key: 'registrationNumber',
    label: 'Nomor Pendaftaran (Opsional)',
    placeholder: 'Kosongkan jika belum memiliki nomor pendaftaran',
    required: false,
    type: 'text',
  },
];

export const DEFAULT_LIKERT_4_OPTIONS: BkOption[] = [
  { id: '1', label: 'Sangat Tidak Sesuai', score: 1 },
  { id: '2', label: 'Kurang Sesuai', score: 2 },
  { id: '3', label: 'Sesuai', score: 3 },
  { id: '4', label: 'Sangat Sesuai', score: 4 },
];

export function parseBkOptions(raw: unknown): BkOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item, idx) => ({
      id: String(item.id ?? idx + 1).trim(),
      label: String(item.label ?? '').trim(),
      score: Number.isFinite(Number(item.score)) ? Number(item.score) : 0,
    }))
    .filter((item) => item.id.length > 0 && item.label.length > 0);
}

export function parseIdentityFields(raw: unknown): BkIdentityField[] {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_PPDB_IDENTITY_FIELDS;
  const parsed = raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      key: String(item.key ?? '').trim(),
      label: String(item.label ?? '').trim(),
      placeholder: item.placeholder ? String(item.placeholder) : undefined,
      required: Boolean(item.required),
      type: (item.type === 'tel' || item.type === 'email' ? item.type : 'text') as 'text' | 'tel' | 'email',
    }))
    .filter((item) => item.key.length > 0 && item.label.length > 0);
  return parsed.length > 0 ? parsed : DEFAULT_PPDB_IDENTITY_FIELDS;
}

export interface ScoringAspectInput {
  id: string;
  name: string;
  order: number;
}

export interface ScoringQuestionInput {
  id: string;
  aspectId: string | null;
  type: BkQuestionType;
  text: string;
  isRequired: boolean;
  isScored: boolean;
  options: unknown;
  maxScore: number;
}

export interface ScoringBandInput {
  aspectId: string | null;
  minScore: number;
  maxScore: number;
  isPercentage: boolean;
  label: string;
  description: string | null;
  defaultRecommendation: string | null;
  order: number;
}

export interface SubmittedAnswerInput {
  questionId: string;
  selectedOptionId?: string | null;
  textValue?: string | null;
}

export interface ComputedAnswerRecord {
  questionId: string;
  selectedOptionId: string | null;
  selectedLabel: string | null;
  textValue: string | null;
  score: number | null;
}

export interface ComputedAspectScoreRecord {
  aspectId: string;
  aspectName: string;
  score: number;
  maxScore: number;
  percentage: number;
  bandLabel: string | null;
  followUpNote: string | null;
}

export interface ComputedAssessmentResult {
  answers: ComputedAnswerRecord[];
  aspectScores: ComputedAspectScoreRecord[];
  totalScore: number;
  maxTotalScore: number;
  totalPercentage: number;
  categoryLabel: string | null;
  categoryDescription: string | null;
  defaultOverallRecommendation: string | null;
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function matchScoreBand(
  bands: ScoringBandInput[],
  score: number,
  percentage: number
): ScoringBandInput | null {
  const sorted = [...bands].sort((a, b) => a.order - b.order);
  for (const band of sorted) {
    const metric = band.isPercentage ? percentage : score;
    if (metric >= band.minScore && metric <= band.maxScore) {
      return band;
    }
  }
  return null;
}

export function computeBkAssessmentScore(params: {
  aspects: ScoringAspectInput[];
  questions: ScoringQuestionInput[];
  scoreBands: ScoringBandInput[];
  submittedAnswers: SubmittedAnswerInput[];
}): ComputedAssessmentResult {
  const { aspects, questions, scoreBands, submittedAnswers } = params;
  const answerMap = new Map(submittedAnswers.map((a) => [a.questionId, a]));

  const computedAnswers: ComputedAnswerRecord[] = [];
  const aspectTotals = new Map<string, { score: number; maxScore: number }>();

  for (const aspect of aspects) {
    aspectTotals.set(aspect.id, { score: 0, maxScore: 0 });
  }

  let totalScore = 0;
  let maxTotalScore = 0;

  for (const question of questions) {
    const submitted = answerMap.get(question.id);
    const isChoice = question.type === 'LIKERT' || question.type === 'SINGLE_CHOICE';

    if (isChoice) {
      const options = parseBkOptions(question.options);
      const selectedId = submitted?.selectedOptionId?.trim() || null;

      if (question.isRequired && !selectedId) {
        throw new Error(`Pertanyaan wajib belum dijawab: "${question.text.slice(0, 60)}"`);
      }

      const matchedOption = selectedId ? options.find((opt) => opt.id === selectedId) : undefined;
      if (selectedId && !matchedOption) {
        throw new Error(`Pilihan jawaban tidak valid pada pertanyaan: "${question.text.slice(0, 60)}"`);
      }

      const derivedMax =
        question.isScored && options.length > 0
          ? Math.max(...options.map((opt) => opt.score), question.maxScore || 0)
          : 0;
      const earnedScore = question.isScored ? (matchedOption ? matchedOption.score : 0) : null;

      computedAnswers.push({
        questionId: question.id,
        selectedOptionId: matchedOption?.id ?? null,
        selectedLabel: matchedOption?.label ?? null,
        textValue: null,
        score: earnedScore,
      });

      if (question.isScored) {
        totalScore += earnedScore ?? 0;
        maxTotalScore += derivedMax;
        if (question.aspectId && aspectTotals.has(question.aspectId)) {
          const entry = aspectTotals.get(question.aspectId)!;
          entry.score += earnedScore ?? 0;
          entry.maxScore += derivedMax;
        }
      }
    } else {
      const textVal = submitted?.textValue?.trim() || null;
      if (question.isRequired && !textVal) {
        throw new Error(`Pertanyaan wajib belum diisi: "${question.text.slice(0, 60)}"`);
      }
      if (textVal && textVal.length > 10_000) {
        throw new Error('Jawaban teks melebihi batas maksimal 10.000 karakter');
      }

      computedAnswers.push({
        questionId: question.id,
        selectedOptionId: null,
        selectedLabel: null,
        textValue: textVal,
        score: null,
      });
    }
  }

  const totalPercentage = maxTotalScore > 0 ? roundTwo((totalScore / maxTotalScore) * 100) : 0;

  const aspectScores: ComputedAspectScoreRecord[] = [...aspects]
    .sort((a, b) => a.order - b.order)
    .map((aspect) => {
      const totals = aspectTotals.get(aspect.id) ?? { score: 0, maxScore: 0 };
      const percentage = totals.maxScore > 0 ? roundTwo((totals.score / totals.maxScore) * 100) : 0;
      const aspectBands = scoreBands.filter((b) => b.aspectId === aspect.id);
      const matchedBand = aspectBands.length > 0 ? matchScoreBand(aspectBands, totals.score, percentage) : null;

      return {
        aspectId: aspect.id,
        aspectName: aspect.name,
        score: roundTwo(totals.score),
        maxScore: roundTwo(totals.maxScore),
        percentage,
        bandLabel: matchedBand?.label ?? null,
        followUpNote: matchedBand?.defaultRecommendation ?? null,
      };
    });

  const totalBands = scoreBands.filter((b) => b.aspectId === null);
  const matchedTotalBand = matchScoreBand(totalBands, totalScore, totalPercentage);

  return {
    answers: computedAnswers,
    aspectScores,
    totalScore: roundTwo(totalScore),
    maxTotalScore: roundTwo(maxTotalScore),
    totalPercentage,
    categoryLabel: matchedTotalBand?.label ?? null,
    categoryDescription: matchedTotalBand?.description ?? null,
    defaultOverallRecommendation: matchedTotalBand?.defaultRecommendation ?? null,
  };
}

function normalizeIdentityText(value?: string | null): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isDuplicateCandidate(
  existing: { respondentName: string; originSchool: string | null; registrationNumber: string | null }[],
  incoming: { respondentName: string; originSchool?: string | null; registrationNumber?: string | null }
): boolean {
  const incomingReg = normalizeIdentityText(incoming.registrationNumber);
  const incomingName = normalizeIdentityText(incoming.respondentName);
  const incomingSchool = normalizeIdentityText(incoming.originSchool);

  return existing.some((item) => {
    const existingReg = normalizeIdentityText(item.registrationNumber);
    if (incomingReg && existingReg && incomingReg === existingReg) {
      return true;
    }
    const existingName = normalizeIdentityText(item.respondentName);
    const existingSchool = normalizeIdentityText(item.originSchool);
    if (incomingName && existingName === incomingName) {
      if (!incomingSchool || !existingSchool || incomingSchool === existingSchool) {
        return true;
      }
    }
    return false;
  });
}

export function slugifyAssessmentTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || 'asesmen-bk'}-${suffix}`;
}

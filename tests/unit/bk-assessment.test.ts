import { describe, it, expect } from 'vitest';
import {
  computeBkAssessmentScore,
  DEFAULT_LIKERT_4_OPTIONS,
  isDuplicateCandidate,
  parseIdentityFields,
} from '@/lib/bk-assessment-scoring';
import { buildPpdbTemplatePayload } from '@/lib/bk-ppdb-template';

describe('BK Assessment PPDB Template & Scoring Engine', () => {
  const template = buildPpdbTemplatePayload('PPDB 2027');

  it('matches SMA Plus PGRI Cibinong PPDB instrument structure exactly (33 scored + 6 non-scored, max 132)', () => {
    expect(template.aspects).toHaveLength(6);
    expect(template.partAQuestions).toHaveLength(33);
    expect(template.partBQuestions).toHaveLength(6);
    expect(template.scoreBands).toHaveLength(4);

    const aspects = template.aspects.map((a, idx) => ({ id: a.key, name: a.name, order: idx }));
    const questions = [
      ...template.partAQuestions.map((q, idx) => ({
        id: `a-${idx + 1}`,
        aspectId: q.aspectKey,
        type: 'LIKERT' as const,
        text: q.text,
        isRequired: true,
        isScored: true,
        options: DEFAULT_LIKERT_4_OPTIONS,
        maxScore: 4,
      })),
      ...template.partBQuestions.map((q, idx) => ({
        id: `b-${idx + 1}`,
        aspectId: null,
        type: 'LONG_TEXT' as const,
        text: q.text,
        isRequired: false,
        isScored: false,
        options: null,
        maxScore: 0,
      })),
    ];
    const scoreBands = template.scoreBands.map((b, idx) => ({
      aspectId: null,
      minScore: b.minScore,
      maxScore: b.maxScore,
      isPercentage: b.isPercentage,
      label: b.label,
      description: b.description,
      defaultRecommendation: null,
      order: idx,
    }));

    // All "4" (Sangat Sesuai) -> max total 132, "Sangat baik"
    const allFour = computeBkAssessmentScore({
      aspects,
      questions,
      scoreBands,
      submittedAnswers: [
        ...template.partAQuestions.map((_, idx) => ({ questionId: `a-${idx + 1}`, selectedOptionId: '4' })),
        { questionId: 'b-1', textValue: 'Lebih mudah paham dengan catatan visual' },
      ],
    });

    expect(allFour.totalScore).toBe(132);
    expect(allFour.maxTotalScore).toBe(132);
    expect(allFour.totalPercentage).toBe(100);
    expect(allFour.categoryLabel).toBe('Sangat baik');
    expect(allFour.aspectScores.map((a) => a.maxScore)).toEqual([20, 24, 24, 20, 24, 20]);

    // Bagian B answers must have null score
    const partBAnswer = allFour.answers.find((a) => a.questionId === 'b-1');
    expect(partBAnswer?.score).toBeNull();
    expect(partBAnswer?.textValue).toBe('Lebih mudah paham dengan catatan visual');

    // All "1" -> min total 33, "Perlu banyak bimbingan"
    const allOne = computeBkAssessmentScore({
      aspects,
      questions,
      scoreBands,
      submittedAnswers: template.partAQuestions.map((_, idx) => ({ questionId: `a-${idx + 1}`, selectedOptionId: '1' })),
    });
    expect(allOne.totalScore).toBe(33);
    expect(allOne.categoryLabel).toBe('Perlu banyak bimbingan');
  });

  it('supports reverse scoring and per-aspect score bands', () => {
    const result = computeBkAssessmentScore({
      aspects: [{ id: 'asp-1', name: 'Pengendalian diri', order: 0 }],
      questions: [
        {
          id: 'q1',
          aspectId: 'asp-1',
          type: 'LIKERT',
          text: 'Saya mudah terpancing emosi (reverse)',
          isRequired: true,
          isScored: true,
          options: [
            { id: '1', label: 'Sangat Tidak Sesuai', score: 4 },
            { id: '2', label: 'Kurang Sesuai', score: 3 },
            { id: '3', label: 'Sesuai', score: 2 },
            { id: '4', label: 'Sangat Sesuai', score: 1 },
          ],
          maxScore: 4,
        },
      ],
      scoreBands: [
        {
          aspectId: 'asp-1',
          minScore: 75,
          maxScore: 100,
          isPercentage: true,
          label: 'Tinggi',
          description: null,
          defaultRecommendation: 'Pertahankan pengelolaan emosi',
          order: 0,
        },
      ],
      submittedAnswers: [{ questionId: 'q1', selectedOptionId: '1' }],
    });

    expect(result.totalScore).toBe(4);
    expect(result.aspectScores[0].bandLabel).toBe('Tinggi');
    expect(result.aspectScores[0].followUpNote).toBe('Pertahankan pengelolaan emosi');
  });

  it('throws when a required question is unanswered', () => {
    expect(() =>
      computeBkAssessmentScore({
        aspects: [{ id: 'a1', name: 'Aspek 1', order: 0 }],
        questions: [
          {
            id: 'q1',
            aspectId: 'a1',
            type: 'LIKERT',
            text: 'Wajib dijawab',
            isRequired: true,
            isScored: true,
            options: DEFAULT_LIKERT_4_OPTIONS,
            maxScore: 4,
          },
        ],
        scoreBands: [],
        submittedAnswers: [],
      })
    ).toThrow(/wajib belum dijawab/i);
  });

  it('detects potential duplicates by registrationNumber or name+originSchool', () => {
    const existing = [
      { respondentName: 'Budi Santoso', originSchool: 'SMPN 1 Cibinong', registrationNumber: 'PPDB-001' },
    ];

    expect(
      isDuplicateCandidate(existing, {
        respondentName: 'Budi S.',
        originSchool: 'SMP Lain',
        registrationNumber: 'ppdb-001',
      })
    ).toBe(true);

    expect(
      isDuplicateCandidate(existing, {
        respondentName: '  budi   santoso ',
        originSchool: 'smpn 1 cibinong',
        registrationNumber: null,
      })
    ).toBe(true);

    expect(
      isDuplicateCandidate(existing, {
        respondentName: 'Budi Santoso',
        originSchool: 'SMPN 2 Cibinong',
        registrationNumber: null,
      })
    ).toBe(false);
  });

  it('falls back to default PPDB identity fields when config is empty', () => {
    const fields = parseIdentityFields(null);
    expect(fields.map((f) => f.key)).toEqual(['fullName', 'originSchool', 'registrationNumber']);
  });
});

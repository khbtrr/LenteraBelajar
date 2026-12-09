-- AlterEnum
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'COUNSELOR';

-- CreateEnum
CREATE TYPE "BkAccessMode" AS ENUM ('PUBLIC', 'INTERNAL');

-- CreateEnum
CREATE TYPE "BkAssessmentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "BkQuestionType" AS ENUM ('LIKERT', 'SINGLE_CHOICE', 'SHORT_TEXT', 'LONG_TEXT');

-- CreateEnum
CREATE TYPE "BkReviewStatus" AS ENUM ('SUBMITTED', 'REVIEWED', 'FOLLOWED_UP');

-- CreateEnum
CREATE TYPE "BkRecordValidity" AS ENUM ('VALID', 'DUPLICATE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "BkAssessment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT,
    "creatorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "periodLabel" TEXT,
    "accessMode" "BkAccessMode" NOT NULL DEFAULT 'PUBLIC',
    "status" "BkAssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "purposeText" TEXT,
    "usageDisclaimer" TEXT,
    "instructionsText" TEXT,
    "scaleLegendText" TEXT,
    "followUpPolicyText" TEXT,
    "completionMessage" TEXT,
    "opensAt" TIMESTAMP(3),
    "closesAt" TIMESTAMP(3),
    "requireAccessCode" BOOLEAN NOT NULL DEFAULT false,
    "accessCode" TEXT,
    "showResultToRespondent" BOOLEAN NOT NULL DEFAULT false,
    "allowMultipleInternal" BOOLEAN NOT NULL DEFAULT false,
    "identityFields" JSONB,
    "isStructureLocked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BkAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BkAssessmentCohortAccess" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BkAssessmentCohortAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BkAssessmentSection" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "isScored" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BkAssessmentSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BkAssessmentAspect" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT,
    "description" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BkAssessmentAspect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BkAssessmentQuestion" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "aspectId" TEXT,
    "type" "BkQuestionType" NOT NULL,
    "text" TEXT NOT NULL,
    "helpText" TEXT,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "isScored" BOOLEAN NOT NULL DEFAULT true,
    "options" JSONB,
    "maxScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BkAssessmentQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BkAssessmentScoreBand" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "aspectId" TEXT,
    "minScore" DOUBLE PRECISION NOT NULL,
    "maxScore" DOUBLE PRECISION NOT NULL,
    "isPercentage" BOOLEAN NOT NULL DEFAULT false,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "defaultRecommendation" TEXT,
    "colorToken" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BkAssessmentScoreBand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BkAssessmentSubmission" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "userId" TEXT,
    "respondentName" TEXT NOT NULL,
    "originSchool" TEXT,
    "registrationNumber" TEXT,
    "respondentMeta" JSONB,
    "totalScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "maxTotalScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalPercentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "categoryLabel" TEXT,
    "categoryDescription" TEXT,
    "reviewStatus" "BkReviewStatus" NOT NULL DEFAULT 'SUBMITTED',
    "validityStatus" "BkRecordValidity" NOT NULL DEFAULT 'VALID',
    "isPotentialDuplicate" BOOLEAN NOT NULL DEFAULT false,
    "overallFollowUpNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitIp" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "BkAssessmentSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BkAssessmentAnswer" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "selectedOptionId" TEXT,
    "selectedLabel" TEXT,
    "textValue" TEXT,
    "score" DOUBLE PRECISION,

    CONSTRAINT "BkAssessmentAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BkAssessmentAspectScore" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "aspectId" TEXT NOT NULL,
    "aspectName" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "maxScore" DOUBLE PRECISION NOT NULL,
    "percentage" DOUBLE PRECISION NOT NULL,
    "bandLabel" TEXT,
    "followUpNote" TEXT,

    CONSTRAINT "BkAssessmentAspectScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BkAssessment_slug_key" ON "BkAssessment"("slug");

-- CreateIndex
CREATE INDEX "BkAssessment_schoolId_status_idx" ON "BkAssessment"("schoolId", "status");

-- CreateIndex
CREATE INDEX "BkAssessment_academicYearId_idx" ON "BkAssessment"("academicYearId");

-- CreateIndex
CREATE INDEX "BkAssessment_slug_idx" ON "BkAssessment"("slug");

-- CreateIndex
CREATE INDEX "BkAssessmentCohortAccess_cohortId_idx" ON "BkAssessmentCohortAccess"("cohortId");

-- CreateIndex
CREATE UNIQUE INDEX "BkAssessmentCohortAccess_assessmentId_cohortId_key" ON "BkAssessmentCohortAccess"("assessmentId", "cohortId");

-- CreateIndex
CREATE INDEX "BkAssessmentSection_assessmentId_order_idx" ON "BkAssessmentSection"("assessmentId", "order");

-- CreateIndex
CREATE INDEX "BkAssessmentAspect_assessmentId_order_idx" ON "BkAssessmentAspect"("assessmentId", "order");

-- CreateIndex
CREATE INDEX "BkAssessmentQuestion_assessmentId_order_idx" ON "BkAssessmentQuestion"("assessmentId", "order");

-- CreateIndex
CREATE INDEX "BkAssessmentQuestion_sectionId_order_idx" ON "BkAssessmentQuestion"("sectionId", "order");

-- CreateIndex
CREATE INDEX "BkAssessmentQuestion_aspectId_idx" ON "BkAssessmentQuestion"("aspectId");

-- CreateIndex
CREATE INDEX "BkAssessmentScoreBand_assessmentId_aspectId_order_idx" ON "BkAssessmentScoreBand"("assessmentId", "aspectId", "order");

-- CreateIndex
CREATE INDEX "BkAssessmentSubmission_assessmentId_validityStatus_submittedAt_idx" ON "BkAssessmentSubmission"("assessmentId", "validityStatus", "submittedAt");

-- CreateIndex
CREATE INDEX "BkAssessmentSubmission_assessmentId_reviewStatus_idx" ON "BkAssessmentSubmission"("assessmentId", "reviewStatus");

-- CreateIndex
CREATE INDEX "BkAssessmentSubmission_assessmentId_registrationNumber_idx" ON "BkAssessmentSubmission"("assessmentId", "registrationNumber");

-- CreateIndex
CREATE INDEX "BkAssessmentSubmission_assessmentId_respondentName_idx" ON "BkAssessmentSubmission"("assessmentId", "respondentName");

-- CreateIndex
CREATE INDEX "BkAssessmentSubmission_userId_idx" ON "BkAssessmentSubmission"("userId");

-- CreateIndex
CREATE INDEX "BkAssessmentAnswer_submissionId_idx" ON "BkAssessmentAnswer"("submissionId");

-- CreateIndex
CREATE INDEX "BkAssessmentAnswer_questionId_idx" ON "BkAssessmentAnswer"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "BkAssessmentAnswer_submissionId_questionId_key" ON "BkAssessmentAnswer"("submissionId", "questionId");

-- CreateIndex
CREATE INDEX "BkAssessmentAspectScore_submissionId_idx" ON "BkAssessmentAspectScore"("submissionId");

-- CreateIndex
CREATE INDEX "BkAssessmentAspectScore_aspectId_idx" ON "BkAssessmentAspectScore"("aspectId");

-- CreateIndex
CREATE UNIQUE INDEX "BkAssessmentAspectScore_submissionId_aspectId_key" ON "BkAssessmentAspectScore"("submissionId", "aspectId");

-- AddForeignKey
ALTER TABLE "BkAssessment" ADD CONSTRAINT "BkAssessment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessment" ADD CONSTRAINT "BkAssessment_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessment" ADD CONSTRAINT "BkAssessment_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentCohortAccess" ADD CONSTRAINT "BkAssessmentCohortAccess_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "BkAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentCohortAccess" ADD CONSTRAINT "BkAssessmentCohortAccess_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "Cohort"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentSection" ADD CONSTRAINT "BkAssessmentSection_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "BkAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentAspect" ADD CONSTRAINT "BkAssessmentAspect_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "BkAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentQuestion" ADD CONSTRAINT "BkAssessmentQuestion_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "BkAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentQuestion" ADD CONSTRAINT "BkAssessmentQuestion_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "BkAssessmentSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentQuestion" ADD CONSTRAINT "BkAssessmentQuestion_aspectId_fkey" FOREIGN KEY ("aspectId") REFERENCES "BkAssessmentAspect"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentScoreBand" ADD CONSTRAINT "BkAssessmentScoreBand_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "BkAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentScoreBand" ADD CONSTRAINT "BkAssessmentScoreBand_aspectId_fkey" FOREIGN KEY ("aspectId") REFERENCES "BkAssessmentAspect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentSubmission" ADD CONSTRAINT "BkAssessmentSubmission_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "BkAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentSubmission" ADD CONSTRAINT "BkAssessmentSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentSubmission" ADD CONSTRAINT "BkAssessmentSubmission_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentAnswer" ADD CONSTRAINT "BkAssessmentAnswer_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "BkAssessmentSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentAnswer" ADD CONSTRAINT "BkAssessmentAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "BkAssessmentQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentAspectScore" ADD CONSTRAINT "BkAssessmentAspectScore_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "BkAssessmentSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BkAssessmentAspectScore" ADD CONSTRAINT "BkAssessmentAspectScore_aspectId_fkey" FOREIGN KEY ("aspectId") REFERENCES "BkAssessmentAspect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

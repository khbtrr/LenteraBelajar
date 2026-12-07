-- Performance indexes for 2,000+ concurrent user workloads (dashboard, CBT, notifications, announcements)
CREATE INDEX IF NOT EXISTS "School_isActive_createdAt_idx" ON "School"("isActive", "createdAt");
CREATE INDEX IF NOT EXISTS "CohortMember_userId_idx" ON "CohortMember"("userId");
CREATE INDEX IF NOT EXISTS "Enrollment_userId_createdAt_idx" ON "Enrollment"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "QuizAttempt_quizId_userId_submittedAt_isVoided_idx" ON "QuizAttempt"("quizId", "userId", "submittedAt", "isVoided");
CREATE INDEX IF NOT EXISTS "QuizAttempt_submittedAt_isVoided_startedAt_idx" ON "QuizAttempt"("submittedAt", "isVoided", "startedAt");
CREATE INDEX IF NOT EXISTS "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");
CREATE INDEX IF NOT EXISTS "SchoolAnnouncement_schoolId_isActive_isPinned_createdAt_idx" ON "SchoolAnnouncement"("schoolId", "isActive", "isPinned", "createdAt");

import { requireAuth } from '@/lib/auth-utils';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { db } from '@/lib/db';
import { AppLayout } from '@/components/layout/app-layout';
import {
  LayoutDashboard,
  Calendar,
  CalendarDays,
  FolderTree,
  BookOpen,
  Users,
  UsersRound,
  FileCheck,
  Megaphone,
  Settings,
  FileSpreadsheet,
  MessageSquare,
  ShieldCheck,
  ClipboardList,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAuth();
  if (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN') {
    redirect('/login');
  }

  const t = await getTranslations('sidebar');
  const tPortal = await getTranslations('portal');
  const tRoles = await getTranslations('roles');

  let school = null;
  if (session.user.schoolId) {
    school = await db.school.findUnique({
      where: { id: session.user.schoolId },
      select: { name: true, logo: true },
    });
  }

  const isSuperAdmin = session.user.role === 'SUPER_ADMIN';

  const sidebarItems = [
    ...(isSuperAdmin
      ? [{ label: tPortal('platformTitle'), href: '/platform/dashboard', icon: <LayoutDashboard className="h-5 w-5" /> }]
      : []),
    { label: t('dashboard'), href: '/admin/dashboard', icon: <LayoutDashboard className="h-5 w-5" /> },
    { label: t('announcements'), href: '/admin/announcements', icon: <Megaphone className="h-5 w-5" /> },
    { label: t('messages'), href: '/messages', icon: <MessageSquare className="h-5 w-5" /> },
    { label: t('messageModeration'), href: '/admin/messages', icon: <ShieldCheck className="h-5 w-5" /> },
    { label: t('academicYears'), href: '/admin/academic-years', icon: <Calendar className="h-5 w-5" /> },
    { label: t('categories'), href: '/admin/categories', icon: <FolderTree className="h-5 w-5" /> },
    { label: t('courses'), href: '/admin/courses', icon: <BookOpen className="h-5 w-5" /> },
    { label: t('cohorts'), href: '/admin/cohorts', icon: <UsersRound className="h-5 w-5" /> },
    { label: t('cohortGrades'), href: '/admin/grades/leger', icon: <FileSpreadsheet className="h-5 w-5" /> },
    { label: t('bkAssessments'), href: '/counselor/assessments', icon: <ClipboardList className="h-5 w-5" /> },
    { label: t('users'), href: '/admin/users', icon: <Users className="h-5 w-5" /> },
    { label: t('courseRequests'), href: '/admin/course-requests', icon: <FileCheck className="h-5 w-5" /> },
    { label: t('calendar'), href: '/calendar', icon: <CalendarDays className="h-5 w-5" /> },
    { label: t('settings'), href: '/admin/settings', icon: <Settings className="h-5 w-5" /> },
  ];

  return (
    <AppLayout
      items={sidebarItems}
      title={tPortal('adminTitle')}
      userName={session.user.name}
      userRole={isSuperAdmin ? tRoles('SUPER_ADMIN') : tRoles('ADMIN')}
      role={session.user.role}
      tourCompleted={session.user.tourCompleted}
      schoolName={school?.name}
      schoolLogo={school?.logo}
    >
      <div key={session.user.schoolId} className="w-full">
        {children}
      </div>
    </AppLayout>
  );
}

import { requireAuth } from '@/lib/auth-utils';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { db } from '@/lib/db';
import { AppLayout } from '@/components/layout/app-layout';
import {
  LayoutDashboard,
  ClipboardList,
  BookOpen,
  PlusCircle,
  MessageSquare,
  CalendarDays,
  Users,
  Settings,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function CounselorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireAuth();
  if (
    session.user.role !== 'COUNSELOR' &&
    session.user.role !== 'ADMIN' &&
    session.user.role !== 'SUPER_ADMIN'
  ) {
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

  const isAdmin = session.user.role === 'ADMIN' || session.user.role === 'SUPER_ADMIN';

  const sidebarItems = [
    ...(isAdmin
      ? [
          {
            label: t('dashboard'),
            href: session.user.role === 'SUPER_ADMIN' ? '/platform/dashboard' : '/admin/dashboard',
            icon: <LayoutDashboard className="h-5 w-5" />,
          },
        ]
      : [
          { label: t('dashboard'), href: '/teacher/dashboard', icon: <LayoutDashboard className="h-5 w-5" /> },
          { label: t('myCourses'), href: '/teacher/my-courses', icon: <BookOpen className="h-5 w-5" /> },
        ]),
    {
      label: t('bkAssessments'),
      href: '/counselor/assessments',
      icon: <ClipboardList className="h-5 w-5" />,
    },
    ...(!isAdmin
      ? [{ label: t('requestCourse'), href: '/teacher/request-course', icon: <PlusCircle className="h-5 w-5" /> }]
      : []),
    {
      label: t('messages'),
      href: '/messages',
      icon: <MessageSquare className="h-5 w-5" />,
    },
    {
      label: t('calendar'),
      href: '/calendar',
      icon: <CalendarDays className="h-5 w-5" />,
    },
    ...(isAdmin
      ? [
          { label: t('users'), href: '/admin/users', icon: <Users className="h-5 w-5" /> },
          { label: t('settings'), href: '/admin/settings', icon: <Settings className="h-5 w-5" /> },
        ]
      : []),
  ];

  const roleLabel =
    session.user.role === 'SUPER_ADMIN'
      ? tRoles('SUPER_ADMIN')
      : session.user.role === 'ADMIN'
        ? tRoles('ADMIN')
        : tRoles('COUNSELOR');

  return (
    <AppLayout
      items={sidebarItems}
      title={tPortal('counselorTitle')}
      userName={session.user.name}
      userRole={roleLabel}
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

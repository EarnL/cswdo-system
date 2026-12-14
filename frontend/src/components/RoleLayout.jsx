import React, { createContext, useContext, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import ThemeToggle from './ThemeProvider';
import LogoutButton from './LogoutButton';
import NotificationBell from './NotificationBell';
import HeaderProfileChip from './HeaderProfileChip';
import { NotificationProvider } from './NotificationContext';
import api from '../api';
import './CHOWorkspace.css';

const InsideRoleLayoutContext = createContext(false);

const roleInfo = {
  cdw: {
    title: 'CDW',
    icon: 'profile',
    fullTitle: 'Child Development Worker',
    navItems: [
      { section: 'Main', label: 'Dashboard', icon: 'dashboard', href: '/cdw' },
      { section: 'Main', label: 'Notifications', icon: 'bell', href: '/cdw/notifications' },
      { section: 'Records', label: 'Center Information', icon: 'building', href: '/cdw/cdc-information' },
      { section: 'Records', label: 'Accreditation Requirements', icon: 'shield', href: '/cdw/accreditation-requirements' },
      { section: 'Records', label: 'Child Profiles', icon: 'children', href: '/cdw/students' },
      { section: 'Records', label: 'Daily Class Attendance', icon: 'calendar', href: '/cdw/attendance' },
      { section: 'Records', label: 'Monitoring Reports', icon: 'reports', href: '/cdw/reports' },
      { section: 'Records', label: 'Center Reports', icon: 'reports', href: '/cdw/cdc-reports' },
      { section: 'Programs', label: 'Accreditation', icon: 'shield', href: '/cdw/accreditation' },
      { section: 'Programs', label: 'Regular Programs', icon: 'programs', href: '/cdw/regular-programs' },
      { section: 'Programs', label: 'Curriculum Implementation', icon: 'curriculum', href: '/cdw/curriculum-assessment' },
      { section: 'Programs', label: 'ECCD Checklist', icon: 'children', href: '/cdw/special-needs' },
      { section: 'Account', label: 'My Profile', icon: 'profile', href: '/cdw/profile' },
    ],
  },
  staff: {
    title: 'STAFF',
    icon: 'users',
    fullTitle: 'CSWDO Staff',
    navItems: [
      { section: 'Main', label: 'Dashboard', icon: 'dashboard', href: '/staff' },
      { section: 'Main', label: 'Notifications', icon: 'bell', href: '/staff/notifications' },
      { section: 'Records', label: 'Child Development Centers', icon: 'building', href: '/staff/daycare-centers' },
      { section: 'Records', label: 'Population Data', icon: 'population', href: '/staff/population-data' },
      { section: 'Records', label: 'Data Requests', icon: 'reports', href: '/staff/data-requests' },
      { section: 'Records', label: 'Monitoring Reports', icon: 'reports', href: '/staff/reports' },
      { section: 'Records', label: 'Center Reports', icon: 'reports', href: '/staff/cdc-reports' },
      { section: 'Analytics', label: 'Population & Center Map', icon: 'heatmap', href: '/staff/population-map' },
      { section: 'Analytics', label: 'Service Coverage Gaps', icon: 'gap', href: '/staff/service-gap-analytics' },
      { section: 'Analytics', label: 'National Standards Comparison', icon: 'trophy', href: '/staff/national-benchmark' },
      { section: 'Programs', label: 'Program Overview', icon: 'programs', href: '/staff/operations' },
      { section: 'Programs', label: 'ECCD Checklist Results', icon: 'children', href: '/staff/operations/special-needs' },
      { section: 'Programs', label: 'Accreditation', icon: 'shield', href: '/staff/accreditation' },
      { section: 'Programs', label: 'CDC Registrations', icon: 'registration', href: '/staff/cdc-registrations' },
      { section: 'Programs', label: 'Regular Programs', icon: 'programs', href: '/staff/regular-programs' },
      { section: 'Programs', label: 'Class Attendance', icon: 'calendar', href: '/staff/attendance' },
      { section: 'Programs', label: 'Curriculum Review', icon: 'curriculum', href: '/staff/curriculum-assessment' },
      { section: 'Account', label: 'My Profile', icon: 'profile', href: '/staff/profile' },
    ],
  },
  cho: {
    title: 'CHO',
    icon: 'children',
    fullTitle: 'City Health Office',
    navItems: [
      { section: 'Main', label: 'Dashboard', icon: 'dashboard', href: '/cho' },
      { section: 'Main', label: 'Notifications', icon: 'bell', href: '/cho/notifications' },
      { section: 'Main', label: 'Data Requests', icon: 'reports', href: '/cho/data-requests' },
      { section: 'Main', label: 'My Submissions', icon: 'upload', href: '/cho/submissions' },
      { section: 'Account', label: 'My Profile', icon: 'profile', href: '/cho/profile' },
    ],
  },
  barangay: {
    title: 'BARANGAY',
    icon: 'building',
    fullTitle: 'Barangay LGU Official',
    navItems: [
      { section: 'Main', label: 'Dashboard', icon: 'dashboard', href: '/barangay' },
      { section: 'Main', label: 'Notifications', icon: 'bell', href: '/barangay/notifications' },
      { section: 'CDC Registration', label: 'Register a CDC', icon: 'registration', href: '/barangay/register-cdc' },
      { section: 'CDC Registration', label: 'My Registrations', icon: 'reports', href: '/barangay/registrations' },
      { section: 'Monitoring', label: 'Barangay CDCs & Results', icon: 'shield', href: '/barangay/centers' },
      { section: 'Account', label: 'My Profile', icon: 'profile', href: '/barangay/profile' },
    ],
  },
  planning: {
    title: 'PLANNING',
    icon: 'map',
    fullTitle: 'City Planning Office',
    navItems: [
      { section: 'Main', label: 'Review Dashboard', icon: 'population', href: '/planning' },
      { section: 'Main', label: 'Notifications', icon: 'bell', href: '/planning/notifications' },
      { section: 'Population Review', label: 'Data Requests', icon: 'reports', href: '/planning/data-requests' },
      { section: 'Monitoring', label: 'Population & Center Map', icon: 'heatmap', href: '/planning/population-map' },
      { section: 'Monitoring', label: 'Service Coverage Overview', icon: 'gap', href: '/planning/service-coverage' },
      { section: 'Account', label: 'My Profile', icon: 'profile', href: '/planning/profile' },
    ],
  },
};

function RoleLayout({ role, children }) {
  const insideLayout = useContext(InsideRoleLayoutContext);
  const location = useLocation();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      const saved = window.localStorage.getItem('cswdoSidebarCollapsed');
      return saved ? Boolean(JSON.parse(saved)) : false;
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cdwGrantReady, setCdwGrantReady] = useState(role !== 'cdw');

  useEffect(() => {
    if (insideLayout) return;
    try {
      window.localStorage.setItem('cswdoSidebarCollapsed', JSON.stringify(isSidebarCollapsed));
    } catch {
      // Ignore storage write errors.
    }
  }, [isSidebarCollapsed, insideLayout]);

  useEffect(() => {
    if (insideLayout || role !== 'cdw') return undefined;
    let mounted = true;
    async function loadGrantStatus() {
      try {
        const response = await api.get('/cdcs/', { params: { assigned_to_me: true }, cache: false, silent: true });
        const assignedCdc = Array.isArray(response.data) ? response.data[0] : null;
        if (mounted) setCdwGrantReady(Boolean(assignedCdc?.has_valid_grant_to_operate));
      } catch (error) {
        if (mounted) setCdwGrantReady(false);
      }
    }
    loadGrantStatus();
    return () => {
      mounted = false;
    };
  }, [role, insideLayout]);

  if (insideLayout) {
    return <>{children || <Outlet />}</>;
  }

  const info = roleInfo[role] || roleInfo.staff;
  const profileHref = {
    cdw: '/cdw/profile',
    staff: '/staff/profile',
    barangay: '/barangay/profile',
    cho: '/cho/profile',
    planning: '/planning/profile',
  }[role] || '/admin/profile';

  const layoutMarginClass = isSidebarCollapsed ? 'ml-0 lg:ml-20' : 'ml-0 lg:ml-72';
  const cdwPreGrantAllowed = new Set([
    '/cdw',
    '/cdw/notifications',
    '/cdw/accreditation-requirements',
    '/cdw/accreditation',
    '/cdw/profile',
  ]);
  const visibleNavItems = role === 'cdw' && !cdwGrantReady
    ? info.navItems.filter((item) => cdwPreGrantAllowed.has(item.href))
    : info.navItems;
  const activeNav = visibleNavItems
    .filter((item) => location.pathname === item.href || location.pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];

  return (
    <InsideRoleLayoutContext.Provider value={true}>
      <NotificationProvider>
        <div className={`lgu-shell h-screen overflow-hidden ${role === 'cho' ? 'cho-workspace' : ''}`}>
          <a
            href="#workspace-main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[9999] focus:rounded-lg focus:bg-brand-navy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
          >
            Skip to main content
          </a>
          <Sidebar
            navItems={visibleNavItems}
            subtitle={info.fullTitle}
            collapsed={isSidebarCollapsed}
            onToggle={() => setIsSidebarCollapsed((prev) => !prev)}
            mobileOpen={mobileMenuOpen}
            onMobileClose={() => setMobileMenuOpen(false)}
          />

          <div className={`${layoutMarginClass} flex h-screen flex-col overflow-y-auto transition-all duration-300`}>
            <header className="app-header-enter sticky top-0 z-20 border-b border-brand-border bg-brand-soft/95 shadow-sm backdrop-blur">
              <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    id="mobile-menu-toggle"
                    type="button"
                    onClick={() => setMobileMenuOpen(true)}
                    aria-label="Open navigation menu"
                    aria-expanded={mobileMenuOpen}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-brand-navy hover:text-brand-navy lg:hidden"
                  >
                    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <path d="M4 7h16M4 12h16M4 17h16" />
                    </svg>
                  </button>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-hover">{info.fullTitle}</p>
                    <p className="truncate text-lg font-bold text-brand-navy sm:text-xl">{activeNav?.label || `${info.title} Workspace`}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
                  <ThemeToggle />
                  <NotificationBell />
                  <div className="hidden items-center gap-3 sm:flex">
                    <HeaderProfileChip
                      href={profileHref}
                      fallbackTitle={info.title}
                      fallbackSubtitle={{
                        cdw: 'CDW',
                        staff: 'CSWDO Staff',
                        cho: 'CHO',
                        planning: 'City Planning',
                      }[role] || info.title}
                    />
                  </div>
                  <LogoutButton className="lgu-button-danger" />
                </div>
              </div>
            </header>

            <main id="workspace-main" className="flex-1 p-3 sm:p-5">
              <div key={location.pathname} className="app-page-enter motion-stagger">
                {children || <Outlet />}
              </div>
            </main>
          </div>
        </div>
      </NotificationProvider>
    </InsideRoleLayoutContext.Provider>
  );
}

export default RoleLayout;

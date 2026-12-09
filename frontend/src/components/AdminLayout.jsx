import React, { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import ThemeToggle from './ThemeProvider';
import LogoutButton from './LogoutButton';
import NotificationBell from './NotificationBell';
import HeaderProfileChip from './HeaderProfileChip';
import { NotificationProvider } from './NotificationContext';

function AdminLayout() {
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

  useEffect(() => {
    try {
      window.localStorage.setItem('cswdoSidebarCollapsed', JSON.stringify(isSidebarCollapsed));
    } catch {
      // Ignore storage write errors.
    }
  }, [isSidebarCollapsed]);

  const navItems = [
    { section: 'Main', href: '/admin', label: 'Dashboard', icon: 'dashboard' },
    { section: 'Main', href: '/admin/notifications', label: 'Notifications', icon: 'bell' },
    { section: 'Records', href: '/admin/daycare-centers', label: 'Child Development Centers', icon: 'building' },
    { section: 'Records', href: '/admin/reports', label: 'Monitoring Reports', icon: 'reports' },
    { section: 'Records', href: '/admin/cdc-reports', label: 'Center Reports', icon: 'reports' },
    { section: 'Records', href: '/admin/population-data', label: 'Population Data', icon: 'population' },
    { section: 'Records', href: '/admin/data-requests', label: 'Data Requests', icon: 'reports' },
    { section: 'Analytics', href: '/admin/population-map', label: 'Population & Center Map', icon: 'map' },
    { section: 'Analytics', href: '/admin/service-gap-analytics', label: 'Service Coverage Gaps', icon: 'gap' },
    { section: 'Analytics', href: '/admin/analytics', label: 'Center Performance', icon: 'analytics' },
    { section: 'Analytics', href: '/admin/predictive-analytics', label: 'Predictive Analytics', icon: 'forecast' },
    { section: 'Analytics', href: '/admin/national-benchmark', label: 'National Standards Comparison', icon: 'trophy' },
    { section: 'Programs', href: '/admin/accreditation', label: 'Accreditation', icon: 'shield' },
    { section: 'Programs', href: '/admin/cdc-registrations', label: 'CDC Registrations', icon: 'registration' },
    { section: 'Programs', href: '/admin/programs', label: 'Program Overview', icon: 'programs' },
    { section: 'Programs', href: '/admin/curriculum-assessment', label: 'Curriculum Monitoring', icon: 'curriculum' },
    { section: 'Programs', href: '/admin/snp', label: 'SNP Planning', icon: 'nutrition' },
    { section: 'Administration', href: '/admin/users', label: 'Users & Roles', icon: 'users' },
    { section: 'Administration', href: '/admin/cdc-registration', label: 'Register a Center', icon: 'registration' },
    { section: 'Account', href: '/admin/profile', label: 'My Profile', icon: 'profile' },
  ];

  const activeNav = navItems
    .filter((item) => location.pathname === item.href || location.pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const layoutMarginClass = isSidebarCollapsed ? 'ml-0 lg:ml-20' : 'ml-0 lg:ml-72';

  return (
    <NotificationProvider>
    <div className="lgu-shell h-screen overflow-hidden">
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[9999] focus:rounded-lg focus:bg-brand-navy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      <Sidebar
        navItems={navItems}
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
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-hover">CSWDO Lucena City · Admin</p>
                <p className="truncate text-lg font-bold text-brand-navy sm:text-xl">{activeNav?.label || 'Admin Workspace'}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
              <ThemeToggle />
              <NotificationBell />
              <div className="hidden items-center gap-3 sm:flex">
                <HeaderProfileChip
                  href="/admin/profile"
                  fallbackTitle="Admin"
                  fallbackSubtitle="CSWDO Admin"
                />
              </div>
              <LogoutButton className="lgu-button-danger" />
            </div>
          </div>
        </header>

        <main id="workspace-main" className="flex-1 p-3 sm:p-5">
          <div key={location.pathname} className="app-page-enter motion-stagger">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
    </NotificationProvider>
  );
}

export default AdminLayout;

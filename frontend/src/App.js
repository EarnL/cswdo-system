import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import GlobalLoadingIndicator from './components/GlobalLoadingIndicator';
import { ToastProvider } from './components/ToastProvider';
import { ThemeProvider } from './components/ThemeProvider';
import { LoadingState } from './components/LoadingState';
import { getStoredAuth, subscribeAuthChange } from './utils/authSession';

import LandingPage from './pages/LandingPage';
import Login from './pages/Login';
import NotFoundPage from './pages/NotFoundPage';
import AdminLayout from './components/AdminLayout';
import RoleLayout from './components/RoleLayout';
import GrantToOperateGate from './components/GrantToOperateGate';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const DaycareCentersPage = lazy(() => import('./pages/DaycareCentersPage'));
const CDCDetailPage = lazy(() => import('./pages/CDCDetailPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const CDCPeriodicReportsPage = lazy(() => import('./pages/CDCPeriodicReportsPage'));
const CdcReportsPage = lazy(() => import('./pages/CdcReportsPage'));
const ReportFormReviewPage = lazy(() => import('./pages/ReportFormReviewPage'));
const ReportDetailsPage = lazy(() => import('./pages/ReportDetailsPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const PredictiveAnalyticsPage = lazy(() => import('./pages/PredictiveAnalyticsPage'));
const NationalBenchmarkPage = lazy(() => import('./pages/NationalBenchmarkPage'));
const AccreditationPage = lazy(() => import('./pages/AccreditationPage'));
const AccreditationRequirementsPage = lazy(() => import('./pages/AccreditationRequirementsPage'));
const CDCRegistrationForm = lazy(() => import('./pages/CDCRegistrationForm'));
const SNPPage = lazy(() => import('./pages/SNPPage'));
const CDWDashboard = lazy(() => import('./pages/CDWDashboard'));
const CDWCDCInformationPage = lazy(() => import('./pages/CDWCDCInformationPage'));
const CDWReportForm = lazy(() => import('./pages/CDWReportForm'));
const CDCProfileForm = lazy(() => import('./pages/CDCProfileForm'));
const CDWReportsCenter = lazy(() => import('./pages/CDWReportsCenter'));
const QuarterlyReportFormPage = lazy(() => import('./pages/QuarterlyReportFormPage'));
const RegularProgramsPage = lazy(() => import('./pages/RegularProgramsPage'));
const RegularProgramDetailPage = lazy(() => import('./pages/RegularProgramDetailPage'));
const SpecialNeedsAssessmentPage = lazy(() => import('./pages/SpecialNeedsAssessmentPage'));
const SpecialNeedsSummaryPage = lazy(() => import('./pages/SpecialNeedsSummaryPage'));
const CDCCurriculumPage = lazy(() => import('./pages/CDCCurriculumPage'));
const AdminProgramsPage = lazy(() => import('./pages/AdminProgramsPage'));
const AdminProgramDetailPage = lazy(() => import('./pages/AdminProgramDetailPage'));
const AdminProgramRecordDetailPage = lazy(() => import('./pages/AdminProgramRecordDetailPage'));
const RoleDashboard = lazy(() => import('./pages/RoleDashboard'));
const MyProfile = lazy(() => import('./pages/MyProfile'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const CHODashboard = lazy(() => import('./pages/CHODashboard'));
const PopulationRequestsPage = lazy(() => import('./pages/PopulationRequestsPage'));
const CityPlanningDashboard = lazy(() => import('./pages/CityPlanningDashboard'));
const PopulationDataPage = lazy(() => import('./pages/PopulationDataPage'));
const CoverageMapPage = lazy(() => import('./pages/CoverageMapPage'));
const PopulationMapPage = lazy(() => import('./pages/PopulationMapPage'));
const ServiceGapAnalyticsPage = lazy(() => import('./pages/ServiceGapAnalyticsPage'));
const UserManagementPage = lazy(() => import('./pages/UserManagementPage'));
const CDCPapersWorkspace = lazy(() => import('./pages/CDCPapersWorkspace'));
const CDCPaperDetailPage = lazy(() => import('./pages/CDCPaperDetailPage'));
const StudentProfilesPage = lazy(() => import('./pages/StudentProfilesPage'));
const AddChildPage = lazy(() => import('./pages/AddChildPage'));
const StudentAssessmentResultsPage = lazy(() => import('./pages/StudentAssessmentResultsPage'));
const HealthCheckupRecordsPage = lazy(() => import('./pages/HealthCheckupRecordsPage'));
const BarangayDashboardPage = lazy(() => import('./pages/BarangayDashboardPage'));
const BarangayCDCRegistrationPage = lazy(() => import('./pages/BarangayCDCRegistrationPage'));
const BarangayCentersPage = lazy(() => import('./pages/BarangayCentersPage'));
const CDCRegistrationReviewPage = lazy(() => import('./pages/CDCRegistrationReviewPage'));
const DailyAttendancePage = lazy(() => import('./pages/DailyAttendancePage'));

function AnimatedPage({ children }) {
  const location = useLocation();

  return (
    <div key={location.pathname} className="app-page-enter motion-stagger">
      {children}
    </div>
  );
}

function PageFallback() {
  return (
    <div className="mx-auto max-w-4xl py-10">
      <LoadingState title="Loading workspace…" message="Preparing page modules." />
    </div>
  );
}

function RequireRole({ auth, allowedRoles, children }) {
  if (!auth.token || !allowedRoles.includes(auth.role)) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function App() {
  const [auth, setAuth] = useState(getStoredAuth);

  useEffect(() => subscribeAuthChange(setAuth), []);

  const withAnimation = (element) => <AnimatedPage>{element}</AnimatedPage>;

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ThemeProvider>
          <ToastProvider>
            <GlobalLoadingIndicator />
            <Suspense fallback={<PageFallback />}>
              <Routes>
                {/* PUBLIC & LOGIN */}
                <Route path="/" element={withAnimation(<LandingPage />)} />
                <Route path="/login" element={withAnimation(<Login />)} />
                <Route path="/register" element={<Navigate to="/" replace />} />

                {/* ADMIN */}
                <Route
                  path="/admin"
                  element={
                    <RequireRole auth={auth} allowedRoles={['admin']}>
                      <AdminLayout />
                    </RequireRole>
                  }
                >
                  <Route index element={<Dashboard />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="users" element={<UserManagementPage />} />
                  <Route path="daycare-centers" element={<DaycareCentersPage />} />
                  <Route path="daycare-centers/:cdcId" element={<CDCDetailPage />} />
                  <Route path="daycare-centers/:cdcId/pre-opening" element={<AccreditationRequirementsPage review />} />
                  <Route path="daycare-centers/:cdcId/papers" element={<CDCPapersWorkspace />} />
                  <Route path="daycare-centers/:cdcId/papers/forms" element={<CDCDetailPage mode="records-form" />} />
                  <Route path="daycare-centers/:cdcId/papers/:paperId" element={<CDCPaperDetailPage />} />
                  <Route path="daycare-centers/:cdcId/edit" element={<CDCRegistrationForm />} />
                  <Route path="reports" element={<ReportsPage />} />
                  <Route path="reports/details/:section" element={<ReportDetailsPage />} />
                  <Route path="cdc-reports/:reportMode" element={<CDCPeriodicReportsPage />} />
                  <Route path="cdc-reports" element={<CDCPeriodicReportsPage />} />
                  <Route path="reports/cdc/:cdcId" element={<CdcReportsPage />} />
                  <Route path="reports/cdc/:cdcId/forms/:reportId" element={<ReportFormReviewPage />} />
                  <Route path="population-data" element={<PopulationDataPage />} />
                  <Route path="data-requests" element={<PopulationRequestsPage role="admin" />} />
                  <Route path="data-requests/:requestId" element={<PopulationRequestsPage role="admin" />} />
                  <Route path="service-gap-analytics" element={<ServiceGapAnalyticsPage />} />
                  <Route path="coverage-map" element={<CoverageMapPage />} />
                  <Route path="population-map" element={<PopulationMapPage />} />
                  <Route path="analytics" element={<AnalyticsPage />} />
                  <Route path="predictive-analytics" element={<PredictiveAnalyticsPage />} />
                  <Route path="national-benchmark" element={<NationalBenchmarkPage />} />
                  <Route path="accreditation" element={<AccreditationPage />} />
                  <Route path="accreditation/:requestId" element={<AccreditationPage />} />
                  <Route path="programs" element={<AdminProgramsPage />} />
                  <Route path="programs/:programId" element={<AdminProgramDetailPage />} />
                  <Route path="programs/:programId/:recordId" element={<AdminProgramRecordDetailPage />} />
                  <Route path="regular-programs" element={<RegularProgramsPage />} />
                  <Route path="regular-programs/:programSection" element={<RegularProgramsPage />} />
                  <Route path="regular-programs/:programSection/:recordId" element={<RegularProgramDetailPage />} />
                  <Route path="attendance" element={<DailyAttendancePage />} />
                  <Route path="curriculum-assessment" element={<CDCCurriculumPage />} />
                  <Route path="cdc-registration" element={<Navigate to="/admin/cdc-registrations" replace />} />
                  <Route path="cdc-registrations" element={<CDCRegistrationReviewPage />} />
                  <Route path="snp" element={<SNPPage />} />
                  <Route path="profile" element={<MyProfile />} />
                  <Route path="dashboard" element={<Navigate to="/admin" replace />} />
                </Route>

                {/* CDW (nested under persistent RoleLayout) */}
                <Route
                  path="/cdw"
                  element={
                    <RequireRole auth={auth} allowedRoles={['cdw']}>
                      <RoleLayout role="cdw" />
                    </RequireRole>
                  }
                >
                  <Route index element={<CDWDashboard />} />
                  <Route path="report" element={<GrantToOperateGate><CDWReportForm /></GrantToOperateGate>} />
                  <Route path="reports/submissions/:reportId" element={<GrantToOperateGate><ReportFormReviewPage /></GrantToOperateGate>} />
                  <Route path="reports" element={<GrantToOperateGate><CDWReportsCenter /></GrantToOperateGate>} />
                  <Route path="cdc-reports/:reportMode" element={<GrantToOperateGate><CDCPeriodicReportsPage /></GrantToOperateGate>} />
                  <Route path="cdc-reports" element={<GrantToOperateGate><CDCPeriodicReportsPage /></GrantToOperateGate>} />
                  <Route path="cdc-information" element={<CDWCDCInformationPage />} />
                  <Route path="cdc-information/:cdcId" element={<CDCDetailPage />} />
                  <Route path="quarterly-reports/:reportType" element={<GrantToOperateGate><QuarterlyReportFormPage /></GrantToOperateGate>} />
                  <Route path="form7" element={<CDCProfileForm />} />
                  <Route path="accreditation" element={<AccreditationPage />} />
                  <Route path="accreditation-requirements/:cdcId?/:section?" element={<AccreditationRequirementsPage />} />
                  <Route path="regular-programs" element={<GrantToOperateGate><RegularProgramsPage /></GrantToOperateGate>} />
                  <Route path="regular-programs/:programSection" element={<GrantToOperateGate><RegularProgramsPage /></GrantToOperateGate>} />
                  <Route path="regular-programs/:programSection/:recordId" element={<GrantToOperateGate><RegularProgramDetailPage /></GrantToOperateGate>} />
                  <Route path="curriculum-assessment" element={<GrantToOperateGate><CDCCurriculumPage /></GrantToOperateGate>} />
                  <Route path="special-needs" element={<GrantToOperateGate><SpecialNeedsAssessmentPage key="records" /></GrantToOperateGate>} />
                  <Route path="special-needs/new" element={<GrantToOperateGate><SpecialNeedsAssessmentPage key="new" /></GrantToOperateGate>} />
                  <Route path="special-needs/:assessmentId" element={<GrantToOperateGate><SpecialNeedsAssessmentPage /></GrantToOperateGate>} />
                  <Route path="reports/special-needs-summary" element={<GrantToOperateGate><SpecialNeedsSummaryPage /></GrantToOperateGate>} />
                  <Route path="students" element={<GrantToOperateGate><StudentProfilesPage /></GrantToOperateGate>} />
                  <Route path="attendance" element={<GrantToOperateGate><DailyAttendancePage /></GrantToOperateGate>} />
                  <Route path="students/health-records" element={<GrantToOperateGate><HealthCheckupRecordsPage /></GrantToOperateGate>} />
                  <Route path="students/:childId/health-records" element={<GrantToOperateGate><HealthCheckupRecordsPage /></GrantToOperateGate>} />
                  <Route path="students/assessment-results" element={<GrantToOperateGate><StudentAssessmentResultsPage /></GrantToOperateGate>} />
                  <Route path="students/:childId/assessment-results" element={<GrantToOperateGate><StudentAssessmentResultsPage /></GrantToOperateGate>} />
                  <Route path="students/add" element={<GrantToOperateGate><AddChildPage /></GrantToOperateGate>} />
                  <Route path="students/:childId" element={<GrantToOperateGate><StudentProfilesPage /></GrantToOperateGate>} />
                  <Route path="profile" element={<MyProfile />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="papers/:cdcId" element={<CDCPapersWorkspace />} />
                  <Route path="papers/:cdcId/forms" element={<CDCDetailPage mode="records-form" />} />
                  <Route path="papers/:cdcId/:paperId" element={<CDCPaperDetailPage />} />
                </Route>

                {/* CHO (nested under persistent RoleLayout) */}
                <Route
                  path="/cho"
                  element={
                    <RequireRole auth={auth} allowedRoles={['cho']}>
                      <RoleLayout role="cho" />
                    </RequireRole>
                  }
                >
                  <Route index element={<PopulationRequestsPage role="cho" mode="dashboard" />} />
                  <Route path="data-requests" element={<PopulationRequestsPage role="cho" />} />
                  <Route path="data-requests/:requestId" element={<PopulationRequestsPage role="cho" />} />
                  <Route path="submissions" element={<PopulationRequestsPage role="cho" mode="submissions" />} />
                  <Route path="submissions/earlier" element={<CHODashboard historyOnly />} />
                  <Route path="notifications" element={<NotificationsPage compact />} />
                  <Route path="profile" element={<MyProfile />} />
                  <Route path="*" element={<Navigate to="/cho" replace />} />
                </Route>

                {/* STAFF (nested under persistent RoleLayout) */}
                <Route
                  path="/staff"
                  element={
                    <RequireRole auth={auth} allowedRoles={['staff']}>
                      <RoleLayout role="staff" />
                    </RequireRole>
                  }
                >
                  <Route index element={<RoleDashboard role="staff" />} />
                  <Route path="operations" element={<AdminProgramsPage />} />
                  <Route path="operations/:programId" element={<AdminProgramDetailPage />} />
                  <Route path="operations/:programId/:recordId" element={<AdminProgramRecordDetailPage />} />
                  <Route path="programs" element={<Navigate to="/staff/operations" replace />} />
                  <Route path="reports" element={<ReportsPage />} />
                  <Route path="reports/details/:section" element={<ReportDetailsPage />} />
                  <Route path="cdc-reports/:reportMode" element={<CDCPeriodicReportsPage />} />
                  <Route path="cdc-reports" element={<CDCPeriodicReportsPage />} />
                  <Route path="daycare-centers" element={<DaycareCentersPage />} />
                  <Route path="daycare-centers/:cdcId/pre-opening" element={<AccreditationRequirementsPage review />} />
                  <Route path="daycare-centers/:cdcId" element={<CDCDetailPage />} />
                  <Route path="daycare-centers/:cdcId/papers" element={<CDCPapersWorkspace />} />
                  <Route path="daycare-centers/:cdcId/papers/forms" element={<CDCDetailPage mode="records-form" />} />
                  <Route path="daycare-centers/:cdcId/papers/:paperId" element={<CDCPaperDetailPage />} />
                  <Route path="reports/cdc/:cdcId" element={<CdcReportsPage />} />
                  <Route path="reports/cdc/:cdcId/forms/:reportId" element={<ReportFormReviewPage />} />
                  <Route path="population-data" element={<PopulationDataPage />} />
                  <Route path="data-requests" element={<PopulationRequestsPage role="staff" />} />
                  <Route path="data-requests/:requestId" element={<PopulationRequestsPage role="staff" />} />
                  <Route path="service-gap-analytics" element={<ServiceGapAnalyticsPage />} />
                  <Route path="population-map" element={<PopulationMapPage />} />
                  <Route path="regular-programs" element={<RegularProgramsPage />} />
                  <Route path="regular-programs/:programSection" element={<RegularProgramsPage />} />
                  <Route path="regular-programs/:programSection/:recordId" element={<RegularProgramDetailPage />} />
                  <Route path="attendance" element={<DailyAttendancePage />} />
                  <Route path="curriculum-assessment" element={<CDCCurriculumPage />} />
                  <Route path="national-benchmark" element={<NationalBenchmarkPage />} />
                  <Route path="accreditation" element={<AccreditationPage />} />
                  <Route path="cdc-registrations" element={<CDCRegistrationReviewPage />} />
                  <Route path="profile" element={<MyProfile />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                </Route>

                {/* CITY PLANNING (nested under persistent RoleLayout) */}
                <Route
                  path="/planning"
                  element={
                    <RequireRole auth={auth} allowedRoles={['planning', 'city_planning']}>
                      <RoleLayout role="planning" />
                    </RequireRole>
                  }
                >
                  <Route index element={<CityPlanningDashboard />} />
                  <Route path="data-requests" element={<PopulationRequestsPage role="planning" />} />
                  <Route path="data-requests/:requestId" element={<PopulationRequestsPage role="planning" />} />
                  <Route path="profile" element={<MyProfile />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="population-map" element={<PopulationMapPage />} />
                  <Route path="service-coverage" element={<ServiceGapAnalyticsPage />} />
                  <Route path="*" element={<Navigate to="/planning" replace />} />
                </Route>

                {/* BARANGAY OFFICIAL (nested under persistent RoleLayout) */}
                <Route
                  path="/barangay"
                  element={
                    <RequireRole auth={auth} allowedRoles={['barangay']}>
                      <RoleLayout role="barangay" />
                    </RequireRole>
                  }
                >
                  <Route index element={<BarangayDashboardPage />} />
                  <Route path="register-cdc" element={<BarangayCDCRegistrationPage />} />
                  <Route path="registrations" element={<CDCRegistrationReviewPage />} />
                  <Route path="registrations/:regId/edit" element={<BarangayCDCRegistrationPage />} />
                  <Route path="centers" element={<BarangayCentersPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="profile" element={<MyProfile />} />
                  <Route path="*" element={<Navigate to="/barangay" replace />} />
                </Route>

                {/* FALLBACK 404 */}
                <Route path="*" element={withAnimation(<NotFoundPage />)} />
              </Routes>
            </Suspense>
          </ToastProvider>
        </ThemeProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;

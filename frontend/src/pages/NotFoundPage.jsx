import React from 'react';
import { Link } from 'react-router-dom';
import { getStoredAuth } from '../utils/authSession';

const roleHome = {
  admin: '/admin',
  staff: '/staff',
  cdw: '/cdw',
  cho: '/cho',
  planning: '/planning',
  city_planning: '/planning',
};

function NotFoundPage() {
  const { token, role } = getStoredAuth();
  const homeHref = (token && roleHome[role]) || '/';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-brand-hover">Error 404</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The page you tried to open does not exist or may have moved.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to={homeHref} className="lgu-button-primary">
            Return to workspace
          </Link>
          <Link to="/" className="lgu-button-secondary">
            Public map
          </Link>
        </div>
      </div>
    </div>
  );
}

export default NotFoundPage;

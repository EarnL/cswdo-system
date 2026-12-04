import React, { useState } from 'react';
import api from '../api';
import { clearStoredSession } from '../utils/authSession';

function LogoutButton({ className = '' }) {
  const [signingOut, setSigningOut] = useState(false);

  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await api.post('/media-session/logout/', {}, { timeout: 5000 });
    } catch (error) {
      // Local sign-out still completes if the server is unavailable.
    }
    clearStoredSession({ notify: true });
    window.location.href = '/';
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={signingOut}
      className={className || 'lgu-button-danger'}
    >
      {signingOut ? 'Signing out…' : 'Logout'}
    </button>
  );
}

export default LogoutButton;

const SESSION_KEYS = [
  'access',
  'refresh',
  'role',
  'username',
  'profile_summary',
  'selected_barangay_id',
  'selected_barangay_name',
  'cswdo_session_mode',
];

const SESSION_MODE_KEY = 'cswdo_session_mode';
const SESSION_ALIVE_KEY = 'cswdo_session_alive';

export function clearStoredSession({ notify = false } = {}) {
  try {
    SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
    sessionStorage.removeItem(SESSION_ALIVE_KEY);
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
  if (notify && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('cswdo-account-change'));
  }
}

export function markSessionPersistence(remember) {
  try {
    if (remember) {
      localStorage.setItem(SESSION_MODE_KEY, 'persistent');
      sessionStorage.removeItem(SESSION_ALIVE_KEY);
    } else {
      localStorage.setItem(SESSION_MODE_KEY, 'session');
      sessionStorage.setItem(SESSION_ALIVE_KEY, '1');
    }
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
}

export function enforceSessionPersistence() {
  try {
    if (localStorage.getItem(SESSION_MODE_KEY) === 'session' && !sessionStorage.getItem(SESSION_ALIVE_KEY)) {
      SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
    }
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
}

// Run immediately on boot so non-remembered sessions end cleanly when a browser tab/window is closed.
enforceSessionPersistence();

export function getStoredAuth() {
  enforceSessionPersistence();
  try {
    return {
      token: localStorage.getItem('access') || '',
      role: localStorage.getItem('role') || '',
      username: localStorage.getItem('username') || '',
    };
  } catch {
    return { token: '', role: '', username: '' };
  }
}

export function subscribeAuthChange(callback) {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback(getStoredAuth());
  window.addEventListener('cswdo-account-change', handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener('cswdo-account-change', handler);
    window.removeEventListener('storage', handler);
  };
}

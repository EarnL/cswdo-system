const SESSION_KEYS = [
  'access',
  'refresh',
  'role',
  'username',
  'profile_summary',
  'selected_barangay_id',
  'selected_barangay_name',
];

export function clearStoredSession({ notify = false } = {}) {
  try {
    SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
  if (notify && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('cswdo-account-change'));
  }
}

export function getStoredAuth() {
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

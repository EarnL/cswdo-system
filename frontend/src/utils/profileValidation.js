export const requiredProfileFields = ['first_name', 'last_name', 'email', 'phone_number', 'employee_id'];
export const profileFieldLabels = {
  first_name: 'First name', last_name: 'Last name', email: 'Email', phone_number: 'Phone number',
  date_of_birth: 'Date of birth', address: 'Address', bio: 'Bio', department: 'Department',
  position: 'Position', employee_id: 'Employee ID', emergency_contact_name: 'Contact name',
  emergency_contact_number: 'Contact number',
};
export const profileMaxLengths = {
  first_name: 150, last_name: 150, email: 254, phone_number: 15, address: 200, bio: 500,
  department: 100, position: 100, employee_id: 20, emergency_contact_name: 100, emergency_contact_number: 15,
};

export function validateProfileField(name, input) {
  const value = String(input ?? '').trim();
  const label = profileFieldLabels[name] || 'This field';
  if (!value) return requiredProfileFields.includes(name) ? `${label} is required.` : '';
  if (profileMaxLengths[name] && value.length > profileMaxLengths[name]) {
    return `${label} must be ${profileMaxLengths[name]} characters or fewer.`;
  }
  if (['first_name', 'last_name', 'emergency_contact_name'].includes(name) && !/\p{L}/u.test(value)) {
    return `Enter a valid ${label.toLowerCase()} containing letters.`;
  }
  if (name === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return 'Enter a valid email address, such as name@example.com.';
  }
  if (name === 'employee_id' && !/[\p{L}\p{N}]/u.test(value)) {
    return 'Enter a valid employee ID containing letters or numbers.';
  }
  if (['phone_number', 'emergency_contact_number'].includes(name)) {
    const digits = value.replace(/\D/g, '');
    if (!/^\+?[\d\s()-]+$/.test(value) || digits.length < 7 || digits.length > 15) {
      return 'Enter a valid phone number with 7–15 digits. You may include +, spaces, or hyphens.';
    }
  }
  if (name === 'date_of_birth') {
    const date = new Date(`${value}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [year, month, day] = value.split('-').map(Number);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !year || Number.isNaN(date.getTime()) ||
        date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day) {
      return 'Enter a valid date of birth.';
    }
    if (date > today) return 'Date of birth cannot be in the future.';
  }
  return '';
}

export function validateProfile(profile) {
  return Object.fromEntries(Object.keys(profileFieldLabels)
    .map((name) => [name, validateProfileField(name, profile[name])])
    .filter(([, error]) => error));
}

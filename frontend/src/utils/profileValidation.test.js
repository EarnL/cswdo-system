import { validateProfile, validateProfileField } from './profileValidation';

test('rejects whitespace-only required values and accepts international names', () => {
  expect(Object.keys(validateProfile({}))).toEqual(['first_name', 'last_name', 'email', 'phone_number', 'employee_id']);
  expect(validateProfileField('first_name', '  ')).toMatch(/required/);
  expect(validateProfileField('first_name', '12345')).toMatch(/containing letters/);
  expect(validateProfileField('last_name', "Dela Cruz-Santos O’Neil")).toBe('');
});
test('checks optional phone numbers, real dates, future dates and model length limits', () => {
  expect(validateProfileField('phone_number', '')).toMatch(/required/);
  expect(validateProfileField('employee_id', '---')).toMatch(/valid employee ID/);
  expect(validateProfileField('phone_number', '123')).toMatch(/valid phone/);
  expect(validateProfileField('emergency_contact_number', '+63 9171234567')).toBe('');
  expect(validateProfileField('date_of_birth', '2025-02-29')).toMatch(/valid date/);
  expect(validateProfileField('date_of_birth', '2999-01-01')).toMatch(/future/);
  expect(validateProfileField('date_of_birth', '2000-02-29')).toBe('');
  expect(validateProfileField('bio', 'x'.repeat(501))).toMatch(/500/);
});

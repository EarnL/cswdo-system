import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import api from '../api';
import MyProfile from './MyProfile';

jest.mock('../api', () => ({ get: jest.fn(), patch: jest.fn() }));
const profile = { username: 'staff', role: 'staff', first_name: 'Ana', last_name: 'Cruz', email: 'ana@example.com', phone_number: '09171234567', employee_id: 'EMP-001' };
beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockResolvedValue({ data: profile });
  api.patch.mockResolvedValue({ data: profile });
});
async function edit() {
  render(<MyProfile />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Profile' }));
}

test('marks required fields, blocks invalid saves, focuses the error and clears it on correction', async () => {
  await edit();
  const first = screen.getByLabelText(/First Name/);
  expect(first).toBeRequired();
  expect(screen.getByLabelText(/Phone Number/)).toBeRequired();
  expect(screen.getByLabelText(/Employee ID/)).toBeRequired();
  fireEvent.change(first, { target: { value: '   ' } });
  fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'invalid' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  expect(api.patch).not.toHaveBeenCalled();
  expect(first).toHaveFocus();
  expect(first).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByText('First name is required.')).toBeVisible();
  expect(screen.getByText(/Enter a valid email address/)).toBeVisible();
  fireEvent.change(first, { target: { value: 'Ana' } });
  expect(screen.queryByText('First name is required.')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'ana@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByText('Profile updated successfully.');
  expect(api.patch).toHaveBeenCalledTimes(1);
});

test('validates optional values on blur, updates errors while typing, and resets on cancel', async () => {
  await edit();
  const phone = screen.getByLabelText(/Phone Number/);
  fireEvent.change(phone, { target: { value: 'abc' } });
  fireEvent.blur(phone);
  expect(screen.getByText(/Enter a valid phone number/)).toBeVisible();
  fireEvent.change(phone, { target: { value: '+639171234567' } });
  expect(screen.queryByText(/Enter a valid phone number/)).not.toBeInTheDocument();
  fireEvent.change(phone, { target: { value: 'abc' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByText(/Enter a valid phone number/)).not.toBeInTheDocument();
  expect(phone).toBeDisabled();
});

test('blocks missing phone and employee ID, then clears errors after correction', async () => {
  await edit();
  const phone = screen.getByLabelText(/Phone Number/);
  const employee = screen.getByLabelText(/Employee ID/);
  fireEvent.change(phone, { target: { value: ' ' } });
  fireEvent.change(employee, { target: { value: ' ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  expect(api.patch).not.toHaveBeenCalled();
  expect(screen.getByText('Phone number is required.')).toBeVisible();
  expect(screen.getByText('Employee ID is required.')).toBeVisible();
  fireEvent.change(phone, { target: { value: '09171234567' } });
  fireEvent.change(employee, { target: { value: 'EMP-002' } });
  expect(screen.queryByText('Phone number is required.')).not.toBeInTheDocument();
  expect(screen.queryByText('Employee ID is required.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByText('Profile updated successfully.');
});

test('displays backend field errors inline and allows correction and retry', async () => {
  api.patch.mockRejectedValueOnce({ response: { data: { email: ['This email address is already in use.'] } } });
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await edit();
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByText('This email address is already in use.');
  const email = screen.getByLabelText(/Email/);
  expect(email).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(email, { target: { value: 'new@example.com' } });
  expect(screen.queryByText('This email address is already in use.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(2));
  await act(async () => {});
  console.error.mockRestore();
});

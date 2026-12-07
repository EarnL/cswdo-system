import React from 'react';
import { fireEvent, render, screen, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import ThemeToggle, { ThemeProvider } from './ThemeProvider';

jest.mock('chart.js', () => ({ Chart: { register: jest.fn(), instances: {} } }));

const mount = () => render(<MemoryRouter><ThemeProvider><ThemeToggle /></ThemeProvider></MemoryRouter>);
beforeEach(() => { localStorage.clear(); delete document.documentElement.dataset.theme; });

test('defaults to the original light theme and persists an accessible toggle across reloads', () => {
  const view = mount();
  const toggle = screen.getByRole('switch', { name: 'Dark mode' });
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(toggle.textContent.trim()).toBe('');
  fireEvent.click(toggle);
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(localStorage.getItem('cswdo:theme:guest')).toBe('dark');
  view.unmount();
  mount();
  expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('switch'));
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
});

test('keeps preferences separate when different accounts sign in or sign out', () => {
  localStorage.setItem('access', 'token');
  localStorage.setItem('username', 'alice');
  mount();
  fireEvent.click(screen.getByRole('switch'));
  expect(localStorage.getItem('cswdo:theme:alice')).toBe('dark');
  act(() => {
    localStorage.setItem('username', 'bob');
    window.dispatchEvent(new Event('cswdo-account-change'));
  });
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  act(() => {
    localStorage.setItem('username', 'alice');
    window.dispatchEvent(new Event('cswdo-account-change'));
  });
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  act(() => {
    localStorage.removeItem('access');
    window.dispatchEvent(new Event('cswdo-account-change'));
  });
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');
});

test('syncs preference changes from another tab', () => {
  mount();
  act(() => {
    localStorage.setItem('cswdo:theme:guest', 'dark');
    window.dispatchEvent(new Event('storage'));
  });
  expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
});

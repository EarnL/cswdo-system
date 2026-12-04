import React from 'react';
import { render, screen, act } from '@testing-library/react';
import App from './App';
import api from './api';

jest.mock('./components/HeatmapMap', () => () => <div data-testid="mock-heatmap" />);

jest.mock('./api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(() => Promise.resolve({ data: [] })),
    post: jest.fn(() => Promise.resolve({ data: {} })),
  },
}));

beforeEach(() => {
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  global.ResizeObserver = class { observe() {} disconnect() {} };
  api.get.mockResolvedValue({ data: [] });
  api.post.mockResolvedValue({ data: {} });
});

afterEach(() => {
  localStorage.clear();
});

test.each([
  ['admin', '/admin'],
  ['cdw', '/cdw'],
  ['staff', '/staff'],
  ['cho', '/cho'],
  ['planning', '/planning'],
])('renders %s route %s without hitting ErrorBoundary', async (role, path) => {
  localStorage.setItem('access', 'fake-token');
  localStorage.setItem('role', role);
  localStorage.setItem('username', 'sample_workflow_a');
  window.history.replaceState({}, '', path);

  render(<App />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 250));
  });

  expect(screen.queryByText(/Something went wrong/i)).not.toBeInTheDocument();
});

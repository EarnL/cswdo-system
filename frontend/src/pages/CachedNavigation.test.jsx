import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import api from '../api';
import { invalidateDataCache } from '../dataCache';
import { ThemeProvider } from '../components/ThemeProvider';
import LandingPage from './LandingPage';

jest.unmock('../api');
jest.mock('axios', () => jest.requireActual('../../node_modules/axios/dist/browser/axios.cjs'));

test('revisits a real page without another API request and still fetches fresh data on Refresh', async () => {
  invalidateDataCache();
  const original = api.defaults.adapter;
  const transport = jest.fn(async (config) => ({ config, data: [], status: 200, headers: { 'content-type': 'application/json' } }));
  api.defaults.adapter = transport;
  try {
    render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ThemeProvider>
        <Link to="/other">Other page</Link><Link to="/">Public map page</Link>
        <Routes><Route path="/" element={<LandingPage />} /><Route path="/other" element={<p>Other page content</p>} /></Routes>
      </ThemeProvider>
    </MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh data' })).toBeEnabled());
    expect(transport).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('link', { name: 'Other page' }));
    expect(screen.getByText('Other page content')).toBeVisible();
    fireEvent.click(screen.getByRole('link', { name: 'Public map page' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh data' })).toBeEnabled());
    expect(transport).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh data' }));
    await waitFor(() => expect(transport).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh data' })).toBeEnabled());
  } finally {
    api.defaults.adapter = original;
    invalidateDataCache();
  }
}, 30000);

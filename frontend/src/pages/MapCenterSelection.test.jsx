import React from 'react';
import { act, render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import L from 'leaflet';
import api from '../api';
import LandingPage from './LandingPage';
import HeatmapMap from '../components/HeatmapMap';
import { ThemeProvider } from '../components/ThemeProvider';

jest.setTimeout(30000);

jest.mock('../components/CdcMarkerCluster', () => ({
  __esModule: true,
  default: ({ children, focusRequest }) => <div data-testid="cluster-layer" data-focus={focusRequest?.id}>{children}</div>,
  CdcMapMarker: ({ children }) => children,
}));

const publicRow = {
  barangay: { id: 1, name: 'Cotta' },
  population: { has_current_basis: true, children_3_4: 11 },
  public_cdc: { centers: 1, capacity: 12, enrollment_3_4: 9, gap_3_4: 2, coverage_rate_3_4: 81.8,
    locations: [{ id: 101, name: 'Cotta Test CDC', lat: 13.93, lng: 121.61, capacity: 12 }] },
  service_signal: { need_score: 18.2 },
};
const bounds = L.latLngBounds([]);
beforeEach(() => {
  // CRA resets jest.fn implementations between tests, including the shared
  // Leaflet boundary. Restore the coordinate checks needed by this fixture.
  bounds.contains.mockReturnValue(true);
  L.latLng.mockImplementation((lat, lng) => ({ lat, lng }));
  localStorage.setItem('role', 'admin');
  api.get.mockImplementation(url => Promise.resolve({ data:
    url === '/public-map/' ? [publicRow] : url === '/heatmap/' ? [{
      id: 101, name: 'Cotta Test CDC', barangay: 'Cotta', lat: 13.93, lng: 121.61,
      enrollment: 9, effective_capacity: 12, capacity_per_session: 12, sessions_per_day: 1,
    }] : [] }));
});

test('public barangay list opens its CDC directly without a cluster click', async () => {
  await act(async () => { render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ThemeProvider><LandingPage /></ThemeProvider></MemoryRouter>); });
  const button = screen.getByRole('button', { name: 'Show Cotta Test CDC on map' });
  fireEvent.click(button);
  expect(screen.getByTestId('cluster-layer')).toHaveAttribute('data-focus', '101');
  expect(screen.getAllByText('82%').length).toBeGreaterThan(0);
  fireEvent.click(button);
  expect(screen.getByTestId('cluster-layer')).toHaveAttribute('data-focus', '101');
});

test('private barangay list reveals a CDC and clears a pin filter hiding it', async () => {
  await act(async () => { render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><HeatmapMap /></MemoryRouter>); });
  fireEvent.change(screen.getByLabelText('Center status (pins)'), { target: { value: 'service_gap' } });
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Cotta' } });
  fireEvent.click(within(screen.getByLabelText('Barangay search results')).getByRole('button'));
  fireEvent.click(screen.getByRole('button', { name: 'Show Cotta Test CDC on map' }));
  expect(screen.getByLabelText('Center status (pins)')).toHaveValue('all');
  expect(screen.getByTestId('cluster-layer')).toHaveAttribute('data-focus', '101');
  expect(within(screen.getByRole('complementary', { name: 'Barangay details' })).getByRole('link', { name: 'Cotta Test CDC' })).toHaveAttribute('href', '/admin/daycare-centers/101');
});

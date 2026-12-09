import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AccreditationRequirementsPage from './AccreditationRequirementsPage';
import api from '../api';

jest.mock('../api', () => ({ get: jest.fn(), put: jest.fn() }));

const workspace = {
  cdc: { id: 4, name: 'New center', barangay: 'Test barangay', registration_number: 'REG-LCN-2026-0004' },
  live_evidence: {
    registration_number: 'REG-LCN-2026-0004',
    enrolled_children: 18,
    health_records_count: 15,
    feeding_programs_count: 1,
    parent_seminars_count: 2,
    curriculum_plans_count: 1,
  },
  completedCount: 0,
  readiness: 0,
  complete: false,
  groups: [
    {
      key: 'staff',
      eccd_ref: 'ECCD Area IV',
      title: 'Staff Qualifications & Trainings',
      description: 'Credentials and ECCD training hours.',
      status: 'Not started',
      done: false,
    },
  ],
  sections: [
    {
      key: 'staff',
      eccd_ref: 'ECCD Area IV',
      title: 'Staff Qualifications & Trainings',
      description: 'Credentials and ECCD training hours.',
      evidence_label: 'CDW Credentials & ECCD Training Certificates',
      fields: [
        { key: 'eccd_training_hours', label: 'Completed ECCD Training Hours', kind: 'number', min: 0, max: 5000 },
        {
          key: 'staff_checklist',
          label: 'Verified Staff MOVs',
          kind: 'checkbox_group',
          options: ['Updated 201 Personnel File', 'ECCD Competency Certificate'],
        },
      ],
      data: {},
      filename: '',
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockResolvedValue({ data: workspace });
  api.put.mockResolvedValue({ data: workspace });
});

function open(path, review = false) {
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/requirements/:cdcId/:section?" element={<AccreditationRequirementsPage review={review} />} />
      </Routes>
    </MemoryRouter>,
  );
}

test('requirements hub shows live operational evidence and links to structured forms', async () => {
  open('/requirements/4');
  expect(await screen.findByRole('heading', { name: 'Accreditation & Recognition Requirements' })).toBeInTheDocument();
  expect(screen.getByText('System-Verified Live Operational Evidence')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Complete Form/ })).toHaveAttribute('href', '/cdw/accreditation-requirements/4/staff');
});

test('saves structured checklist and numeric inputs as multipart data and confirms success', async () => {
  open('/requirements/4/staff');
  fireEvent.change(await screen.findByLabelText('Completed ECCD Training Hours'), { target: { value: '120' } });
  fireEvent.click(screen.getByRole('button', { name: /Updated 201 Personnel File/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Requirement Section' }));
  expect(await screen.findByText(/Requirement section saved/)).toBeInTheDocument();
  expect(api.put.mock.calls[0][0]).toBe('/cdcs/4/pre-opening/staff/');
  expect(JSON.parse(api.put.mock.calls[0][1].get('data'))).toEqual({
    eccd_training_hours: '120',
    staff_checklist: ['Updated 201 Personnel File'],
  });
});

test('save errors keep the entered draft available', async () => {
  api.put.mockRejectedValue({ response: { data: { detail: 'Please try again' } } });
  open('/requirements/4/staff');
  fireEvent.change(await screen.findByLabelText('Completed ECCD Training Hours'), { target: { value: '80' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Requirement Section' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Please try again');
  expect(screen.getByLabelText('Completed ECCD Training Hours')).toHaveValue(80);
});

test('reviewers see saved structured fields without edit controls', async () => {
  open('/requirements/4', true);
  await screen.findByRole('heading', { name: 'Accreditation & Recognition Requirements' });
  expect(screen.getByText('Completed ECCD Training Hours')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save Requirement Section' })).not.toBeInTheDocument();
  await waitFor(() => expect(api.put).not.toHaveBeenCalled());
});

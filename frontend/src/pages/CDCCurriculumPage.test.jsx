import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import CDCCurriculumPage from './CDCCurriculumPage';
import api from '../api';

jest.mock('../api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('role', 'cdw');
  api.get.mockImplementation((url) => {
    if (url.startsWith('/cdcs/')) {
      return Promise.resolve({ data: [{ id: 1, name: 'Test CDC', has_valid_grant_to_operate: true }] });
    }
    return Promise.resolve({ data: [{ id: 10, cdc: 1 }] });
  });
});

test('renders the LRP bookshelf and updates the reader when selecting a book', async () => {
  render(<CDCCurriculumPage />);

  expect(await screen.findByLabelText('Learning Resource Packages Bookshelf')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /LRP No\. 1/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /LRP No\. 8/i })).toBeInTheDocument();

  const lrp3Button = screen.getByRole('button', { name: /LRP No\. 3/i });
  fireEvent.click(lrp3Button);

  expect(lrp3Button).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTitle('LRP No. 3')).toHaveAttribute('src', '/curriculum/LRP-3-134-pages-in-all.pdf');
});

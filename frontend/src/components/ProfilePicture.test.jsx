import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import api from '../api';
import ProfilePicture from './ProfilePicture';

jest.mock('../api', () => ({ get: jest.fn() }));
beforeEach(() => {
  jest.clearAllMocks();
  URL.createObjectURL = jest.fn(() => 'blob:photo');
  URL.revokeObjectURL = jest.fn();
});

test('loads protected media with the authenticated client and releases the blob', async () => {
  api.get.mockResolvedValue({ data: new Blob(['photo'], { type: 'image/png' }) });
  const { unmount } = render(<ProfilePicture src="https://backend.example/media/profile_pictures/photo.png" alt="Ana profile" fallback={<span>AC</span>} />);
  expect(await screen.findByRole('img', { name: 'Ana profile' })).toHaveAttribute('src', 'blob:photo');
  expect(api.get).toHaveBeenCalledWith('/media/profile_pictures/photo.png', expect.objectContaining({ baseURL: '', responseType: 'blob' }));
  unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo');
});

test('shows initials for unavailable images and image decode failures', async () => {
  api.get.mockRejectedValueOnce(new Error('Missing image'));
  const { rerender } = render(<ProfilePicture src="/media/profile_pictures/missing.png" alt="Ana profile" fallback={<span>AC</span>} />);
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByText('AC')).toBeVisible();
  rerender(<ProfilePicture src="data:image/png;base64,broken" alt="Ana profile" fallback={<span>AC</span>} />);
  fireEvent.error(screen.getByRole('img'));
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
});

test('previews a new local upload without fetching it', () => {
  render(<ProfilePicture src="data:image/png;base64,photo" alt="Preview" fallback={<span>AC</span>} />);
  expect(screen.getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,photo');
  expect(api.get).not.toHaveBeenCalled();
});

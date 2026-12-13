import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import App from './App';

const originalFetch = global.fetch;

afterEach(() => {
  cleanup();
  global.fetch = originalFetch;
  window.history.replaceState({}, '', '/');
});

test('renders the portfolio navigation and featured project', () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });
  render(<App />);
  expect(screen.getByRole('navigation', { name: /main navigation/i })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /hey! my name is pratik prasai/i })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /hygiene in early childhood/i })).toBeInTheDocument();
});

test('shows the protected sign-in screen at /admin', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status: 401,
    json: async () => ({ error: 'Please sign in to continue.' }),
  });
  window.history.pushState({}, '', '/admin');

  render(<App />);

  expect(await screen.findByRole('heading', { name: /admin sign in/i })).toBeInTheDocument();
});

test('offers image file upload in the admin project editor', async () => {
  global.fetch = jest.fn().mockImplementation(async (url) => {
    const data = url.endsWith('/auth/me')
      ? { email: 'admin@example.com' }
      : url.endsWith('/admin/summary')
        ? { projectCount: 0, publishedCount: 0, newMessageCount: 0, messageCount: 0, latestMessages: [] }
        : [];
    return { ok: true, status: 200, json: async () => data };
  });
  window.history.pushState({}, '', '/admin');

  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: /projects/i }));
  fireEvent.click(screen.getByRole('button', { name: /add project/i }));

  expect(screen.getByLabelText(/upload preview image/i)).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
  expect(screen.getByText(/resized and saved with this project/i)).toBeInTheDocument();
  expect(screen.getByLabelText(/or use an image url/i)).toBeInTheDocument();
});

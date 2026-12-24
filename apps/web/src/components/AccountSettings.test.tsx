import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AccountSettings } from './AccountSettings';

const authFetch = vi.fn();
const logout = vi.fn();
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ authFetch, logout }) }));

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('AccountSettings (GDPR)', () => {
  beforeEach(() => {
    authFetch.mockReset();
    logout.mockReset();
  });

  it('downloads the export', async () => {
    authFetch.mockResolvedValue(ok({ app: 'JobMatch', user: { email: 'a@b.c' } }));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    render(<AccountSettings />);
    fireEvent.click(screen.getByRole('button', { name: 'Exportă datele' }));
    await waitFor(() => expect(authFetch).toHaveBeenCalledWith('/me/export'));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
  });

  it('deletes only with the password and the confirmation word, then logs out', async () => {
    authFetch.mockResolvedValue(ok({ deleted: { users: 1 }, files: 1 }));
    render(<AccountSettings />);
    const button = screen.getByRole('button', { name: 'Șterge contul și datele' });
    fireEvent.change(screen.getByLabelText('Parola'), { target: { value: 'secret' } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Scrie ȘTERGE/), { target: { value: 'șterge' } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(logout).toHaveBeenCalled());
    expect(authFetch).toHaveBeenCalledWith(
      '/me',
      expect.objectContaining({ method: 'DELETE', body: JSON.stringify({ password: 'secret' }) }),
    );
  });

  it('shows the error for a wrong password and stays logged in', async () => {
    authFetch.mockResolvedValue(
      new Response(JSON.stringify({ message: 'Parola nu e corectă' }), { status: 403 }),
    );
    render(<AccountSettings />);
    fireEvent.change(screen.getByLabelText('Parola'), { target: { value: 'bad' } });
    fireEvent.change(screen.getByLabelText(/Scrie ȘTERGE/), { target: { value: 'ȘTERGE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Șterge contul și datele' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Parola nu e corectă');
    expect(logout).not.toHaveBeenCalled();
  });
});

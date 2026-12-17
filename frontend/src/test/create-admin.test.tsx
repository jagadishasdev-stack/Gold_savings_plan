import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { request } from '@/api/client';
import { ApiError } from '@/api/errors';
import { CreateAdminDialog } from '@/features/admin/components/create-admin-dialog';

vi.mock('@/api/client', () => ({ request: vi.fn(), staffApi: {} }));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

function setup() {
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><CreateAdminDialog onClose={onClose} /></QueryClientProvider>);
  return { user: userEvent.setup(), onClose };
}

it('requires both contacts and creates an OTP admin without a password', async () => {
  vi.mocked(request).mockResolvedValue({ id: 'created' });
  const { user, onClose } = setup();
  const submit = screen.getByRole('button', { name: 'Create admin' });
  expect(submit).toBeDisabled();
  await user.type(screen.getByRole('textbox', { name: 'Admin name' }), 'Meera Rao');
  await user.type(screen.getByRole('textbox', { name: 'Mobile number' }), '9876543212');
  expect(submit).toBeDisabled();
  await user.type(screen.getByRole('textbox', { name: 'Email' }), 'MEERA@STORE.TEST');
  await user.click(submit);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(request).toHaveBeenCalledWith(expect.anything(), { method: 'POST', url: '/users/admins', data: { name: 'Meera Rao', mobile: '9876543212', email: 'meera@store.test' } });
});

it('keeps the dialog open and explains a duplicate mobile error', async () => {
  vi.mocked(request).mockRejectedValue(new ApiError('Another user in this store already has this mobile number', 409, 'MOBILE_TAKEN'));
  const { user, onClose } = setup();
  await user.type(screen.getByRole('textbox', { name: 'Admin name' }), 'Meera Rao');
  await user.type(screen.getByRole('textbox', { name: 'Mobile number' }), '9876543212');
  await user.type(screen.getByRole('textbox', { name: 'Email' }), 'meera@store.test');
  await user.click(screen.getByRole('button', { name: 'Create admin' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('already has this mobile number');
  expect(onClose).not.toHaveBeenCalled();
});

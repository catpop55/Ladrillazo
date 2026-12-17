import { describe, it, expect, vi } from 'vitest';
import { createAuth, translateError } from '../../src/api/auth.js';
import { ApiError } from '../../src/api/http.js';

const fakeHttp = (impl = async () => ({ ok: true })) => ({ request: vi.fn(impl) });

describe('auth', () => {
  it('signUp envía email, contraseña y username en los metadatos', async () => {
    const http = fakeHttp();
    await createAuth(http).signUp('a@b.c', 'secret', 'ana');
    expect(http.request).toHaveBeenCalledWith('/auth/v1/signup', {
      method: 'POST',
      auth: false,
      body: { email: 'a@b.c', password: 'secret', data: { username: 'ana' } },
    });
  });

  it('signIn usa grant_type=password', async () => {
    const http = fakeHttp();
    await createAuth(http).signIn('a@b.c', 'secret');
    expect(http.request.mock.calls[0][0]).toBe('/auth/v1/token?grant_type=password');
    expect(http.request.mock.calls[0][1].body).toEqual({ email: 'a@b.c', password: 'secret' });
  });

  it('refresh usa grant_type=refresh_token', async () => {
    const http = fakeHttp();
    await createAuth(http).refresh('r1');
    expect(http.request).toHaveBeenCalledWith('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      auth: false,
      body: { refresh_token: 'r1' },
    });
  });

  it('signOut envía el token del usuario', async () => {
    const http = fakeHttp();
    await createAuth(http).signOut('tok');
    expect(http.request).toHaveBeenCalledWith('/auth/v1/logout', { method: 'POST', token: 'tok' });
  });

  it('traduce los errores conocidos', async () => {
    const http = fakeHttp(async () => {
      throw new ApiError('Invalid login credentials', 400, 'invalid_credentials');
    });
    await expect(createAuth(http).signIn('a', 'b')).rejects.toMatchObject({
      message: 'Email o contraseña incorrectos',
      status: 400,
    });
  });

  it('deja igual los errores desconocidos', () => {
    const unknown = new ApiError('raro', 500, 'xyz');
    expect(translateError(unknown)).toBe(unknown);
    const plain = new Error('x');
    expect(translateError(plain)).toBe(plain);
  });
});

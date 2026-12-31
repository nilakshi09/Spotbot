import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';

const refresh = vi.fn(async (token: string) => ({ accessToken: `access-${token}`, refreshToken: `next-${token}` }));

vi.mock('../../../src/db/client.js', () => ({ db: {} }));
vi.mock('../../../src/services/auth.service.js', () => ({ createAuthService: () => ({ refresh }) }));
vi.mock('../../../src/services/team.service.js', () => ({ teamService: {} }));
vi.mock('../../../src/services/google-oauth.service.js', () => ({ googleOAuthService: {} }));

import authRoutes from '../../../src/routes/auth.routes.js';

describe('POST /refresh', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    refresh.mockClear();
    app = Fastify();
    await app.register(cookie);
    await app.register(authRoutes);
  });
  afterEach(() => app.close());

  it('signs in the new Google user, not the one whose cookie is still in the browser', async () => {
    const res = await app.inject({
      method: 'POST', url: '/refresh',
      cookies: { refreshToken: 'old-user' }, payload: { refreshToken: 'new-user' },
    });
    expect(refresh).toHaveBeenCalledWith('new-user');
    expect(res.json()).toEqual({ accessToken: 'access-new-user' });
    expect(res.cookies[0]).toMatchObject({ name: 'refreshToken', value: 'next-new-user' });
  });

  it('uses the cookie on a normal page load', async () => {
    await app.inject({ method: 'POST', url: '/refresh', cookies: { refreshToken: 'current-user' } });
    expect(refresh).toHaveBeenCalledWith('current-user');
  });

  it('returns 401 without any token', async () => {
    expect((await app.inject({ method: 'POST', url: '/refresh' })).statusCode).toBe(401);
  });

  it('logout removes the cookie from the browser', async () => {
    const res = await app.inject({ method: 'POST', url: '/logout' });
    const cleared = res.cookies[0] as { name: string; value: string; expires?: Date; maxAge?: number };
    expect(cleared.name).toBe('refreshToken');
    expect(cleared.value).toBe('');
    expect(cleared.maxAge ?? 0).toBe(0);
    expect(cleared.expires!.getTime()).toBeLessThan(Date.now());
  });
});

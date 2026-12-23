import { describe, expect, it } from 'bun:test';
import { createApp } from '@/app';

describe('POS API Core Routes', () => {
  const app = createApp();

  it('GET / returns service metadata', async () => {
    const res = await app.handle(new Request('http://localhost/'));
    expect(res.status).toBe(200);

    const body = (await res.json()) as { name: string; docs: string; health: string };
    expect(body.name).toBe('pos-api');
    expect(body.docs).toBe('/docs');
    expect(body.health).toBe('/health');
  });

  it('GET /api/v1/products rejects unauthenticated requests with 401', async () => {
    const res = await app.handle(new Request('http://localhost/api/v1/products'));
    expect(res.status).toBe(401);

    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('POST /api/v1/auth/login validates request payload with 422', async () => {
    const res = await app.handle(
      new Request('http://localhost/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'not-an-email' }),
      }),
    );
    expect(res.status).toBe(422);

    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /non-existent returns structured 404 response', async () => {
    const res = await app.handle(new Request('http://localhost/does-not-exist'));
    expect(res.status).toBe(404);

    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('attaches X-Request-Id header and echoes caller-supplied request IDs', async () => {
    const generated = await app.handle(new Request('http://localhost/'));
    expect(generated.headers.get('x-request-id')).toBeTruthy();

    const customId = 'req-custom-12345';
    const echoed = await app.handle(
      new Request('http://localhost/', {
        headers: { 'x-request-id': customId },
      }),
    );
    expect(echoed.headers.get('x-request-id')).toBe(customId);
  });

  it('GET /api/v1/audit-logs rejects unauthenticated requests with 401', async () => {
    const res = await app.handle(new Request('http://localhost/api/v1/audit-logs'));
    expect(res.status).toBe(401);

    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /api/v1/roles rejects unauthenticated requests with 401', async () => {
    const res = await app.handle(new Request('http://localhost/api/v1/roles'));
    expect(res.status).toBe(401);

    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('GET /api/v1/roles/my-permissions rejects unauthenticated requests with 401', async () => {
    const res = await app.handle(new Request('http://localhost/api/v1/roles/my-permissions'));
    expect(res.status).toBe(401);

    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });
});

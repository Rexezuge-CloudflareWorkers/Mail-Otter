import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@mail-otter/shared/schema', () => ({
  validateRequestInput: vi.fn(),
}));

import { IBaseRoute } from '../../apps/api/src/endpoints/IBaseRoute';
import { validateRequestInput } from '@mail-otter/shared/schema';
import { BadRequestError, DatabaseError } from '@rexezuge/errors';

describe('IBaseRoute', () => {
  class TestRoute extends IBaseRoute<{ raw: Request }, { message: string }, Record<string, unknown>> {
    async handleRequest(request: { raw: Request }, _env: Record<string, unknown>): Promise<{ message: string }> {
      return { message: `Hello ${request.raw.url}` };
    }
  }

  let route: TestRoute;

  beforeEach(() => {
    vi.clearAllMocks();
    route = new TestRoute();
  });

  function makeC(path: string) {
    return {
      req: {
        raw: new Request(`https://example.com${path}`),
        json: vi.fn().mockResolvedValue({}),
      } as unknown,
      json: vi.fn().mockReturnValue(new Response()),
      status: vi.fn(),
      header: vi.fn(),
      body: vi.fn(),
      env: {},
    } as ReturnType<typeof makeC>;
  }

  it('handles valid request and returns JSON response', async () => {
    (validateRequestInput as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true, data: {} });

    const c = makeC('/test');
    await route.handle(c as never);

    expect(c.json).toHaveBeenCalledWith({ message: 'Hello https://example.com/test' });
  });

  it('handles JSON parse error by falling back to empty body', async () => {
    (validateRequestInput as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true, data: {} });

    const c = makeC('/test');
    (c.req as { json: ReturnType<typeof vi.fn> }).json = vi.fn().mockRejectedValue(new Error('Invalid JSON'));

    await route.handle(c as never);
    expect(c.json).toHaveBeenCalled();
  });

  it('throws a BadRequestError when validation fails', async () => {
    (validateRequestInput as ReturnType<typeof vi.fn>).mockResolvedValue({
      success: false,
      error: 'Invalid input',
    });

    const c = makeC('/test');

    // The route does not build an envelope: it throws, and the app's error boundary answers (see
    // `test/api-worker.test.ts` for the wire shape).
    await expect(route.handle(c as never)).rejects.toThrow(BadRequestError);
    expect(c.json).not.toHaveBeenCalled();
  });

  it('lets a service error reach the error boundary untouched, with its cause', async () => {
    (validateRequestInput as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true, data: {} });
    const failure = new DatabaseError('Database error occurred');
    vi.spyOn(route, 'handleRequest' as never).mockRejectedValue(failure);

    const c = makeC('/test');

    // Masking a 5xx message is the boundary's job now (kit `mapError`), asserted end to end in
    // `test/api-worker.test.ts`; this base must not swallow or rewrap the error on the way.
    await expect(route.handle(c as never)).rejects.toBe(failure);
    expect(c.json).not.toHaveBeenCalled();
  });

  it('lets an untyped error reach the error boundary untouched', async () => {
    (validateRequestInput as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true, data: {} });
    const failure = new Error('Unexpected');
    vi.spyOn(route, 'handleRequest' as never).mockRejectedValue(failure);

    await expect(route.handle(makeC('/test') as never)).rejects.toBe(failure);
  });

  it('handles ExtendedResponse with status code and headers', async () => {
    (validateRequestInput as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true, data: {} });

    vi.spyOn(route, 'handleRequest' as never).mockResolvedValue({
      body: { message: 'redirected' },
      statusCode: 302,
      headers: { Location: '/new' },
    });

    const c = makeC('/test');
    await route.handle(c as never);

    expect(c.status).toHaveBeenCalledWith(302);
    expect(c.header).toHaveBeenCalledWith('Location', '/new');
  });

  it('handles ExtendedResponse with rawBody', async () => {
    (validateRequestInput as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true, data: {} });

    vi.spyOn(route, 'handleRequest' as never).mockResolvedValue({
      rawBody: 'raw data' as never,
      statusCode: 200,
    });

    const c = makeC('/test');
    await route.handle(c as never);

    expect(c.body).toHaveBeenCalledWith('raw data');
  });

  it('handles redirect status code with null body', async () => {
    (validateRequestInput as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true, data: {} });

    vi.spyOn(route, 'handleRequest' as never).mockResolvedValue({
      statusCode: 301,
      headers: { Location: '/new' },
    });

    const c = makeC('/test');
    await route.handle(c as never);

    expect(c.body).toHaveBeenCalledWith(null);
    expect(c.json).not.toHaveBeenCalled();
  });
});

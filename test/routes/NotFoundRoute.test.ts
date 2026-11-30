import { describe, expect, it, vi } from 'vitest';

vi.mock('@mail-otter/shared/schema', () => ({
  validateRequestInput: vi.fn().mockResolvedValue({ success: true, data: {} }),
}));

import { IBaseRoute } from '../../apps/api/src/endpoints/IBaseRoute';
import { NotFoundError } from '@rexezuge/errors';

describe('IBaseRoute typed errors', () => {
  class MissingRoute extends IBaseRoute<{ raw: Request }, { ok: boolean }, Record<string, unknown>> {
    async handleRequest(): Promise<{ ok: boolean }> {
      throw new NotFoundError('Connected application was not found.');
    }
  }

  function makeC() {
    return {
      req: {
        raw: new Request('https://example.com/missing'),
        json: vi.fn().mockResolvedValue({}),
      } as unknown,
      json: vi.fn().mockReturnValue(new Response()),
      status: vi.fn(),
      header: vi.fn(),
      body: vi.fn(),
      env: {},
    };
  }

  it('throws the NotFoundError for the error boundary to map to a 404', async () => {
    const route = new MissingRoute();
    const c = makeC();
    await expect(route.handle(c as never)).rejects.toMatchObject({ status: 404, type: 'NotFound' });
    expect(c.json).not.toHaveBeenCalled();
  });
});

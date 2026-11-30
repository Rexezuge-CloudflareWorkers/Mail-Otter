import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetConfirmationResponse, mockExecuteActionWithToken } = vi.hoisted(() => ({
  mockGetConfirmationResponse: vi.fn(),
  mockExecuteActionWithToken: vi.fn(),
}));

vi.mock('@mail-otter/backend-services/action', () => ({
  ActionService: {
    getConfirmationResponse: mockGetConfirmationResponse,
    executeActionWithToken: mockExecuteActionWithToken,
  },
}));

import { GetActionConfirmationRoute } from '../../apps/api/src/endpoints/api/actions/GET';
import { ExecuteActionCallbackRoute } from '../../apps/api/src/endpoints/api/actions/execute/POST';
import { BadRequestError } from '@rexezuge/errors';

function makeCxt(params: Record<string, string | undefined> = {}) {
  return {
    get: vi.fn(),
    req: { param: vi.fn((name: string) => params[name]) },
  } as never;
}

function makeEnv() {
  return { DB: {} } as never;
}

function call(route: unknown, request: unknown, env: never, cxt: never) {
  return (route as { handleRequest(request: unknown, env: never, cxt: never): Promise<unknown> }).handleRequest(request, env, cxt);
}

function req(url: string, extra: Record<string, unknown> = {}) {
  return { raw: new Request(url), ...extra };
}

describe('public api routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET action confirmation requires actionId, then renders HTML', async () => {
    await expect(call(new GetActionConfirmationRoute(), req('https://x/'), makeEnv(), makeCxt())).rejects.toThrow(BadRequestError);
    mockGetConfirmationResponse.mockResolvedValue({ statusCode: 200, html: '<h1>ok</h1>' });
    const result = (await call(new GetActionConfirmationRoute(), req('https://x/?token=t'), makeEnv(), makeCxt({ actionId: 'a-1' }))) as {
      rawBody: string;
    };
    expect(mockGetConfirmationResponse).toHaveBeenCalledWith('a-1', 't', expect.anything());
    expect(result.rawBody).toBe('<h1>ok</h1>');
  });

  it('POST action execute requires actionId, then renders HTML', async () => {
    await expect(call(new ExecuteActionCallbackRoute(), req('https://x/'), makeEnv(), makeCxt())).rejects.toThrow(BadRequestError);
    mockExecuteActionWithToken.mockResolvedValue({ statusCode: 200, html: '<h1>done</h1>' });
    const result = (await call(new ExecuteActionCallbackRoute(), req('https://x/?token=t'), makeEnv(), makeCxt({ actionId: 'a-1' }))) as {
      rawBody: string;
    };
    expect(mockExecuteActionWithToken).toHaveBeenCalledWith('a-1', 't', expect.any(Request), expect.anything());
    expect(result.rawBody).toBe('<h1>done</h1>');
  });
});

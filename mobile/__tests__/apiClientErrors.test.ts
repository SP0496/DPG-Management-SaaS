import { ApiClientError, apiRequest, registerApiAuthHooks } from '../src/api/apiClient';

const originalFetch = global.fetch;

function mockErrorResponse(status: number, body: string): void {
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status,
    text: async () => body,
  });
}

async function expectApiError(promise: Promise<unknown>): Promise<ApiClientError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiClientError);
    return error as ApiClientError;
  }
  throw new Error('Expected promise to reject with ApiClientError');
}

beforeEach(() => {
  registerApiAuthHooks(null);
});

afterEach(() => {
  registerApiAuthHooks(null);
  global.fetch = originalFetch;
});

describe('apiClient validation error mapping', () => {
  it('maps backend ErrorResponse.errors[] into ApiClientError.fieldErrors', async () => {
    mockErrorResponse(
      400,
      JSON.stringify({
        success: false,
        status: 400,
        message: 'Input validation failed for one or more fields',
        errors: [
          { field: 'remarks', message: 'Remarks cannot exceed 500 characters' },
          { field: 'utrReference', message: 'UTR is required' },
        ],
      })
    );

    const error = await expectApiError(apiRequest('/payments/submissions/1/confirm', { method: 'POST' }));

    expect(error.status).toBe(400);
    expect(error.message).toBe('Input validation failed for one or more fields');
    expect(error.fieldErrors).toEqual({
      remarks: 'Remarks cannot exceed 500 characters',
      utrReference: 'UTR is required',
    });
  });
});

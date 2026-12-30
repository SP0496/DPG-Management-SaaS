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

  it('keeps the first non-empty message per field when duplicates appear', async () => {
    mockErrorResponse(
      400,
      JSON.stringify({
        message: 'Validation failed',
        errors: [
          { field: 'remarks', message: '   ' },
          { field: ' remarks ', message: ' First valid error ' },
          { field: 'remarks', message: 'Second valid error' },
          { field: 'utrReference', message: 'First UTR error' },
          { field: 'utrReference', message: 'Second UTR error' },
        ],
      })
    );

    const error = await expectApiError(apiRequest('/payments/submissions/1/confirm', { method: 'POST' }));

    expect(error.fieldErrors).toEqual({
      remarks: 'First valid error',
      utrReference: 'First UTR error',
    });
  });

  it('ignores malformed entries and rejects prototype-pollution keys without polluting Object.prototype', async () => {
    const rawPayload =
      '{"message":"Validation failed","errors":[' +
      'null,"bad",42,[],' +
      '{"message":"missing field"},' +
      '{"field":"   ","message":"blank field"},' +
      '{"field":"amount","message":123},' +
      '{"field":"notes","message":"   "},' +
      '{"field":"__proto__","message":"polluted"},' +
      '{"field":"constructor","message":"polluted"},' +
      '{"field":"prototype","message":"polluted"},' +
      '{"field":"remarks","message":"Valid remark error"}' +
      ']}';
    mockErrorResponse(400, rawPayload);

    const error = await expectApiError(apiRequest('/payments/submissions/1/confirm', { method: 'POST' }));

    expect(error.fieldErrors).toEqual({ remarks: 'Valid remark error' });
    expect(Object.prototype.hasOwnProperty.call(error.fieldErrors, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(error.fieldErrors, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(error.fieldErrors, 'prototype')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(error.fieldErrors)).toBe(Object.prototype);
  });

  it('falls back to legacy fieldErrors when errors is absent, empty, or only malformed', async () => {
    const legacyFieldErrors =
      '{"__proto__":"polluted","constructor":"polluted","prototype":"polluted","empty":"   ","count":42,"remarks":"Legacy remark error","utrReference":"  Legacy UTR error  "}';

    for (const errorsClause of ['', ',"errors":[]', ',"errors":[null,{"field":"","message":"bad"}]']) {
      mockErrorResponse(
        400,
        `{"message":"Validation failed"${errorsClause},"fieldErrors":${legacyFieldErrors}}`
      );

      const error = await expectApiError(apiRequest('/payments/submissions/1/confirm', { method: 'POST' }));

      expect(error.fieldErrors).toEqual({
        remarks: 'Legacy remark error',
        utrReference: 'Legacy UTR error',
      });
      expect(Object.prototype.hasOwnProperty.call(error.fieldErrors, '__proto__')).toBe(false);
    }
  });

  it('prefers valid errors[] exclusively over legacy fieldErrors when both are present', async () => {
    mockErrorResponse(
      400,
      JSON.stringify({
        message: 'Validation failed',
        errors: [{ field: 'remarks', message: 'From errors array' }],
        fieldErrors: {
          remarks: 'From legacy fieldErrors',
          utrReference: 'Legacy only field',
        },
      })
    );

    const error = await expectApiError(apiRequest('/payments/submissions/1/confirm', { method: 'POST' }));

    expect(error.fieldErrors).toEqual({ remarks: 'From errors array' });
  });

  it('returns undefined fieldErrors for empty, absent, and non-JSON error responses', async () => {
    mockErrorResponse(400, JSON.stringify({}));
    const emptyObjectError = await expectApiError(apiRequest('/rooms', { method: 'POST' }));
    expect(emptyObjectError.status).toBe(400);
    expect(emptyObjectError.message).toBe('Request failed (HTTP 400). Please try again.');
    expect(emptyObjectError.fieldErrors).toBeUndefined();

    mockErrorResponse(422, JSON.stringify({ message: 'Bad request' }));
    const noErrorsField = await expectApiError(apiRequest('/rooms', { method: 'POST' }));
    expect(noErrorsField.status).toBe(422);
    expect(noErrorsField.message).toBe('Bad request');
    expect(noErrorsField.fieldErrors).toBeUndefined();

    mockErrorResponse(500, '<html><body>Internal Server Error</body></html>');
    const htmlError = await expectApiError(apiRequest('/rooms', { method: 'POST' }));
    expect(htmlError.status).toBe(500);
    expect(htmlError.message).toBe('Request failed (HTTP 500). Please try again.');
    expect(htmlError.fieldErrors).toBeUndefined();

    mockErrorResponse(400, '');
    const emptyBodyError = await expectApiError(apiRequest('/rooms', { method: 'POST' }));
    expect(emptyBodyError.status).toBe(400);
    expect(emptyBodyError.message).toBe('Request failed (HTTP 400). Please try again.');
    expect(emptyBodyError.fieldErrors).toBeUndefined();
  });
});

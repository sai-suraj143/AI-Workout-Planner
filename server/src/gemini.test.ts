import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '@google/genai';
import {
  GeminiConfigError,
  GeminiService,
  GeminiServiceError,
  extractJsonObject,
} from './services/gemini.service';

describe('GeminiService (@google/genai)', () => {
  it('throws GeminiConfigError when GEMINI_MODEL is unset (no gemini-1.5-flash fallback)', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_API_KEY = 'test-key';
    delete process.env.GEMINI_MODEL;

    try {
      const service = new GeminiService({
        clientFactory: () => {
          throw new Error('Should not be called when GEMINI_MODEL is unset');
        },
      });
      await assert.rejects(
        () => service.generateJson('hello'),
        (err) => err instanceof GeminiConfigError && err.kind === 'not_configured',
      );
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
      if (prevModel === undefined) delete process.env.GEMINI_MODEL;
      else process.env.GEMINI_MODEL = prevModel;
    }
  });

  it('calls client.models.generateContent with responseMimeType, httpOptions.timeout, abortSignal, and extracts JSON', async () => {
    let capturedParams: unknown = null;
    const service = new GeminiService({
      apiKey: 'test-key',
      model: 'gemini-2.5-flash',
      timeoutMs: 1234,
      clientFactory: () => ({
        models: {
          generateContent: async (params) => {
            capturedParams = params;
            return {
              candidates: [{}],
              text: '```json\n{"ok":true,"note":"brace } inside string"}\n```',
            };
          },
        },
      }),
    });

    const result = await service.generateJson('Return JSON');
    assert.deepEqual(result.data, { ok: true, note: 'brace } inside string' });
    assert.equal(result.model, 'gemini-2.5-flash');

    const p = capturedParams as {
      model: string;
      contents: string;
      config: {
        responseMimeType: string;
        httpOptions: { timeout: number };
        abortSignal: AbortSignal;
      };
    };
    assert.equal(p.model, 'gemini-2.5-flash');
    assert.equal(p.contents, 'Return JSON');
    assert.equal(p.config.responseMimeType, 'application/json');
    assert.equal(p.config.httpOptions.timeout, 1234);
    assert.ok(p.config.abortSignal instanceof AbortSignal);
  });

  it('maps @google/genai ApiError statuses and timeouts to GeminiServiceError kinds', async () => {
    const makeServiceWithError = (err: unknown, timeoutMs = 5000) =>
      new GeminiService({
        apiKey: 'test-key',
        model: 'gemini-2.5-flash',
        timeoutMs,
        clientFactory: () => ({
          models: {
            generateContent: async () => {
              throw err;
            },
          },
        }),
      });

    await assert.rejects(
      () => makeServiceWithError(new ApiError({ message: 'Too many', status: 429 })).generateJson('p'),
      (e) => e instanceof GeminiServiceError && e.kind === 'rate_limited' && e.httpStatus === 429,
    );
    await assert.rejects(
      () => makeServiceWithError(new ApiError({ message: 'Forbidden', status: 403 })).generateJson('p'),
      (e) => e instanceof GeminiServiceError && e.kind === 'credentials' && e.httpStatus === 403,
    );
    await assert.rejects(
      () => makeServiceWithError(new ApiError({ message: 'Missing model', status: 404 })).generateJson('p'),
      (e) => e instanceof GeminiServiceError && e.kind === 'not_configured' && e.httpStatus === 404,
    );

    const slowService = new GeminiService({
      apiKey: 'test-key',
      model: 'gemini-2.5-flash',
      timeoutMs: 25,
      clientFactory: () => ({
        models: {
          generateContent: ({ config }) =>
            new Promise((_resolve, reject) => {
              config?.abortSignal?.addEventListener('abort', () => {
                const err = new Error('Aborted');
                err.name = 'AbortError';
                reject(err);
              });
            }),
        },
      }),
    });

    await assert.rejects(
      () => slowService.generateJson('p'),
      (e) => e instanceof GeminiServiceError && e.kind === 'timeout',
    );
  });

  it('keeps extractJsonObject working with fenced and embedded JSON', () => {
    assert.deepEqual(extractJsonObject('Here it is: {"a":1,"b":"}" } done'), { a: 1, b: '}' });
    assert.throws(
      () => extractJsonObject('no json here'),
      (e) => e instanceof GeminiServiceError && e.kind === 'malformed_json',
    );
  });
});

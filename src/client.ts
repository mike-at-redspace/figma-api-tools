/**
 * Build Figma API client from environment or explicit token.
 * Attaches interceptors for 429 retry (Retry-After) and 401/403 friendly errors.
 */

import { Client, type ClientOptions } from "@design-sdk/figma-remote-api";

interface ResponseError {
  response?: { status?: number; headers?: { "retry-after"?: string } };
  config?: { _retryCount?: number };
}

const MAX_429_RETRIES = 3;
const DEFAULT_RETRY_AFTER_SECONDS = 60;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfter(header: string | undefined): number {
  if (!header) return DEFAULT_RETRY_AFTER_SECONDS * 1000;
  const n = parseInt(header.trim(), 10);
  if (!Number.isNaN(n) && n >= 0) return n * 1000;
  const date = new Date(header).getTime();
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return DEFAULT_RETRY_AFTER_SECONDS * 1000;
}

function attachResponseInterceptors(api: ReturnType<typeof Client>): void {
  api.client.interceptors.response.use(
    (res) => res,
    async (err: ResponseError) => {
      const status = err.response?.status;

      if (status === 401 || status === 403) {
        throw new Error(
          "Your Figma token is invalid, expired, or lacks the required scope (e.g. file_content:read, file_variables:read). Set FIGMA_ACCESS_TOKEN, pass --token, or run 'figma-tokens login'.",
        );
      }

      if (status === 429) {
        const count = err.config?._retryCount ?? 0;
        if (count >= MAX_429_RETRIES) {
          throw new Error(
            `Figma rate limit exceeded after ${MAX_429_RETRIES} retries. Try again later.`,
          );
        }
        const retryAfter = err.response?.headers?.["retry-after"];
        const ms = parseRetryAfter(
          typeof retryAfter === "string" ? retryAfter : undefined,
        );
        await sleep(ms);
        if (err.config) {
          (err.config as Record<string, unknown>)._retryCount = count + 1;
          return api.client.request(
            err.config as Parameters<typeof api.client.request>[0],
          );
        }
      }

      throw err;
    },
  );
}

export function getTokenFromEnv(): string | undefined {
  return process.env.FIGMA_ACCESS_TOKEN;
}

export function createFigmaClient(options: {
  token?: string;
  apiRoot?: string;
}): ReturnType<typeof Client> {
  const token = options.token ?? getTokenFromEnv();
  if (!token) {
    throw new Error(
      "Missing Figma token. Set FIGMA_ACCESS_TOKEN, or pass --token",
    );
  }
  const opts: ClientOptions = {
    personalAccessToken: token,
    apiRoot: options.apiRoot,
  };
  const api = Client(opts);
  attachResponseInterceptors(api);
  return api;
}

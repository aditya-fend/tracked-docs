import { Readable } from "node:stream";
import type { NextApiHandler, NextApiRequest, NextApiResponse } from "next";

export type InvokeOptions = {
  method?: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  body?: unknown;
  rawBody?: Buffer | string;
};

export type InvokeResult = {
  status: number;
  headers: Record<string, string | string[]>;
  body: unknown;
  text: string | null;
  raw: Buffer | null;
};

export type ApiContext = {
  req: NextApiRequest;
  res: NextApiResponse;
  result: () => InvokeResult;
};

export function createApiContext(options: InvokeOptions = {}): ApiContext {
  const stream = new Readable({ read() {} });
  if (options.rawBody !== undefined) {
    stream.push(
      Buffer.isBuffer(options.rawBody)
        ? options.rawBody
        : Buffer.from(options.rawBody),
    );
  }
  stream.push(null);

  const req = Object.assign(stream, {
    method: options.method ?? "GET",
    query: options.query ?? {},
    headers: options.headers ?? {},
    body: options.body,
  }) as unknown as NextApiRequest;

  let statusCode = 200;
  const headerMap = new Map<string, string | string[]>();
  let responseBody: unknown = undefined;
  let responseText: string | null = null;
  let responseRaw: Buffer | null = null;

  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      headerMap.set("content-type", "application/json; charset=utf-8");
      responseBody = payload;
      responseText = JSON.stringify(payload);
      return this;
    },
    send(payload: unknown) {
      if (Buffer.isBuffer(payload)) {
        responseRaw = payload;
        responseText = payload.toString("utf8");
      } else if (payload !== undefined) {
        responseText = String(payload);
      }
      return this;
    },
    end(chunk?: unknown) {
      if (chunk !== undefined && chunk !== null) {
        if (Buffer.isBuffer(chunk)) responseRaw = chunk;
        else responseText = String(chunk);
      }
      return this;
    },
    setHeader(name: string, value: number | string | readonly string[]) {
      const normalized: string | string[] =
        typeof value === "number"
          ? String(value)
          : typeof value === "string"
            ? value
            : Array.from(value);
      headerMap.set(name.toLowerCase(), normalized);
      return this;
    },
    getHeader(name: string) {
      return headerMap.get(name.toLowerCase());
    },
    removeHeader(name: string) {
      headerMap.delete(name.toLowerCase());
    },
  } as unknown as NextApiResponse;

  return {
    req,
    res,
    result: () => ({
      status: statusCode,
      headers: Object.fromEntries(headerMap),
      body: responseBody,
      text: responseText,
      raw: responseRaw,
    }),
  };
}

export async function invoke(
  handler: NextApiHandler,
  options: InvokeOptions = {},
): Promise<InvokeResult> {
  const context = createApiContext(options);
  await handler(context.req, context.res);
  return context.result();
}

export function cookieHeader(
  cookies: Record<string, string>,
): string {
  return Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

export function setCookieHeader(
  header: string | string[] | undefined,
): string[] {
  if (!header) return [];
  return Array.isArray(header) ? header : [header];
}

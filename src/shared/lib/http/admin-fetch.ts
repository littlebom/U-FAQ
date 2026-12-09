/** Calls to this app's own JSON APIs from client components. The browser adds the Origin header the APIs check. */

export class ApiCallError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
  ) {
    super(code);
    this.name = "ApiCallError";
  }
}

type Envelope = { success?: boolean; data?: unknown; error?: { code?: string } } | null;

/** Returns `data` of the API's `{ success: true, data }`; throws ApiCallError for anything else. */
export async function adminFetch<T = void>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiCallError("NETWORK", 0);
  }
  const json = (await response.json().catch(() => null)) as Envelope;
  if (!response.ok || !json?.success) throw new ApiCallError(json?.error?.code ?? "UNKNOWN", response.status);
  return json.data as T;
}

/** The API's error code of a failed call: `NETWORK` when the request never arrived, `UNKNOWN` for anything unexpected. */
export function apiErrorCode(error: unknown): string {
  return error instanceof ApiCallError ? error.code : "UNKNOWN";
}

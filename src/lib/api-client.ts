/** Small typed fetch wrapper for same-origin JSON APIs. Never throws. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; code?: string; offline?: boolean };

export async function apiFetch<T>(
  url: string,
  opts: { method?: string; body?: unknown; signal?: AbortSignal; keepalive?: boolean } = {},
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: opts.method ?? "GET",
      headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      signal: opts.signal,
      keepalive: opts.keepalive,
    });
    const text = await res.text();
    const json = text ? (JSON.parse(text) as unknown) : null;
    if (!res.ok) {
      const j = (json ?? {}) as { error?: string; code?: string };
      return { ok: false, status: res.status, error: j.error ?? `Request failed (${res.status}).`, code: j.code };
    }
    return { ok: true, data: json as T };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return { ok: false, status: 0, error: "Cancelled.", code: "aborted" };
    return { ok: false, status: 0, error: "No connection. Check your signal and try again.", code: "network", offline: true };
  }
}

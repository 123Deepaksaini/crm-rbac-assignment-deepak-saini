export async function api<T = unknown>(
  path: string,
  token: string,
  opts: RequestInit = {}
): Promise<T> {
  const res = await fetch("/api" + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...opts.headers,
    },
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const err = new Error(errBody.error || "Request failed") as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  if (path.startsWith("/leads/export")) {
    return (await res.blob()) as T;
  }

  return (await res.json()) as T;
}

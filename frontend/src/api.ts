export class HttpError extends Error {
  status: number;

  constructor(url: string, status: number) {
    super(`${url} returned ${status}`);
    this.status = status;
  }
}

export async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new HttpError(url, response.status);
  }
  return response.json() as Promise<T>;
}

async function readErrorDetail(response: Response): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as {
    detail?: unknown;
  };
  return typeof body.detail === "string"
    ? body.detail
    : `${response.url || "request"} returned ${response.status}`;
}

export async function sendJson<T = void>(
  method: "POST" | "PUT",
  url: string,
  body: unknown,
  csrfToken: string,
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(await readErrorDetail(response));
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

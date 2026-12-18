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

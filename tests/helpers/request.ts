import { NextRequest } from "next/server";

/** A request like the site's own pages send. */
export function post(body: unknown, token?: string) {
  return new NextRequest("http://localhost/api", {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  });
}

export const get = (query: string, token?: string) =>
  new NextRequest(`http://localhost/api?${query}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

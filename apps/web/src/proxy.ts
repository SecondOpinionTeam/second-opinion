import { type NextRequest, NextResponse } from 'next/server';

// The browser only talks to the website. Everything under /v1 is passed on to the backend.
export function proxy(request: NextRequest) {
  const backend = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4000';
  const { pathname, search } = request.nextUrl;
  return NextResponse.rewrite(new URL(pathname + search, backend), {
    // Includes the visitor's address, which the backend needs for its request limit.
    request: { headers: request.headers },
  });
}

export const config = { matcher: '/v1/:path*' };

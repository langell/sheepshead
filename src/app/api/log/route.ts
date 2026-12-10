import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** Client error reports land in Vercel's runtime logs (Logs tab), tagged so they're easy to filter. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const clip = (x: unknown, n: number) => String(x ?? '').slice(0, n);
  console.error('[client-error]', JSON.stringify({
    message: clip(body.message, 500), stack: clip(body.stack, 2000), url: clip(body.url, 300), ua: clip(req.headers.get('user-agent'), 200),
  }));
  return NextResponse.json({ ok: true });
}

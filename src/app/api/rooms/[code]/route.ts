import { command, getSnapshot } from '@/server/rooms';
import { handle, tokenOf } from '@/server/http';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ code: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { code } = await params;
  return handle(() => getSnapshot(code, tokenOf(req), req.headers.get('x-visible') !== '0'));
}

export async function POST(req: Request, { params }: Ctx) {
  const { code } = await params;
  const body = await req.json().catch(() => ({}));
  return handle(() => command(code, tokenOf(req), body, req.headers.get('x-visible') !== '0'));
}

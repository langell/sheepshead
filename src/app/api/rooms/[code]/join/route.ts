import { joinRoom } from '@/server/rooms';
import { handle } from '@/server/http';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ code: string }> };

export async function POST(req: Request, { params }: Ctx) {
  const { code } = await params;
  const body = await req.json().catch(() => ({}));
  return handle(() => joinRoom(code, body.name, body.token, !!body.rejoin, body.avatar));
}

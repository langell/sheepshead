import { createRoom } from '@/server/rooms';
import { handle } from '@/server/http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  return handle(() => createRoom(body.name, body.rules, body.avatar));
}

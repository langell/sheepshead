import { roomInfo } from '@/server/rooms';
import { handle } from '@/server/http';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ code: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { code } = await params;
  return handle(() => roomInfo(code));
}

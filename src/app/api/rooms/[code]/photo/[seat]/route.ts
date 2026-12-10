import { NextResponse } from 'next/server';
import { RoomError, seatPhoto } from '@/server/rooms';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ code: string; seat: string }> };

/** Seat photos are fetched separately (and cached by hash) so table updates stay small. */
export async function GET(_req: Request, { params }: Ctx) {
  const { code, seat } = await params;
  try {
    const { type, bytes } = await seatPhoto(code, Number(seat));
    return new NextResponse(new Uint8Array(bytes), { headers: { 'content-type': type, 'cache-control': 'public, max-age=31536000, immutable' } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: e instanceof RoomError ? e.status : 500 });
  }
}

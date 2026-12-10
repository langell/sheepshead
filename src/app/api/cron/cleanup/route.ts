import { NextResponse } from 'next/server';
import { cleanupRooms } from '@/server/rooms';

export const dynamic = 'force-dynamic';

/** Nightly (vercel.json): delete tables idle for a week. Vercel sends CRON_SECRET as a bearer token when it's set. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const removed = await cleanupRooms();
  return NextResponse.json({ removed });
}

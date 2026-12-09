import { NextResponse } from 'next/server';
import { RuleError } from '@/engine';
import { RoomError } from './rooms';

export async function handle<T>(fn: () => Promise<T>) {
  try {
    return NextResponse.json(await fn(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof RoomError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof RuleError) return NextResponse.json({ error: e.message }, { status: 422 });
    console.error(e);
    return NextResponse.json({ error: 'Something went wrong' }, { status: 500 });
  }
}

export const tokenOf = (req: Request) => req.headers.get('x-seat-token') ?? '';

// Room persistence: Neon Postgres in production, in-memory map for local dev (no DATABASE_URL).
import { neon } from '@neondatabase/serverless';
import type { RoomState } from './rooms';

export interface Stored { state: RoomState; version: number }

export interface RoomStore {
  get(code: string): Promise<Stored | null>;
  create(code: string, state: RoomState): Promise<boolean>;
  /** Optimistic write: succeeds only if the stored version still equals `version`. */
  update(code: string, state: RoomState, version: number): Promise<boolean>;
  /** Delete rooms not updated in `maxIdleMs`; returns how many were removed. */
  cleanup(maxIdleMs: number): Promise<number>;
}

class MemoryStore implements RoomStore {
  private rooms = new Map<string, Stored & { updatedAt?: number }>();
  async cleanup(maxIdleMs: number) {
    let n = 0;
    for (const [code, r] of this.rooms) if (Date.now() - (r.updatedAt ?? 0) > maxIdleMs) { this.rooms.delete(code); n++; }
    return n;
  }
  async get(code: string) { const r = this.rooms.get(code); return r ? structuredClone(r) : null; }
  async create(code: string, state: RoomState) {
    if (this.rooms.has(code)) return false;
    this.rooms.set(code, { state: structuredClone(state), version: 1, updatedAt: Date.now() });
    return true;
  }
  async update(code: string, state: RoomState, version: number) {
    const r = this.rooms.get(code);
    if (!r || r.version !== version) return false;
    this.rooms.set(code, { state: structuredClone(state), version: version + 1, updatedAt: Date.now() });
    return true;
  }
}

class NeonStore implements RoomStore {
  private sql = neon(process.env.DATABASE_URL!);
  private ready: Promise<unknown> | null = null;
  private ensure() {
    this.ready ??= this.sql`CREATE TABLE IF NOT EXISTS rooms (
      code text PRIMARY KEY,
      version integer NOT NULL,
      state jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
    return this.ready;
  }
  async cleanup(maxIdleMs: number) {
    await this.ensure();
    const rows = await this.sql`DELETE FROM rooms WHERE updated_at < now() - make_interval(secs => ${Math.round(maxIdleMs / 1000)}) RETURNING code`;
    return rows.length;
  }
  async get(code: string) {
    await this.ensure();
    const rows = await this.sql`SELECT state, version FROM rooms WHERE code = ${code}`;
    return rows.length ? { state: rows[0].state as RoomState, version: rows[0].version as number } : null;
  }
  async create(code: string, state: RoomState) {
    await this.ensure();
    const rows = await this.sql`INSERT INTO rooms (code, version, state) VALUES (${code}, 1, ${JSON.stringify(state)}::jsonb)
      ON CONFLICT (code) DO NOTHING RETURNING code`;
    return rows.length === 1;
  }
  async update(code: string, state: RoomState, version: number) {
    await this.ensure();
    const rows = await this.sql`UPDATE rooms SET state = ${JSON.stringify(state)}::jsonb, version = version + 1, updated_at = now()
      WHERE code = ${code} AND version = ${version} RETURNING version`;
    return rows.length === 1;
  }
}

const g = globalThis as unknown as { __roomStore?: RoomStore };
export function store(): RoomStore {
  g.__roomStore ??= process.env.DATABASE_URL ? new NeonStore() : new MemoryStore();
  return g.__roomStore;
}

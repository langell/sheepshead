'use client';
// Tables this phone has sat at, so players can get back in without the invite link.
const KEY = 'ss:recent-tables';
export interface RecentTable { code: string; at: number }

export function recentTables(): RecentTable[] {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as RecentTable[]).filter((t) => localStorage.getItem(`ss:room:${t.code}`)); }
  catch { return []; }
}
export function rememberTable(code: string) {
  const list = recentTables().filter((t) => t.code !== code);
  localStorage.setItem(KEY, JSON.stringify([{ code, at: Date.now() }, ...list].slice(0, 8)));
}
export function forgetTable(code: string) {
  localStorage.setItem(KEY, JSON.stringify(recentTables().filter((t) => t.code !== code)));
  localStorage.removeItem(`ss:room:${code}`);
}

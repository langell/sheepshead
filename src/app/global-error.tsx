'use client';
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en"><body style={{ background: '#170f0a', color: '#f4ead8', fontFamily: 'system-ui', display: 'grid', placeItems: 'center', minHeight: '100vh', textAlign: 'center' }}>
      <div>
        <h2>Something went wrong</h2>
        <button onClick={() => { reset(); location.reload(); }} style={{ padding: '10px 18px', borderRadius: 999, border: 0, background: '#e8a33c' }}>Reload</button>
      </div>
    </body></html>
  );
}

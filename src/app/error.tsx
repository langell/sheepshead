'use client';
import { useEffect } from 'react';
import { reportError } from '@/components/ErrorReporter';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportError(error.message, error.stack); }, [error]);
  return (
    <div className="center-screen">
      <h2 style={{ fontFamily: 'var(--serif)', margin: 0 }}>Something went wrong at the table</h2>
      <p className="dim">Your seat is kept. Reload to pick up where you left off.</p>
      <button className="btn primary" onClick={() => { reset(); location.reload(); }}>Reload</button>
      <a className="link" href="/">Go to the home screen</a>
    </div>
  );
}

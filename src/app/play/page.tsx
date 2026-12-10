'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BotLevel, DEFAULT_RULES, RuleSet, TRUMP_ORDER } from '@/engine';
import { useLocalGame } from '@/client/controller';
import { Table } from '@/components/Table';
import { PlayingCard } from '@/components/Card';

function Local({ rules, name, level }: { rules: RuleSet; name: string; level: BotLevel }) {
  const router = useRouter();
  const ctl = useLocalGame(rules, name, level);
  return <Table ctl={ctl} onExit={() => router.push('/')} />;
}

/** First practice game only: a quick look at what's trump, since that's what trips up new players. */
function FirstGameIntro({ onDone }: { onDone: () => void }) {
  return (
    <div className="sheet-backdrop">
      <div className="sheet intro" role="dialog" aria-label="Before you play">
        <h2>Before you deal</h2>
        <p>All the queens, all the jacks and every diamond are <b>trump</b>, 14 cards that beat everything else. From the top:</p>
        <div className="rank-row">{TRUMP_ORDER.slice(0, 8).map((c) => <PlayingCard key={c} card={c} size="xs" trumpHint />)}</div>
        <p className="dim">then A♦ 10♦ K♦ 9♦ 8♦ 7♦. In the other suits, the ten beats the king.</p>
        <p>The picker and partner need <b>61 of the 120 points</b>. Trump cards have a gold edge, and <b>Suggest a play</b> shows what the computer would do.</p>
        <button className="btn primary big" onClick={onDone}>Deal me in</button>
        <Link className="link center" href="/rules" target="_blank">Read the full rules</Link>
      </div>
    </div>
  );
}

function PlayInner() {
  const q = useSearchParams();
  const [name, setName] = useState<string | null>(null);
  const [intro, setIntro] = useState(false);
  useEffect(() => {
    setName(localStorage.getItem('ss:name') || 'You');
    setIntro(!localStorage.getItem('ss:intro-seen'));
  }, []);
  if (name === null) return null;
  const rules: RuleSet = {
    ...DEFAULT_RULES,
    variant: q.get('variant') === 'ace' ? 'ace' : 'jack',
    centsPerPoint: Number(q.get('cents') ?? DEFAULT_RULES.centsPerPoint),
    cracking: q.get('cracking') !== '0',
    noPick: q.get('nopick') === 'doublers' ? 'doublers' : 'leaster',
    doubleOnBump: q.get('bump') === '1',
    turnSeconds: 0,
  };
  const level: BotLevel = q.get('level') === 'easy' ? 'easy' : 'normal';
  return (
    <>
      <Local rules={rules} name={name} level={level} />
      {intro && <FirstGameIntro onDone={() => { localStorage.setItem('ss:intro-seen', '1'); setIntro(false); }} />}
    </>
  );
}

export default function PlayPage() {
  return <Suspense fallback={null}><PlayInner /></Suspense>;
}

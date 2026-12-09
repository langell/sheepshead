'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DEFAULT_RULES, RuleSet } from '@/engine';
import { useLocalGame } from '@/client/controller';
import { Table } from '@/components/Table';

function Local({ rules, name }: { rules: RuleSet; name: string }) {
  const router = useRouter();
  const ctl = useLocalGame(rules, name);
  return <Table ctl={ctl} onExit={() => router.push('/')} />;
}

function PlayInner() {
  const q = useSearchParams();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => { setName(localStorage.getItem('ss:name') || 'You'); }, []);
  if (name === null) return null;
  const rules: RuleSet = {
    ...DEFAULT_RULES,
    variant: q.get('variant') === 'ace' ? 'ace' : 'jack',
    centsPerPoint: Number(q.get('cents') ?? DEFAULT_RULES.centsPerPoint),
    cracking: q.get('cracking') !== '0',
  };
  return <Local rules={rules} name={name} />;
}

export default function PlayPage() {
  return <Suspense fallback={null}><PlayInner /></Suspense>;
}

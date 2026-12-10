import type { Metadata } from 'next';
import { roomInfo } from '@/server/rooms';

type Props = { params: Promise<{ code: string }>; children: React.ReactNode };

/** Invite links show "Join Lonny's Sheepshead table" when pasted into a text or chat. */
export async function generateMetadata({ params }: Omit<Props, 'children'>): Promise<Metadata> {
  const { code } = await params;
  try {
    const info = await roomInfo(code);
    const title = info.host ? `Join ${info.host}’s Sheepshead table` : `Join Sheepshead table ${info.code}`;
    const description = `${info.rules.variant === 'jack' ? 'Jack of Diamonds' : 'Call an Ace'}${info.rules.centsPerPoint ? `, ${info.rules.centsPerPoint}¢ a point` : ''}. Tap to take a seat.`;
    return { title, description, robots: { index: false }, openGraph: { title, description, images: ['/og.jpg'] } };
  } catch {
    return { title: 'Sheepshead table', robots: { index: false } };
  }
}

export default function RoomLayout({ children }: Props) {
  return children;
}

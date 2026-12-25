/**
 * UserName — a wallet's display name, or its shortened address while there is
 * none. Renders plain text, so use it inside a `<Text>`.
 */

import React from 'react';
import { useUserDisplay } from '../hooks/useUserDisplay';
import VerifiedBadge from './VerifiedBadge';

interface Props {
  address: string;
  /** How much of the address to show when there is no name. */
  chars?: number;
}

export default function UserName({ address, chars = 16 }: Props) {
  const { displayName } = useUserDisplay(address);
  return <>{displayName || `${String(address ?? '').slice(0, chars)}...`}</>;
}

/** The "registered on-chain" badge for a wallet, next to its `UserName`. */
export function UserVerifiedBadge({ address }: { address: string }) {
  const { verified } = useUserDisplay(address);
  return <VerifiedBadge verified={verified} />;
}

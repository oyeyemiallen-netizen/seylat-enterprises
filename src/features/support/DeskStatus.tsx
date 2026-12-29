import React from 'react';
import { DeskState } from '../../context/useSupportDesk';

const LOOK: Record<DeskState, { label: string; dot: string }> = {
  checking: { label: 'Checking…', dot: '#94a3b8' },
  online: { label: 'Online now', dot: '#22c55e' },
  unavailable: { label: 'Busy right now', dot: '#f59e0b' },
  offline: { label: 'Offline', dot: '#94a3b8' },
};

/** What a customer can expect, in plain words. */
export const DESK_TEXT: Record<DeskState, string> = {
  checking: 'Ask about products, prices, orders, payments or deliveries.',
  online: 'Our staff are here. Send a message and we will reply in this chat.',
  unavailable: 'Our staff are busy at the moment. Send your message and we will reply as soon as we can.',
  offline: 'Nobody is online right now. Leave a message and we will reply here when we are back.',
};

/** A coloured dot and words, so it never depends on colour alone. */
export const DeskStatus: React.FC<{ state: DeskState; className?: string }> = ({ state, className = '' }) => (
  <span role="status" className={`inline-flex items-center gap-1.5 font-bold ${className}`}>
    <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: LOOK[state].dot }} /> {LOOK[state].label}
  </span>
);

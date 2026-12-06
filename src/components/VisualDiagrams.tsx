import React from 'react';
import { DuplexMode, LayoutMode, RepeatCount } from '../types/print';

/**
 * Visual SVG diagrams for Print Sides (Simplex / Long-Edge / Short-Edge / Manual Duplex)
 */
export const DuplexDiagram: React.FC<{ mode: DuplexMode; active?: boolean }> = ({
  mode,
  active = false,
}) => {
  const stroke = active ? '#10b981' : 'currentColor';
  const accent = active ? '#06b6d4' : '#64748b';

  if (mode === 'simplex') {
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none">
        <rect x="12" y="7" width="24" height="34" rx="3" stroke={stroke} strokeWidth="2.4" />
        <line x1="17" y1="16" x2="31" y2="16" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
        <line x1="17" y1="22" x2="31" y2="22" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
        <line x1="17" y1="28" x2="26" y2="28" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }

  if (mode === 'duplex-long') {
    // Flip left/right like a book
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none">
        <rect x="7" y="10" width="16" height="28" rx="2.5" stroke={stroke} strokeWidth="2.2" />
        <rect x="25" y="10" width="16" height="28" rx="2.5" stroke={accent} strokeWidth="2.2" strokeDasharray="3 2" />
        {/* Curved horizontal flip arrow */}
        <path
          d="M16 7C21 3 27 3 32 7"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path d="M29 4.5L32.5 7.5L28.5 9" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="11" y1="18" x2="19" y2="18" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        <line x1="11" y1="24" x2="19" y2="24" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        <line x1="29" y1="18" x2="37" y2="18" stroke={accent} strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (mode === 'duplex-short') {
    // Flip up/down like a notepad
    return (
      <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none">
        <rect x="11" y="23" width="26" height="17" rx="2.5" stroke={stroke} strokeWidth="2.2" />
        <rect x="11" y="7" width="26" height="14" rx="2.5" stroke={accent} strokeWidth="2.2" strokeDasharray="3 2" />
        {/* Vertical flip arrow on right */}
        <path
          d="M41 14C44 19 44 26 41 31"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path d="M39 28L41 32L43.5 28.5" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="16" y1="29" x2="32" y2="29" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        <line x1="16" y1="34" x2="26" y2="34" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  // manual-duplex: 2-step Odd -> Flip -> Even
  return (
    <svg viewBox="0 0 48 48" className="w-10 h-10 shrink-0" fill="none">
      <rect x="6" y="13" width="15" height="22" rx="2" stroke={stroke} strokeWidth="2.2" />
      <text x="13.5" y="27" textAnchor="middle" fill={stroke} fontSize="10" fontWeight="bold" fontFamily="monospace">
        1
      </text>
      <path d="M23 24H27" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M25.5 21.5L28 24L25.5 26.5" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="29" y="13" width="15" height="22" rx="2" stroke={accent} strokeWidth="2.2" />
      <text x="36.5" y="27" textAnchor="middle" fill={accent} fontSize="10" fontWeight="bold" fontFamily="monospace">
        2
      </text>
    </svg>
  );
};

/**
 * Mini layout grid icons for 1x / 2x / 4x Same-Page Repeat
 */
export const RepeatDiagram: React.FC<{ count: RepeatCount }> = ({ count }) => {
  if (count === 1) {
    return (
      <svg viewBox="0 0 36 44" className="w-8 h-10 shrink-0" fill="none">
        <rect x="3" y="3" width="30" height="38" rx="3" stroke="currentColor" strokeWidth="2.2" />
        <rect x="8" y="8" width="20" height="28" rx="1.5" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  }
  if (count === 2) {
    return (
      <svg viewBox="0 0 36 44" className="w-8 h-10 shrink-0" fill="none">
        <rect x="3" y="3" width="30" height="38" rx="3" stroke="currentColor" strokeWidth="2.2" />
        <rect x="7" y="7" width="22" height="13" rx="1.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.5" />
        <line x1="5" y1="22" x2="31" y2="22" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.5 2" />
        <rect x="7" y="24" width="22" height="13" rx="1.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 44" className="w-8 h-10 shrink-0" fill="none">
      <rect x="3" y="3" width="30" height="38" rx="3" stroke="currentColor" strokeWidth="2.2" />
      <rect x="7" y="7" width="9.5" height="13" rx="1.2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.4" />
      <rect x="19.5" y="7" width="9.5" height="13" rx="1.2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.4" />
      <rect x="7" y="24" width="9.5" height="13" rx="1.2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.4" />
      <rect x="19.5" y="24" width="9.5" height="13" rx="1.2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
};

export const LayoutModeIcon: React.FC<{ mode: LayoutMode }> = ({ mode }) => {
  if (mode === 'repeat') {
    return <RepeatDiagram count={4} />;
  }
  if (mode === 'nup') {
    return (
      <svg viewBox="0 0 36 44" className="w-7 h-9 shrink-0" fill="none">
        <rect x="3" y="3" width="30" height="38" rx="3" stroke="currentColor" strokeWidth="2" />
        <text x="12" y="17" textAnchor="middle" fill="currentColor" fontSize="8" fontFamily="monospace" fontWeight="bold">1</text>
        <text x="24" y="17" textAnchor="middle" fill="currentColor" fontSize="8" fontFamily="monospace" fontWeight="bold">2</text>
        <text x="12" y="33" textAnchor="middle" fill="currentColor" fontSize="8" fontFamily="monospace" fontWeight="bold">3</text>
        <text x="24" y="33" textAnchor="middle" fill="currentColor" fontSize="8" fontFamily="monospace" fontWeight="bold">4</text>
      </svg>
    );
  }
  if (mode === 'booklet') {
    return (
      <svg viewBox="0 0 44 36" className="w-8 h-7 shrink-0" fill="none">
        <rect x="3" y="4" width="38" height="28" rx="3" stroke="currentColor" strokeWidth="2" />
        <line x1="22" y1="5" x2="22" y2="31" stroke="currentColor" strokeWidth="2" strokeDasharray="3 2" />
        <rect x="7" y="9" width="11" height="18" rx="1" fill="currentColor" fillOpacity="0.2" />
        <rect x="26" y="9" width="11" height="18" rx="1" fill="currentColor" fillOpacity="0.2" />
      </svg>
    );
  }
  if (mode === 'idcard') {
    return (
      <svg viewBox="0 0 44 36" className="w-8 h-7 shrink-0" fill="none">
        <rect x="4" y="6" width="36" height="24" rx="3" stroke="currentColor" strokeWidth="2" />
        <rect x="8" y="11" width="9" height="10" rx="1.5" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.4" />
        <line x1="21" y1="13" x2="35" y2="13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="21" y1="18" x2="32" y2="18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="8" y1="25" x2="26" y2="25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" className="w-7 h-7 shrink-0" fill="none">
      <rect x="4" y="4" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
      <rect x="22" y="4" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
      <rect x="4" y="22" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
      <rect x="22" y="22" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
};

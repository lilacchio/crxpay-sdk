/**
 * <TrialBadge> — "X days left in trial" pill.
 *
 * Auto-hides if the customer is not currently trialing. When ≤ 3 days
 * remain it shifts to a danger style so the urgency reads at a glance.
 *
 * Why a separate component instead of a one-liner from the hook? It keeps
 * the days-left math, the pluralisation, the "trial ends today" copy, and
 * the urgency threshold in one place — easy to swap for "X hours left"
 * later without touching every consumer.
 */
import type { ReactNode, CSSProperties } from 'react';
import { useSubscription } from '../hooks.js';

export interface TrialBadgeProps {
  /** Days remaining at or below which the badge turns danger-coloured.
   *  Default: 3. */
  warningThresholdDays?: number;
  /** Override the rendered copy. Receives the day count. */
  format?: (daysLeft: number) => ReactNode;
  /** Render even if the trial has 0 days left ("Trial ended"). Default: false. */
  showWhenEnded?: boolean;
  className?: string;
  style?: CSSProperties;
}

const DAY_MS = 1000 * 60 * 60 * 24;

function defaultFormat(days: number): ReactNode {
  if (days <= 0) return 'Trial ends today';
  if (days === 1) return '1 day left';
  return `${days} days left`;
}

export function TrialBadge({
  warningThresholdDays = 3,
  format = defaultFormat,
  showWhenEnded = false,
  className,
  style,
}: TrialBadgeProps) {
  const { subscription, isTrialing } = useSubscription();

  if (!isTrialing) return null;
  const trialEnd = subscription?.trialEnd ?? null;
  if (!trialEnd) return null;

  const ms = (trialEnd instanceof Date ? trialEnd.getTime() : new Date(trialEnd).getTime()) - Date.now();
  const days = Math.max(0, Math.ceil(ms / DAY_MS));
  if (days <= 0 && !showWhenEnded) return null;

  const warning = days <= warningThresholdDays;
  const cls = ['crxpay-trial-badge', className].filter(Boolean).join(' ');

  return (
    <span
      className={cls}
      data-warning={warning || undefined}
      style={style}
      role="status"
      aria-label={`${days} day${days === 1 ? '' : 's'} left in trial`}
    >
      <ClockIcon />
      {format(days)}
    </span>
  );
}

function ClockIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * <PaywallModal> — full-screen plan picker overlay.
 *
 * Open state lives in the provider (usePaywall), so the modal can be
 * triggered from anywhere in the tree (a button, a feature gate, an effect)
 * without prop-drilling. Mount it once near your root and forget about it.
 *
 * Behaviour:
 *  - Renders into a portal at document.body so it escapes overflow:hidden
 *    parents and z-index stacking contexts.
 *  - Esc closes. Click backdrop closes. Focus is trapped while open.
 *  - prefers-reduced-motion: animations collapse to opacity-only.
 *  - Auto-closes once the customer transitions to a paid state (so a
 *    successful checkout dismisses the modal without any consumer wiring).
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCrxPay, usePaywall, useSubscription } from '../hooks.js';
import { PricingTable } from './PricingTable.js';

export interface PaywallModalProps {
  /** Headline above the pricing grid. */
  title?: ReactNode;
  /** Subtext under the title. */
  subtitle?: ReactNode;
  /** Replaces the entire body. Default: <PricingTable />. */
  children?: ReactNode;
  /** Container element for the portal. Default: document.body. */
  portalContainer?: HTMLElement | null;
  /** Disable auto-close on subscription becoming paid. Default: false. */
  keepOpenAfterPurchase?: boolean;
  /** Called when the modal closes (Esc, backdrop, X, or auto-close). */
  onClose?: () => void;
}

export function PaywallModal({
  title = 'Choose your plan',
  subtitle = 'Cancel anytime. No surprises.',
  children,
  portalContainer,
  keepOpenAfterPurchase = false,
  onClose,
}: PaywallModalProps) {
  const { isOpen, close } = usePaywall();
  const { isActive, isTrialing } = useSubscription();
  const { theme: _theme } = useCrxPay();
  void _theme;
  const prefersReducedMotion = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);

  // Auto-close on transition to paid
  useEffect(() => {
    if (!isOpen) return;
    if (keepOpenAfterPurchase) return;
    if (isActive || isTrialing) {
      handleClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, isTrialing, isOpen, keepOpenAfterPurchase]);

  // Esc + focus trap + restore focus
  useEffect(() => {
    if (!isOpen) return;

    lastFocusRef.current = (document.activeElement as HTMLElement) ?? null;

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
        return;
      }
      if (e.key === 'Tab') {
        const root = dialogRef.current;
        if (!root) return;
        const focusables = root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener('keydown', onKey);

    // Lock body scroll while open
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Move focus into the dialog
    queueMicrotask(() => {
      const root = dialogRef.current;
      const target = root?.querySelector<HTMLElement>(
        'button, a, input, select, [tabindex]:not([tabindex="-1"])',
      );
      target?.focus();
    });

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      // Restore focus to whatever was focused before the modal opened.
      lastFocusRef.current?.focus?.();
    };
  }, [isOpen]);

  function handleClose() {
    close();
    onClose?.();
  }

  if (typeof document === 'undefined') return null;

  const target = portalContainer ?? document.body;
  const motionDuration = prefersReducedMotion ? 0 : 0.18;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="crxpay-modal-backdrop"
          role="presentation"
          onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: motionDuration }}
        >
          <motion.div
            ref={dialogRef}
            className="crxpay-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="crxpay-paywall-title"
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.96, y: prefersReducedMotion ? 0 : 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.96, y: prefersReducedMotion ? 0 : 8 }}
            transition={{ duration: motionDuration }}
          >
            <div className="crxpay-modal__header">
              <div>
                <h2 id="crxpay-paywall-title" className="crxpay-modal__title">{title}</h2>
                {subtitle && <p className="crxpay-modal__subtitle">{subtitle}</p>}
              </div>
              <button
                type="button"
                className="crxpay-modal__close"
                onClick={handleClose}
                aria-label="Close"
              >
                <CloseIcon />
              </button>
            </div>
            <div className="crxpay-modal__body">
              {children ?? <PricingTable />}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    target,
  );
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders modal overlays directly on document.body (viewport level) and locks
 * background page scrolling while open so pop-ups always appear centered on the
 * user's current screen regardless of page scroll position.
 */
export default function ViewportPortal({ children, lockScroll = true }) {
  useEffect(() => {
    if (!lockScroll || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [lockScroll]);

  if (typeof document === 'undefined') return children;
  return createPortal(children, document.body);
}

import { useSyncExternalStore } from 'react';

// True while a media query matches; follows rotation, the Duo opening and window resizes.
export function useMedia(q) {
  return useSyncExternalStore(fn => {
    let mq; try { mq = window.matchMedia(q); } catch (e) { return () => {}; }
    try { mq.addEventListener('change', fn); } catch (e) { mq.addListener(fn); }
    return () => { try { mq.removeEventListener('change', fn); } catch (e) { mq.removeListener(fn); } };
  }, () => { try { return window.matchMedia(q).matches; } catch (e) { return false; } });
}

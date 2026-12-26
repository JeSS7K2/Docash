import { create } from 'zustand';

/** Páginas completas abiertas desde una pestaña: mientras haya alguna, se ocultan la navegación y los botones flotantes. */
export const useFullPage = create<{ count: number; open: () => () => void }>(set => ({
  count: 0,
  open: () => {
    set(s => ({ count: s.count + 1 }));
    return () => set(s => ({ count: s.count - 1 }));
  },
}));

import { useLayoutEffect, type RefObject } from 'react';

// La PWA no usa los tipos DOM: chocarían con los de React Native.
declare const window: any;

/**
 * React quita la página en cuanto se cierra. Se vuelve a poner el mismo nodo,
 * ya sin uso, mientras baja (web/public/app.css). Sirve para cualquier cierre:
 * la X, guardar o volver atrás.
 */
export function usePageExit(page: RefObject<unknown>, active: boolean): void {
  useLayoutEffect(() => {
    const node: any = page.current;
    if (!active || !node?.parentNode) { return; }
    const parent = node.parentNode;
    // Al salir del documento se pierde el desplazamiento: se recuerda aquí.
    const scrolled = new Map<any, number>();
    const remember = (event: any) => scrolled.set(event.target, event.target.scrollTop);
    node.addEventListener('scroll', remember, true);
    return () => {
      node.removeEventListener('scroll', remember, true);
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }
      window.queueMicrotask(() => {
        if (!parent.isConnected || node.isConnected) { return; }
        node.setAttribute('data-leaving', 'true');
        node.setAttribute('aria-hidden', 'true');
        node.removeAttribute('data-testid');
        node.querySelectorAll('[data-testid]').forEach((child: any) => child.removeAttribute('data-testid'));
        parent.appendChild(node);
        scrolled.forEach((top, element) => { element.scrollTop = top; });
        const remove = () => node.remove();
        node.addEventListener('animationend', (event: any) => { if (event.target === node) { remove(); } });
        window.setTimeout(remove, 600);
      });
    };
  }, [page, active]);
}

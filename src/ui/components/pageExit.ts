import type { RefObject } from 'react';

/** Solo la web de iPhone anima el cierre así (pageExit.web.ts). */
export function usePageExit(_page: RefObject<unknown>, _active: boolean): void {}

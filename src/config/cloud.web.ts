// La PWA no usa los tipos DOM: chocarían con los de React Native.
declare const window: any;

/** La PWA y la API las sirve el mismo Worker. */
export const CLOUD_ORIGIN: string = window.location.origin;
export const CLOUD_ENABLED = true;

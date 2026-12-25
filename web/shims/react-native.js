import React from 'react';
import { findDOMNode } from 'react-dom';
import { Pressable as WebPressable, useWindowDimensions as useWindow } from 'react-native-web';

// react-native-web 0.21 quitó findNodeHandle, que gesture-handler 2.20 usa para
// el deslizamiento de las filas. React 18 aún ofrece el equivalente.
export * from 'react-native-web';
export const findNodeHandle = ref => {
  try {
    return ref == null ? null : findDOMNode(ref);
  } catch {
    return null;
  }
};

/** react-native-web 0.21 ya no lee accessibilityState: VoiceOver no sabría qué está elegido. */
export const Pressable = React.forwardRef(({ accessibilityState: state, ...props }, ref) => {
  const role = props.accessibilityRole ?? props.role;
  return React.createElement(WebPressable, {
    ...props,
    ...(state?.selected != null ? { [role === 'tab' ? 'aria-selected' : 'aria-pressed']: state.selected } : null),
    ...(state?.checked != null ? { 'aria-checked': state.checked } : null),
    ...(state?.busy != null ? { 'aria-busy': state.busy } : null),
    ...(state?.disabled ? { 'aria-disabled': true } : null),
    ref,
  });
});

/** En pantallas anchas la app va centrada en una columna (ver #root en app.css). */
const MAX_WIDTH = 560;
export const useWindowDimensions = () => {
  const window = useWindow();
  return window.width > MAX_WIDTH ? { ...window, width: MAX_WIDTH } : window;
};

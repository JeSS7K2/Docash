import React, { useEffect, useLayoutEffect, useRef } from 'react';
import {
  Animated as NativeAnimated, BackHandler, Easing, Platform, ScrollView, useWindowDimensions, View,
} from 'react-native';
import {
  Actionsheet,
  ActionsheetBackdrop,
  ActionsheetContent,
  ActionsheetDragIndicator,
  ActionsheetDragIndicatorWrapper,
  ActionsheetScrollView,
  Box,
  Text,
} from '@gluestack-ui/themed';
import Animated, { FadeOutDown, FadeOutRight, SlideOutDown, useReducedMotion } from 'react-native-reanimated';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { useTranslation } from '../../i18n';
import TopBar, { type TopBarAction } from './TopBar';
import { usePageExit } from './pageExit';
import { makeStyles } from './SheetScaffold.styles';

interface SheetScaffoldProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** Color de acento del modal (identidad propia). */
  accent: string;
  /** Fondo suave de la cabecera. */
  accentSoft: string;
  children: React.ReactNode;
  fixedContent?: React.ReactNode;
  closeTestID?: string;
  scrollTestID?: string;
  /** `embedded`: solo el contenido, dentro de una pestaña que ya tiene su barra. */
  presentation?: 'sheet' | 'page' | 'embedded';
  pageHeaderMode?: 'back' | 'close';
  /** Acciones a la derecha de la barra (solo `page`). */
  headerActions?: TopBarAction[];
  /** Zona fija bajo el contenido, fuera del desplazamiento. */
  footer?: React.ReactNode;
  showSheetTitle?: boolean;
  /** Solo `page`: sigue el final del contenido, como en un chat. */
  stickToEnd?: boolean;
  /** Solo `page` en la web de iPhone: sube desde abajo sobre Inicio, que sigue detrás. */
  cover?: boolean;
  /** Solo `page`: al cambiar, el contenido entra animado y empieza arriba. */
  contentKey?: string;
  /** Solo `page`: capa sobre toda la página, p. ej. un panel lateral. */
  overlay?: React.ReactNode;
}

/** Valor de 0 a 1 que vuelve a empezar cuando cambia `trigger`; sin animar, vale 1. */
function useEntrance(animate: boolean, trigger: unknown): NativeAnimated.Value {
  const value = useRef(new NativeAnimated.Value(1)).current;
  useLayoutEffect(() => {
    if (!animate) {
      value.setValue(1);
      return;
    }
    value.setValue(0);
    const animation = NativeAnimated.timing(value, {
      toValue: 1, duration: 320, easing: Easing.bezier(0.2, 0, 0, 1), useNativeDriver: Platform.OS !== 'web',
    });
    // Empieza con la pantalla ya montada: antes, los primeros cuadros se perdían.
    const frame = requestAnimationFrame(() => animation.start());
    return () => { cancelAnimationFrame(frame); animation.stop(); };
    // `animate` acompaña a la apertura; solo `trigger` debe repetir la entrada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger]);
  return value;
}

/**
 * Cascarón común de modales: backdrop gestionado por Gluestack, cabecera con acento propio,
 * cierre por backdrop / botón atrás / deslizar hacia abajo.
 */
export default function SheetScaffold({
  isOpen,
  onClose,
  title,
  accent,
  accentSoft,
  children,
  fixedContent,
  scrollTestID,
  closeTestID,
  presentation = 'sheet',
  pageHeaderMode = 'back',
  headerActions,
  footer,
  showSheetTitle = true,
  stickToEnd = false,
  overlay,
  cover = false,
  contentKey,
}: SheetScaffoldProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();

  const window = useWindowDimensions();
  const pageScrollRef = useRef<ScrollView>(null);
  const pageRef = useRef<View>(null);
  usePageExit(pageRef, IOS && Platform.OS === 'web' && presentation === 'page' && isOpen);

  // También al cambiar el alto visible (pie más alto, teclado), no solo el del contenido.
  const followEnd = () => {
    if (stickToEnd) {
      pageScrollRef.current?.scrollToEnd({ animated: false });
    }
  };

  // Suscribirse de nuevo en cada render cambiaría qué pantalla apilada cierra el gesto atrás.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    // En Android la hoja ya atiende el botón atrás; en la web, no.
    const handlesBack = presentation === 'page' || (presentation === 'sheet' && Platform.OS === 'web');
    if (!handlesBack || !isOpen) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [isOpen, presentation]);

  // Las páginas de volver entran desde la derecha; las de cerrar, desde abajo.
  const fromRight = pageHeaderMode === 'back';
  // En la web de iPhone anima el CSS (web/public/app.css): va en la GPU y no pierde
  // cuadros mientras se monta la pantalla.
  const cssMotion = IOS && Platform.OS === 'web';
  const reduced = useReducedMotion();
  const page = presentation === 'page' && isOpen;
  // iOS: avanzar entra por la derecha; lo que se cierra con X sube desde abajo. Se fija al abrir:
  // cambiar de cabecera dentro de la misma página no la vuelve a meter.
  const motion = useRef('');
  if (!page || !motion.current) motion.current = cover || !fromRight ? 'cover' : 'enter';
  const cssProps = { dataSet: { [motion.current]: 'true' } } as object;
  const enter = useEntrance(page && !cssMotion && !reduced, page);
  const swap = useEntrance(page && !reduced, contentKey);
  // Animación de React Native y no de Reanimated: en Android, una vista de Reanimated
  // alrededor de la lista cancelaba los toques después de hacer scroll.
  const slide = (value: NativeAnimated.Value, distance: number) =>
    value.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });
  const enterStyle = {
    opacity: enter,
    transform: fromRight ? [{ translateX: slide(enter, 56) }] : [{ translateY: slide(enter, window.height * 0.18) }],
  };
  const exit = reduced ? undefined
    : fromRight ? FadeOutRight.duration(200) : cover ? SlideOutDown.duration(280) : FadeOutDown.duration(220);

  if (presentation !== 'sheet' && !isOpen) {
    return null;
  }

  if (presentation === 'embedded') {
    return (
      <View style={[styles.page, { backgroundColor: palette.paper }]}>
        {fixedContent}
        <ScrollView
          testID={scrollTestID}
          contentContainerStyle={styles.embeddedScroll}
          keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        {footer && IOS ? <View style={styles.embeddedFooter}>{footer}</View> : footer}
      </View>
    );
  }

  if (presentation === 'page') {
    const content = (
      <>
        <TopBar
          title={title}
          navigation={{
            icon: pageHeaderMode === 'close' ? 'close' : 'arrow_back',
            label: t(pageHeaderMode === 'close' ? 'common.close' : 'common.back'),
            testID: closeTestID ?? 'page-close',
            onPress: onClose,
          }}
          actions={headerActions}
        />
        {fixedContent}
        <NativeAnimated.View
          style={[styles.pageBody, { opacity: swap, transform: [{ translateX: slide(swap, 32) }] }]}>
          <ScrollView
            key={contentKey}
            ref={pageScrollRef}
            // Siempre conectados: en la web no se observa un manejador añadido tras el montaje.
            onContentSizeChange={followEnd}
            onLayout={followEnd}
            testID={scrollTestID}
            contentContainerStyle={styles.pageScroll}
            keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </NativeAnimated.View>
        {footer}
        {overlay}
      </>
    );
    if (cssMotion) {
      return (
        <View ref={pageRef} {...cssProps} style={[styles.page, { backgroundColor: palette.paper }]}>
          {content}
        </View>
      );
    }
    // `exiting` anima cualquier cierre: la X, guardar o volver atrás.
    return (
      <Animated.View style={styles.page} exiting={exit}>
        <NativeAnimated.View style={[styles.page, enterStyle, { backgroundColor: palette.paper }]}>
          {content}
        </NativeAnimated.View>
      </Animated.View>
    );
  }

  return (
    <Actionsheet isOpen={isOpen} onClose={onClose}>
      <ActionsheetBackdrop
        testID="sheet-backdrop"
        style={styles.backdrop}
      />
      <ActionsheetContent style={styles.content}>
        <ActionsheetDragIndicatorWrapper style={styles.dragHandle}>
          <ActionsheetDragIndicator style={styles.accentBar} />
        </ActionsheetDragIndicatorWrapper>
        {showSheetTitle ? (
          <View>
            <Box style={styles.header} backgroundColor={accentSoft}>
              <Text style={[styles.title, { color: accent }]}>{title}</Text>
            </Box>
          </View>
        ) : null}
          {fixedContent}
          <ActionsheetScrollView
            testID={scrollTestID}
            contentContainerStyle={styles.scrollBody}
            keyboardShouldPersistTaps="handled">
            {children}
          </ActionsheetScrollView>
          {footer}
      </ActionsheetContent>
    </Actionsheet>
  );
}

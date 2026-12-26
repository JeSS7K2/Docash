import React, { useEffect, useRef } from 'react';
import { BackHandler, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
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
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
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
  /** Solo `page`: capa sobre toda la página, p. ej. un panel lateral. */
  overlay?: React.ReactNode;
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
}: SheetScaffoldProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();

  const pageProgress = useSharedValue(0);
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

  useEffect(() => {
    if (presentation === 'page' && isOpen) {
      pageProgress.value = 0;
      pageProgress.value = withTiming(1, { duration: 260 });
    } else if (!isOpen) {
      // Si no, al reabrir se ve un fotograma ya abierta antes de entrar.
      pageProgress.value = 0;
    }
  }, [isOpen, pageProgress, presentation]);

  useEffect(() => {
    // En Android la hoja ya atiende el botón atrás; en la web, no.
    const handlesBack = presentation === 'page' || (presentation === 'sheet' && Platform.OS === 'web');
    if (!handlesBack || !isOpen) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [isOpen, onClose, presentation]);

  // iPhone: las páginas entran desde la derecha y las de cerrar, desde abajo.
  const fromRight = IOS && pageHeaderMode === 'back';
  // En la web de iPhone anima el CSS (web/public/app.css): va en la GPU y no pierde
  // cuadros mientras se monta la pantalla.
  const cssMotion = IOS && Platform.OS === 'web';
  const cssProps = { dataSet: cover ? { cover: 'true' } : { enter: 'true' } } as object;
  const pageAnim = useAnimatedStyle(() => {
    const left = 1 - pageProgress.value;
    return {
      opacity: IOS ? 1 : pageProgress.value,
      transform: fromRight ? [{ translateX: left * window.width }] : [{ translateY: left * (IOS ? window.height : 16) }],
    };
  }, [fromRight, window.width, window.height]);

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
    const PageView = cssMotion ? View : Animated.View;
    return (
      <PageView
        ref={pageRef as never}
        {...(cssMotion ? cssProps : {})}
        style={[styles.page, cssMotion ? null : pageAnim, { backgroundColor: palette.paper }]}
      >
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
        <ScrollView
          ref={pageScrollRef}
          // Siempre conectados: en la web no se observa un manejador añadido tras el montaje.
          onContentSizeChange={followEnd}
          onLayout={followEnd}
          testID={scrollTestID}
          contentContainerStyle={styles.pageScroll}
          keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
        {footer}
        {overlay}
      </PageView>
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

import React from 'react';
import { Modal, Platform, View } from 'react-native';
import { IOS, usePalette } from '../../theme';

/**
 * Página a pantalla completa abierta desde otra (selector de cuenta, nueva
 * categoría, nueva cuenta): va en un Modal para no repartirse el alto con la
 * pantalla que la abre. `children` es un SheetScaffold `page`.
 */
export default function FullScreen({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const palette = usePalette();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          { flex: 1, backgroundColor: palette.paper },
          // El Modal de la web sale del contenedor que respeta la muesca.
          IOS && Platform.OS === 'web' ? { paddingTop: 'env(safe-area-inset-top, 0px)' as unknown as number } : null,
        ]}>
        {children}
      </View>
    </Modal>
  );
}

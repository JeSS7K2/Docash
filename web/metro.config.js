const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const root = path.resolve(__dirname, '..');
const shim = file => path.join(__dirname, 'shims', file);

// Módulos con código nativo sin versión web. El resto de la app no cambia.
const ALIASES = {
  '@notifee/react-native': shim('notifee.js'),
  '@react-native-community/datetimepicker': shim('datetimepicker.js'),
  '@shopify/react-native-skia': shim('skia.js'),
  'react-native-android-widget': shim('android-widget.js'),
  'react-native-keychain': shim('keychain.js'),
  'react-native-sound': shim('sound.js'),
};

/** Metro para la PWA. La configuración móvil sigue en ../metro.config.js. */
module.exports = mergeConfig(getDefaultConfig(root), {
  resolver: {
    platforms: ['web'],
    resolverMainFields: ['browser', 'module', 'main'],
    unstable_enablePackageExports: true,
    resolveRequest: (context, moduleName, platform) => {
      if (ALIASES[moduleName]) {
        return { type: 'sourceFile', filePath: ALIASES[moduleName] };
      }
      if (moduleName === 'react-native') {
        return { type: 'sourceFile', filePath: shim('react-native.js') };
      }
      if (moduleName === 'zustand' || moduleName.startsWith('zustand/')) {
        const sub = moduleName === 'zustand' ? 'index' : moduleName.slice('zustand/'.length);
        return context.resolveRequest(context, path.join(root, 'node_modules', 'zustand', `${sub}.js`), platform);
      }
      return context.resolveRequest(context, moduleName, platform);
    },
  },
  transformer: {
    // Con requires diferidos, módulos que se preparan al importarse (Reanimated
    // en web) no llegan a hacerlo.
    getTransformOptions: async () => ({ transform: { experimentalImportSupport: false, inlineRequires: false } }),
  },
  serializer: {
    // Los polyfills y el arranque de React Native asumen el puente nativo.
    getModulesRunBeforeMainModule: () => [],
    getPolyfills: () => [],
  },
});

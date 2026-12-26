// iOS aún no está validado: sin GoogleService-Info.plist, Firebase rompería su compilación.
module.exports = {
  dependencies: {
    '@react-native-firebase/app': { platforms: { ios: null } },
    '@react-native-firebase/messaging': { platforms: { ios: null } },
  },
};

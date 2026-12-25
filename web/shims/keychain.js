// Sin biometría en la PWA: la app ya desactiva la opción cuando no hay soporte.
export const getSupportedBiometryType = async () => null;
export const setGenericPassword = async () => false;
export const getGenericPassword = async () => false;
export const resetGenericPassword = async () => true;
export const ACCESS_CONTROL = {};
export const ACCESSIBLE = {};

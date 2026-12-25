import { Share } from 'react-native';

/** En el teléfono se elige destino con la hoja de compartir y se importa pegando. */
export const PICKS_FILES = false;

export async function saveBackupFile(content: string): Promise<void> {
  await Share.share({ title: 'Docash backup', message: content });
}

export async function pickBackupFile(): Promise<{ name: string; content: string } | null> {
  return null;
}

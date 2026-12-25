// La PWA no usa los tipos DOM: chocarían con los de React Native.
declare const window: any;

export const PICKS_FILES = true;

export async function saveBackupFile(content: string): Promise<void> {
  const { document, URL, Blob } = window;
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `docash-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** null si se cierra el selector sin elegir. */
export function pickBackupFile(): Promise<{ name: string; content: string } | null> {
  return new Promise((resolve, reject) => {
    const input = window.document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.txt,application/json,text/plain';
    input.oncancel = () => resolve(null);
    input.onchange = () => {
      const file = input.files[0];
      if (!file) { resolve(null); return; }
      file.text().then((content: string) => resolve({ name: file.name, content }), reject);
    };
    input.click();
  });
}

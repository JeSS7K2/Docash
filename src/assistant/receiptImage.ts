/** Select and downsample a receipt in memory. The original File is never retained. */
export async function selectReceiptImage(): Promise<{ imageBase64: string; mimeType: 'image/jpeg' } | null> {
  const browser = globalThis as any;
  if (!browser.document || !browser.FileReader || !browser.Image) return null;
  const file = await new Promise<any>(resolve => {
    const input = browser.document.createElement('input');
    // Sin `capture`, para que el teléfono ofrezca galería además de cámara. Con los tipos explícitos, iOS entrega las fotos HEIC como JPEG.
    input.type = 'file'; input.accept = 'image/jpeg,image/png,image/webp';
    input.hidden = true;
    const finish = (selected: unknown) => {
      input.remove();
      resolve(selected);
    };
    input.onchange = () => finish(input.files?.[0] ?? null);
    input.oncancel = () => finish(null);
    browser.document.body.appendChild(input);
    input.click();
  });
  if (!file) return null;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('unsupported_image');
  const image = await new Promise<any>((resolve, reject) => {
    const reader = new browser.FileReader();
    reader.onerror = () => reject(new Error('image_read_failed'));
    reader.onload = () => {
      const element = new browser.Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('image_decode_failed'));
      element.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  const canvas = browser.document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas_unavailable');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<any>((resolve, reject) => canvas.toBlob((value: any) => value ? resolve(value) : reject(new Error('image_encode_failed')), 'image/jpeg', 0.82));
  if (blob.size > 2 * 1024 * 1024) throw new Error('image_too_large');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new browser.FileReader(); reader.onerror = () => reject(new Error('image_read_failed'));
    reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(blob);
  });
  return { imageBase64: dataUrl.slice(dataUrl.indexOf(',') + 1), mimeType: 'image/jpeg' };
}

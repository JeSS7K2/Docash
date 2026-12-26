import { useEffect } from 'react';
import { renderAvatarSvg, type AvatarSpec } from '../../assistant/persona';
import { saveAgentAvatar } from '../../notifications/agentReminders';

declare const window: any;
declare const document: any;

const SIZE = 192;

/** Guarda el avatar como PNG donde el service worker puede leerlo para la notificación. */
export default function AgentAvatarSnapshot({ profile, spec }: { profile: string; spec: AvatarSpec }) {
  const xml = renderAvatarSvg(spec, 'happy');
  useEffect(() => {
    const image = new window.Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = SIZE; canvas.height = SIZE;
      canvas.getContext('2d').drawImage(image, 0, 0, SIZE, SIZE);
      const png: string = canvas.toDataURL('image/png');
      saveAgentAvatar(profile, png);
      // El nombre no empieza por "docash-": así las actualizaciones no lo borran.
      window.caches?.open('agent-assets').then((cache: any) => cache.put('/agent-avatar', new window.Response(png))).catch(() => {});
    };
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml.replace('<svg ', `<svg width="${SIZE}" height="${SIZE}" `))}`;
    return () => { image.onload = null; };
  }, [profile, xml]);
  return null;
}

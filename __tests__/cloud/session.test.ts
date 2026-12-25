import { createHash } from 'crypto';
import { Linking, NativeModules } from 'react-native';
import * as Keychain from 'react-native-keychain';
import { cloudErrorKey, cloudStrings } from '../../src/i18n/cloud';
import { authHeaders, beginLogin, clearSession, finishLogin } from '../../src/cloud/session';

jest.mock('../../src/config/cloud', () => ({ CLOUD_ORIGIN: 'https://nube.test', CLOUD_ENABLED: false }));

const entropy = Buffer.alloc(32, 0xfb).toString('base64'); // produce + y / en base64
let opened = '';

beforeEach(() => {
  NativeModules.RNGetRandomValues = { getRandomBase64: () => entropy };
  jest.spyOn(Linking, 'openURL').mockImplementation(async url => { opened = url; });
});

it('entra con un código ligado al secreto del teléfono y guarda la sesión en el Keychain', async () => {
  await beginLogin('AB CD&x');
  const url = new URL(opened);
  expect(url.searchParams.get('invite')).toBe('AB CD&x');
  const fetchMock = jest.fn(async (_url: string, _init: { body: string }) => ({ ok: true, json: async () => ({ token: 't0ken' }) }));
  (globalThis as any).fetch = fetchMock;
  expect(await finishLogin('docash://auth?code=abc-_1')).toBe('ok');
  const body = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(body.code).toBe('abc-_1');
  expect(body.verifier).toMatch(/^[\w-]{43}$/);
  expect(url.searchParams.get('challenge')).toBe(createHash('sha256').update(body.verifier).digest('base64url'));
  expect(Keychain.setGenericPassword).toHaveBeenCalledWith('docash', 't0ken', expect.objectContaining({ service: 'docash.cloud' }));
  expect(await authHeaders()).toEqual({ Authorization: 'Bearer t0ken' });
  await clearSession();
  expect(await authHeaders()).toEqual({});
  // El mismo enlace no sirve dos veces, ni uno que la app no pidió.
  expect(await finishLogin('docash://auth?code=abc-_1')).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('distingue errores y enlaces ajenos', async () => {
  await beginLogin('');
  expect(await finishLogin('docash://add?kind=expense')).toBeNull();
  expect(await finishLogin('docash://auth?cloud=invite_required')).toBe('invite_required');
  expect(cloudErrorKey('invite_required')).toBe('cloud.error.invite_required');
  expect(cloudErrorKey('desconocido')).toBe('cloud.error.internal');
});

it('los textos están completos en los dos idiomas', () => {
  expect(Object.keys(cloudStrings.es)).toEqual(Object.keys(cloudStrings.en));
});

import { redactForAnalysis, redactSecrets } from '../../src/assistant/redact';

describe('censura de datos sensibles', () => {
  it.each([
    'mi contraseña es Hunter2024',
    'el pin 4821',
    'password: s3cretos',
    'tarjeta 4111 1111 1111 1111 vence pronto',
    'cuenta de ahorros 79912345678',
    'mi cédula 001-1234567-8',
    'soy V-12345678',
    'ssn 123-45-6789',
    'IBAN ES91 2100 0418 4502 0005 1332',
  ])('censura «%s» antes de guardar', text => {
    const clean = redactSecrets(text);
    expect(clean).toContain('[censurado]');
    expect(clean).not.toMatch(/Hunter2024|4821|s3cretos|4111|79912345678|1234567|12345678|45-6789|0418/);
  });

  it.each([
    'gasté 1,500.00 en comida',
    'cambia la clave del presupuesto',
    'cobro los días 15 y 30',
    'el pedido 1234567890123 llegó',
  ])('deja igual «%s»', text => expect(redactSecrets(text)).toBe(text));

  it('al analizar quita además contactos e importes', () => {
    const clean = redactForAnalysis('escríbeme a ana.perez@correo.com o al 809-555-1234, pagué RD$ 2,500 y 300 dólares');
    expect(clean).not.toMatch(/ana\.perez|555|2,500|300/);
  });
});

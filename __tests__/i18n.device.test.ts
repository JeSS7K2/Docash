const { deviceLocale } = jest.requireActual('../src/i18n/deviceLocale') as typeof import('../src/i18n/deviceLocale');

it('uses Spanish on Spanish devices and English everywhere else', () => {
  const format = jest.spyOn(Intl, 'DateTimeFormat');
  const on = (locale: string) => {
    format.mockReturnValue({ resolvedOptions: () => ({ locale }) } as unknown as Intl.DateTimeFormat);
    return deviceLocale();
  };
  expect(['es', 'es-DO', 'es-VE', 'en-US', 'pt-BR', 'est'].map(on)).toEqual(['es', 'es', 'es', 'en', 'en', 'en']);
  format.mockRestore();
});

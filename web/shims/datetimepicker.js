import React from 'react';

const pad = n => String(n).padStart(2, '0');
// En iPhone, enfocar al montar abre el calendario solo, con la hoja aún entrando,
// y descoloca la pantalla: allí se abre al tocar el campo.
const autoFocus = () => !document.documentElement.classList.contains('ios');
const toInput = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Selector de fecha del navegador. Conserva la hora del valor recibido. */
export default function DateTimePicker({ value, onChange, minimumDate, maximumDate }) {
  return (
    <input
      type="date"
      className="docash-date"
      autoFocus={autoFocus()}
      value={toInput(value)}
      min={minimumDate ? toInput(minimumDate) : undefined}
      max={maximumDate ? toInput(maximumDate) : undefined}
      onChange={event => {
        const [year, month, day] = event.target.value.split('-').map(Number);
        if (!year || !month || !day) { return; }
        const next = new Date(value);
        next.setFullYear(year, month - 1, day);
        onChange?.({ type: 'set', nativeEvent: { timestamp: next.getTime() } }, next);
      }}
    />
  );
}

export const DateTimePickerAndroid = { open() {}, dismiss() {} };

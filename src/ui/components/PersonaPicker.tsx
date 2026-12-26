import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { MAX_PERSONA_DESCRIPTION, MAX_PERSONA_NAME, PERSONA_DEFAULT_NAMES, PERSONA_PRESET_IDS } from '../../assistant/avatarCatalog';
import { PERSONA_PRESETS, type Persona, type PersonaPresetId } from '../../assistant/persona';
import { useTranslation, type TranslationKey } from '../../i18n';
import { usePalette, useThemedStyles } from '../../theme';
import PersonaAvatar from './PersonaAvatar';

interface Props {
  current: Persona | null;
  /** La IA está diseñando el avatar. */
  busy: boolean;
  onPreset: (id: PersonaPresetId, name: string) => void;
  onCustom: (name: string, description: string) => void;
  onCancel?: () => void;
}

export default function PersonaPicker({ current, busy, onPreset, onCustom, onCancel }: Props) {
  const { t } = useTranslation();
  const palette = usePalette();
  const styles = useThemedStyles(makeStyles);
  const [description, setDescription] = useState(current?.id === 'custom' ? current.description : '');
  const [customName, setCustomName] = useState(current?.id === 'custom' ? current.name : '');
  // Predefinida elegida, a falta de confirmar su nombre.
  const [preset, setPreset] = useState<{ id: PersonaPresetId; name: string }>();
  const ready = Boolean(customName.trim() && description.trim()) && !busy;
  const nameOf = (id: PersonaPresetId) => (current?.id === id ? current.name : PERSONA_DEFAULT_NAMES[id]);
  const action = (label: string, onPress: () => void, filled: boolean, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={[styles.button, filled && { backgroundColor: palette.primary }, disabled && styles.disabled]}>
      <Text style={{ color: filled ? palette.onAction : palette.ink }}>{label}</Text>
    </Pressable>
  );
  const nameInput = (value: string, onChange: (next: string) => void, placeholder: string) => (
    <TextInput accessibilityLabel={t('assistant.personaName')} placeholder={placeholder} placeholderTextColor={palette.muted}
      maxLength={MAX_PERSONA_NAME} value={value} onChangeText={onChange}
      style={[styles.nameInput, { color: palette.ink, borderColor: palette.outline }]} />
  );

  if (busy) {
    return <View style={styles.busy}>
      <PersonaAvatar spec={PERSONA_PRESETS.friendly} emotion="thinking" size={120} animate />
      <Text accessibilityLiveRegion="polite" style={{ color: palette.muted }}>{t('assistant.personaCreating')}</Text>
    </View>;
  }

  if (preset) {
    return <View style={styles.root}>
      <View style={styles.hero}>
        <PersonaAvatar spec={PERSONA_PRESETS[preset.id]} emotion="happy" size={140} animate />
        <Text style={{ color: palette.muted }}>{t(`assistant.persona.${preset.id}` as TranslationKey)} · {t(`assistant.personaTag.${preset.id}` as TranslationKey)}</Text>
      </View>
      <Text style={[styles.name, { color: palette.ink }]}>{t('assistant.personaName')}</Text>
      {nameInput(preset.name, name => setPreset({ ...preset, name }), PERSONA_DEFAULT_NAMES[preset.id])}
      {action(t('assistant.personaUse'), () => onPreset(preset.id, preset.name.trim() || PERSONA_DEFAULT_NAMES[preset.id]), true)}
      {action(t('common.back'), () => setPreset(undefined), false)}
    </View>;
  }

  return <View style={styles.root}>
    <Text accessibilityRole="header" style={[styles.title, { color: palette.ink }]}>{t('assistant.personaTitle')}</Text>
    <Text style={{ color: palette.muted }}>{t('assistant.personaDetail')}</Text>
    <View style={styles.grid}>
      {PERSONA_PRESET_IDS.map(id => <Pressable key={id} testID={`persona-${id}`} accessibilityRole="button"
        accessibilityState={{ selected: current?.id === id }} onPress={() => setPreset({ id, name: nameOf(id) })}
        style={[styles.card, { backgroundColor: palette.faint, borderColor: current?.id === id ? palette.primary : palette.faint }]}>
        <PersonaAvatar spec={PERSONA_PRESETS[id]} size={72} />
        <Text style={[styles.name, { color: palette.ink }]}>{nameOf(id)}</Text>
        <Text style={[styles.tagline, { color: palette.ink }]}>{t(`assistant.persona.${id}` as TranslationKey)}</Text>
        <Text style={[styles.tagline, { color: palette.muted }]}>{t(`assistant.personaTag.${id}` as TranslationKey)}</Text>
      </Pressable>)}
    </View>
    <Text accessibilityRole="header" style={[styles.name, styles.customTitle, { color: palette.ink }]}>{t('assistant.personaCustom')}</Text>
    {nameInput(customName, setCustomName, t('assistant.personaName'))}
    <TextInput accessibilityLabel={t('assistant.personaCustom')} placeholder={t('assistant.personaPlaceholder')} placeholderTextColor={palette.muted}
      multiline maxLength={MAX_PERSONA_DESCRIPTION} value={description} onChangeText={setDescription}
      style={[styles.input, { color: palette.ink, borderColor: palette.outline }]} />
    {action(t('assistant.personaCreate'), () => onCustom(customName.trim(), description.trim()), true, !ready)}
    {onCancel ? action(t('common.cancel'), onCancel, false) : null}
  </View>;
}

const makeStyles = () => ({
  root: { gap: 10 },
  busy: { alignItems: 'center' as const, gap: 16, paddingVertical: 48 },
  title: { fontSize: 20, fontWeight: '700' as const },
  grid: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, justifyContent: 'space-between' as const, rowGap: 10 },
  card: { width: '48.5%' as const, borderRadius: 16, borderWidth: 2, padding: 10, alignItems: 'center' as const, gap: 4 },
  name: { fontSize: 15, fontWeight: '700' as const },
  tagline: { fontSize: 12, lineHeight: 16, textAlign: 'center' as const },
  customTitle: { marginTop: 8 },
  hero: { alignItems: 'center' as const, gap: 12, paddingVertical: 16 },
  nameInput: { minHeight: 48, borderWidth: 1, borderRadius: 16, paddingHorizontal: 12 },
  input: { minHeight: 88, borderWidth: 1, borderRadius: 16, padding: 12, textAlignVertical: 'top' as const },
  button: { minHeight: 48, borderRadius: 14, alignItems: 'center' as const, justifyContent: 'center' as const },
  disabled: { opacity: 0.38 },
});

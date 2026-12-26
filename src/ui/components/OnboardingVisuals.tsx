/** Ilustraciones animadas de la presentación. Los importes son de ejemplo. */
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { PERSONA_DEFAULT_NAMES, PERSONA_PRESET_IDS } from '../../assistant/avatarCatalog';
import { PERSONA_PRESETS, type Emotion, type PersonaPresetId } from '../../assistant/persona';
import { useTranslation, type TranslationKey } from '../../i18n';
import { usePalette, type Palette } from '../../theme';
import AppLogo from '../AppLogo';
import { Icon, type FeatherName } from '../icons';
import PersonaAvatar from './PersonaAvatar';

const STAGE = 280;

/** Entra con un pequeño rebote tras `delay` ms. */
export function Appear({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: object }) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (!reduced) progress.value = withDelay(delay, withSpring(1, { damping: 11, stiffness: 130 }));
  }, [delay, progress, reduced]);
  const animated = useAnimatedStyle(() => ({
    opacity: Math.min(1, progress.value),
    transform: [{ translateY: (1 - progress.value) * 28 }, { scale: 0.8 + 0.2 * progress.value }],
  }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/** Flota sin parar. */
function Float({ delay = 0, distance = 8, children, style }: { delay?: number; distance?: number; children: React.ReactNode; style?: object }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (!reduced) y.value = withDelay(delay, withRepeat(withSequence(withTiming(-distance, { duration: 1400 }), withTiming(distance, { duration: 1400 })), -1, true));
  }, [delay, distance, reduced, y]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/** Escenario con dos manchas de color que respiran detrás. */
function Stage({ children }: { children: React.ReactNode }) {
  const palette = usePalette();
  const blob = (color: string, size: number) => ({ width: size, height: size, borderRadius: size / 2, backgroundColor: `${color}26` });
  return <View style={{ width: STAGE, height: STAGE, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Float distance={10} style={{ position: 'absolute', top: 6, left: 0 }}><View style={blob(palette.primary, 190)} /></Float>
    <Float distance={14} delay={500} style={{ position: 'absolute', bottom: 0, right: 0 }}><View style={blob(palette.income, 170)} /></Float>
    {children}
  </View>;
}

const card = (palette: Palette) => ({
  flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18,
  backgroundColor: palette.surface, shadowColor: '#000000', shadowOpacity: 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4,
});

function Badge({ icon, color }: { icon: FeatherName; color: string }) {
  const palette = usePalette();
  return <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: color }}>
    <Icon name={icon} color={palette.onAction} size={22} />
  </View>;
}

export function WelcomeVisual() {
  const palette = usePalette();
  const around: Array<[FeatherName, string, object]> = [
    ['TrendingUp', palette.income, { top: 24, left: 28 }],
    ['ShoppingBag', palette.expense, { top: 48, right: 20 }],
    ['Target', palette.primary, { bottom: 34, left: 34 }],
    ['PieChart', palette.transfer, { bottom: 20, right: 44 }],
  ];
  return <Stage>
    <Appear><Float distance={6}>
      <View style={{ width: 136, height: 136, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface, shadowColor: palette.primary, shadowOpacity: 0.35, shadowRadius: 28, shadowOffset: { width: 0, height: 10 }, elevation: 8 }}>
        <AppLogo size={96} testID="onboarding-logo" />
      </View>
    </Float></Appear>
    {around.map(([icon, color, position], index) => <Appear key={icon} delay={250 + index * 120} style={{ position: 'absolute', ...position }}>
      <Float delay={index * 260}><Badge icon={icon} color={color} /></Float>
    </Appear>)}
  </Stage>;
}

/** Tarjetas que van cayendo en su sitio. */
function Cards({ rows }: { rows: Array<{ icon: FeatherName; color: string; title: string; detail?: string }> }) {
  const palette = usePalette();
  return <Stage>
    <View style={{ width: 250, gap: 12 }}>
      {rows.map((row, index) => <Appear key={row.title} delay={150 + index * 350}>
        <Float delay={index * 300} distance={3}>
          <View style={card(palette)}>
            <Badge icon={row.icon} color={row.color} />
            <Text style={{ flex: 1, color: palette.ink, fontWeight: '600' }}>{row.title}</Text>
            {row.detail ? <Text style={{ color: row.color, fontWeight: '800' }}>{row.detail}</Text> : null}
          </View>
        </Float>
      </Appear>)}
    </View>
  </Stage>;
}

export function RecordVisual() {
  const { t } = useTranslation();
  const palette = usePalette();
  return <Cards rows={[
    { icon: 'Coffee', color: palette.expense, title: t('onboarding.sampleLunch'), detail: '−$12.50' },
    { icon: 'Navigation', color: palette.expense, title: t('onboarding.sampleTaxi'), detail: '−$8.00' },
    { icon: 'Briefcase', color: palette.income, title: t('onboarding.sampleSalary'), detail: '+$900' },
  ]} />;
}

function Bar({ height, delay, color }: { height: number; delay: number; color: string }) {
  const reduced = useReducedMotion();
  const value = useSharedValue(reduced ? height : 8);
  useEffect(() => {
    if (!reduced) value.value = withDelay(delay, withSpring(height, { damping: 10, stiffness: 90 }));
  }, [delay, height, reduced, value]);
  const animated = useAnimatedStyle(() => ({ height: value.value }));
  return <Animated.View style={[{ width: 26, borderRadius: 13, backgroundColor: color }, animated]} />;
}

export function PlanVisual() {
  const palette = usePalette();
  const bars = [70, 110, 84, 150, 120, 176];
  return <Stage>
    <View style={{ height: 190, flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
      {bars.map((height, index) => <Bar key={index} height={height} delay={150 + index * 110} color={index % 2 ? palette.primary : palette.income} />)}
    </View>
    <Appear delay={1000} style={{ position: 'absolute', top: 18, right: 14 }}><Float><Badge icon="Target" color={palette.expense} /></Float></Appear>
  </Stage>;
}

export function ControlVisual() {
  const { t } = useTranslation();
  const palette = usePalette();
  return <Cards rows={[
    { icon: 'Lock', color: palette.primary, title: t('onboarding.samplePin') },
    { icon: 'Save', color: palette.income, title: t('onboarding.sampleBackup') },
    { icon: 'Cloud', color: palette.transfer, title: t('onboarding.sampleSync') },
  ]} />;
}

/** Cambia cada `ms`; con movimiento reducido se queda en el primero. */
function useCycle(length: number, ms: number): number {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const timer = setInterval(() => setIndex(value => (value + 1) % length), ms);
    return () => clearInterval(timer);
  }, [length, ms, reduced]);
  return index;
}

const MOODS: Emotion[] = ['happy', 'surprised', 'neutral', 'thinking'];

function Sparkle({ delay, position, size }: { delay: number; position: object; size: number }) {
  const palette = usePalette();
  return <Appear delay={delay} style={{ position: 'absolute', ...position }}>
    <Float delay={delay} distance={5}><Icon name="Star" color={palette.primary} size={size} /></Float>
  </Appear>;
}

/** Los seis asistentes, que van apareciendo y cambiando de cara. */
export function PlusVisual() {
  const tick = useCycle(MOODS.length, 1500);
  const spots = [
    { top: 6, left: 92, size: 96 }, { top: 66, left: 0, size: 82 }, { top: 66, left: 198, size: 82 },
    { top: 164, left: 24, size: 86 }, { top: 164, left: 170, size: 86 }, { top: 112, left: 92, size: 96 },
  ];
  return <Stage>
    {PERSONA_PRESET_IDS.map((id, index) => {
      const { size, ...position } = spots[index];
      return <Appear key={id} delay={100 + index * 160} style={{ position: 'absolute', ...position }}>
        <Float delay={index * 230} distance={5}>
          <PersonaAvatar spec={PERSONA_PRESETS[id]} emotion={MOODS[(tick + index) % MOODS.length]} size={size} animate />
        </Float>
      </Appear>;
    })}
    <Sparkle delay={900} position={{ top: 16, left: 34 }} size={22} />
    <Sparkle delay={1100} position={{ top: 30, right: 34 }} size={16} />
    <Sparkle delay={1300} position={{ bottom: 4, left: 130 }} size={18} />
  </Stage>;
}

export function PersonaVisual() {
  const { t } = useTranslation();
  const palette = usePalette();
  const index = useCycle(PERSONA_PRESET_IDS.length, 1800);
  const id: PersonaPresetId = PERSONA_PRESET_IDS[index];
  return <Stage>
    <View style={{ alignItems: 'center', gap: 10 }}>
      <Appear key={id}><PersonaAvatar spec={PERSONA_PRESETS[id]} emotion="happy" size={150} animate /></Appear>
      <View style={[card(palette), { flexDirection: 'column', gap: 0, minWidth: 210 }]}>
        <Text style={{ color: palette.ink, fontWeight: '800', fontSize: 18 }}>{PERSONA_DEFAULT_NAMES[id]}</Text>
        <Text style={{ color: palette.muted }}>{t(`assistant.personaTag.${id}` as TranslationKey)}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {PERSONA_PRESET_IDS.map(item => <View key={item} style={{ borderRadius: 20, borderWidth: 2, borderColor: item === id ? palette.primary : 'transparent' }}>
          <PersonaAvatar spec={PERSONA_PRESETS[item]} size={32} />
        </View>)}
      </View>
    </View>
  </Stage>;
}

export function AskVisual() {
  const { t } = useTranslation();
  const palette = usePalette();
  const bubble = { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, maxWidth: 200 };
  return <Stage>
    <View style={{ width: 270, gap: 14 }}>
      <Appear delay={200} style={{ alignSelf: 'flex-end' }}>
        <View style={[bubble, { backgroundColor: palette.primary }]}><Text style={{ color: palette.onAction }}>{t('onboarding.sampleAsk')}</Text></View>
      </Appear>
      <Appear delay={900} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <PersonaAvatar spec={PERSONA_PRESETS.friendly} emotion="happy" size={60} animate />
        <View style={card(palette)}><Text style={{ color: palette.ink, maxWidth: 160 }}>{t('onboarding.sampleReply')}</Text></View>
      </Appear>
      <Appear delay={1600} style={{ alignSelf: 'center' }}>
        <View style={card(palette)}>
          <Icon name="CheckCircle" color={palette.income} size={22} />
          <Text style={{ color: palette.ink, fontWeight: '700' }}>{t('onboarding.sampleLunch')} · $12.50</Text>
        </View>
      </Appear>
    </View>
  </Stage>;
}

export function RemindVisual() {
  const { t } = useTranslation();
  const palette = usePalette();
  const note = (id: PersonaPresetId, text: string, delay: number, emotion: Emotion) => <Appear delay={delay}>
    <Float delay={delay} distance={4}>
      <View style={card(palette)}>
        <PersonaAvatar spec={PERSONA_PRESETS[id]} emotion={emotion} size={52} animate />
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.ink, fontWeight: '800' }}>{PERSONA_DEFAULT_NAMES[id]}</Text>
          <Text style={{ color: palette.muted }}>{text}</Text>
        </View>
      </View>
    </Float>
  </Appear>;
  return <Stage>
    <View style={{ width: 270, gap: 14 }}>
      <Appear style={{ alignSelf: 'center' }}><Float distance={6}><Badge icon="Bell" color={palette.primary} /></Float></Appear>
      {note('friendly', t('onboarding.sampleReminder'), 400, 'happy')}
      {note('coach', t('onboarding.sampleTip'), 1100, 'surprised')}
    </View>
  </Stage>;
}

import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Q, type Database } from '@nozbe/watermelondb';
import type Account from '../../db/models/Account';
import { exportData, importData } from '../../db/backup';
import { getOrCreateStreakSettings } from '../../db/streaks';
import { clearPin } from '../../security/pin';
import {
  disableBiometric,
  enableBiometric,
  isBiometricAvailable,
} from '../../security/biometrics';
import { useTranslation, type TranslationKey } from '../../i18n';
import { cloudErrorKey, useCloudText } from '../../i18n/cloud';
import { useSettingsText } from '../../i18n/screens/settings';
import { useCloud } from '../../cloud/useCloud';
import { CLOUD_ENABLED } from '../../config/cloud';
import { PICKS_FILES, pickBackupFile, saveBackupFile } from '../../services/backupFile';
import { playSound } from '../../services/sound';
import {
  decryptBackup,
  encryptBackup,
  isEncryptedBackup,
  MIN_PASSPHRASE_LENGTH,
} from '../../services/backupEncryption';
import { useSettings, type Currency, type Locale, type ThemePreference } from '../../state/useSettings';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { Icon, MaterialIcon, type FeatherName, type MaterialIconName } from '../icons';
import { useToast } from '../Toast';
import AccountsSheet from './AccountsSheet';
import useCloudSettings from './CloudSettings';
import InstallHint from './InstallHint';
import { Body, Button, Card, Field, Footer, Row, SectionLabel, Segmented } from './kit';
import usePinForm, { type PinMode } from './PinForm';
import ReportSheet from './ReportSheet';
import SheetScaffold from './SheetScaffold';
import GlyphIcon from './SettingsSheet.icons';
import { Group, IconTile } from './SettingsSheet.parts';
import { makeStyles } from './SettingsSheet.styles';
import Toggle from './Toggle';

interface SettingsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  db: Database;
  onOpenNotifications: () => void;
  onOpenStreakSettings?: () => void;
  presentation?: 'sheet' | 'page';
}

type SettingsPage = 'main' | 'name' | 'appearance' | 'currency' | 'privacy' | 'backup' | 'export' | 'import' | 'accounts' | 'cloud';

/** Referencia estable: el informe vuelve a consultar cuando cambia la lista. */
const ALL_ACCOUNTS: string[] = [];
const THEMES: ThemePreference[] = ['light', 'dark', 'system'];
const LOCALES: Locale[] = ['en', 'es'];
const CURRENCIES: Currency[] = ['USD', 'EUR'];

interface MenuItem {
  /** Android: icono de trazo. */
  icon: React.ReactNode;
  /** iPhone: color del cuadro del icono. */
  color: string;
  title: string;
  detail?: string;
  value?: string;
  chevron?: FeatherName;
  toggle?: { testID: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void };
  testID?: string;
  onPress?: () => void;
}

export default function SettingsSheet({
  isOpen,
  onClose,
  db,
  onOpenNotifications,
  onOpenStreakSettings,
  presentation = 'sheet',
}: SettingsSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const palette = usePalette();
  const { t } = useTranslation();
  const text = useSettingsText();
  const { showError, showToast } = useToast();
  const s = useSettings();
  const cloudText = useCloudText();
  const cloudEmail = useCloud(state => state.email);
  const cloudError = useCloud(state => state.error);
  const cloudOther = useCloud(state => state.otherAccount);
  const cloud = useCloudSettings(db);
  const [importText, setImportText] = useState<string | null>(null);
  const [importName, setImportName] = useState('');
  const [importPass, setImportPass] = useState('');
  const [exportPass, setExportPass] = useState<string | null>(null);
  const [exportPassConfirm, setExportPassConfirm] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [pinMode, setPinMode] = useState<PinMode | null>(null);
  const [page, setPage] = useState<SettingsPage>('main');
  /** Desde dónde se abrió exportar o importar. */
  const [dataOrigin, setDataOrigin] = useState<'main' | 'backup'>('backup');
  const [csvOpen, setCsvOpen] = useState(false);
  const [accountNames, setAccountNames] = useState<string[]>([]);
  const [streak, setStreak] = useState<{ enabled: boolean; time: string | null } | null>(null);

  useEffect(() => {
    if (isOpen) {
      isBiometricAvailable().then(setBioAvailable);
      setPage('main');
      setPinMode(null);
    }
    setCsvOpen(false);
  }, [isOpen]);

  const hasStreakRow = Boolean(onOpenStreakSettings);
  useEffect(() => {
    if (!isOpen || page !== 'main') {
      return;
    }
    let cancelled = false;
    db.get<Account>('accounts').query(Q.where('is_archived', false)).fetch()
      .then(rows => { if (!cancelled) { setAccountNames(rows.map(row => row.name)); } })
      .catch(error => showError(error));
    if (hasStreakRow) {
      getOrCreateStreakSettings(db)
        .then(next => {
          if (!cancelled) {
            setStreak({
              enabled: next.enabled,
              time: next.reminderEnabled ? next.reminderLocalTime ?? '20:00' : null,
            });
          }
        })
        .catch(error => showError(error, 'errors.streakLoad'));
    }
    return () => { cancelled = true; };
  }, [db, isOpen, page, hasStreakRow, showError]);

  useEffect(() => {
    if (!isOpen || page !== 'export') {
      setExportPass(null);
      setExportPassConfirm(null);
    }
    if (!isOpen || page !== 'import') {
      setImportPass('');
      setImportText(null);
      setImportName('');
    }
  }, [isOpen, page]);

  const onPinSuccess = () => {
    if (pinMode === 'remove') {
      clearPin();
      disableBiometric();
      s.setSecurityEnabled(false);
      s.setBiometricEnabled(false);
    } else {
      s.setSecurityEnabled(true);
    }
    setPinMode(null);
  };
  const pin = usePinForm({ mode: pinMode, onCancel: () => setPinMode(null), onSuccess: onPinSuccess });
  const onToggleLock = (value: boolean) => setPinMode(value ? 'set' : 'remove');

  const onToggleBiometric = async (value: boolean) => {
    try {
      if (value) {
        await enableBiometric();
        s.setBiometricEnabled(true);
      } else {
        await disableBiometric();
        s.setBiometricEnabled(false);
      }
    } catch (error) {
      showError(error, 'errors.biometric');
    }
  };

  const openExport = (origin: 'main' | 'backup') => {
    setDataOrigin(origin);
    setExportPass('');
    setExportPassConfirm('');
    setPage('export');
  };
  const openImport = (origin: 'main' | 'backup') => {
    setDataOrigin(origin);
    setImportText('');
    setImportPass('');
    setPage('import');
  };

  const backupErrorKey = (error: unknown): TranslationKey => {
    const message = error instanceof Error ? error.message : String(error ?? '');
    if (/weak/i.test(message)) { return 'errors.backupWeakPass'; }
    if (/required/i.test(message)) { return 'errors.backupPassRequired'; }
    if (/mismatch/i.test(message)) { return 'errors.backupPassMismatch'; }
    if (/wrong passphrase|corrupted/i.test(message)) { return 'errors.backupDecrypt'; }
    return 'errors.backupImport';
  };

  // D-09: se autentica (descifra) antes de tocar la BD; importData valida
  // todo antes de escribir.
  const onImport = async () => {
    if (importText === null) {
      return;
    }
    try {
      setBackupBusy(true);
      let json = importText;
      if (isEncryptedBackup(importText)) {
        if (!importPass) {
          throw new Error('Encrypted backup passphrase required');
        }
        json = await decryptBackup(importText, importPass);
      }
      const counts = await importData(db, json);
      setImportText(null);
      setImportPass('');
      setPage(dataOrigin);
      playSound('success');
      showToast(`${t('settings.importDone')}: ${counts.transactions}`, 'success');
    } catch (error) {
      playSound('error');
      showError(error, backupErrorKey(error));
    } finally {
      setBackupBusy(false);
    }
  };

  const onPickFile = async () => {
    try {
      const file = await pickBackupFile();
      if (file) {
        setImportText(file.content);
        setImportName(file.name);
      }
    } catch (error) {
      showError(error, 'errors.backupImport');
    }
  };

  // D-09: exportación siempre cifrada con frase confirmada. La frase nunca se
  // registra ni viaja junto al backup más allá del Share del usuario.
  const onExportEncrypted = async () => {
    const pass = exportPass ?? '';
    const confirm = exportPassConfirm ?? '';
    if (pass.length < MIN_PASSPHRASE_LENGTH) {
      showError(new Error('Passphrase too weak'), 'errors.backupWeakPass');
      return;
    }
    if (pass !== confirm) {
      showError(new Error('Passphrase mismatch'), 'errors.backupPassMismatch');
      return;
    }
    try {
      setBackupBusy(true);
      const json = await exportData(db);
      const encrypted = await encryptBackup(json, pass);
      setExportPass(null);
      setExportPassConfirm(null);
      setPage(dataOrigin);
      await saveBackupFile(encrypted);
      playSound('success');
    } catch (error) {
      showError(error, 'errors.backupExport');
    } finally {
      setBackupBusy(false);
    }
  };

  const reminderCount = [s.reminderEnabled, s.notifyRecurring, s.notifyBudget, s.notifyGoal, s.notifySummary, s.notifyInactive]
    .filter(Boolean).length;
  const accountsSummary = accountNames.length > 1 ? text('accountsCount', { count: accountNames.length }) : accountNames[0];
  const themeName = s.theme === 'system' ? text('themeSystem') : t(`settings.theme.${s.theme}` as TranslationKey);
  const localeName = s.locale === 'es' ? 'Español' : 'English';
  const cloudProblem = cloudOther ? cloudText('cloud.otherTitle') : cloudError ? cloudText(cloudErrorKey(cloudError)) : null;
  const biometricsShown = Platform.OS !== 'web';
  const dataNote = cloudEmail ? cloudText('cloud.homeBody')
    : text(IOS ? 'dataNoteIphone' : Platform.OS === 'android' ? 'dataNotePhone' : 'dataNoteDevice');

  const material = (name: MaterialIconName) => <MaterialIcon name={name} color={palette.muted} size={24} />;
  const feather = (name: FeatherName) => <Icon name={name} color={palette.muted} size={23} />;
  const glyph = (name: React.ComponentProps<typeof GlyphIcon>['name']) => <GlyphIcon name={name} color={palette.muted} />;
  const white = (name: FeatherName) => <Icon name={name} color="#FFFFFF" size={18} />;

  const menuRow = (item: MenuItem, index: number) => {
    const content = (
      <>
        <View style={styles.copy}>
          <Text style={[styles.title, IOS && !item.color && styles.link]}>{item.title}</Text>
          {!IOS && item.detail ? <Text style={styles.detail}>{item.detail}</Text> : null}
        </View>
        {IOS && item.value ? <Text style={styles.value} numberOfLines={1}>{item.value}</Text> : null}
        {IOS && item.chevron ? <Icon name={item.chevron} color={palette.muted} size={16} /> : null}
      </>
    );
    const label = [item.title, IOS ? item.value : item.detail].filter(Boolean).join(', ');
    return (
      <View key={item.title} style={styles.row}>
        {IOS ? (item.color ? <View style={[styles.tile, { backgroundColor: item.color }]}>{item.icon}</View> : null) : item.icon}
        <View style={[styles.main, index > 0 && styles.mainLine, styles.end]}>
          {item.onPress ? (
            <Pressable testID={item.testID} accessibilityRole="button" accessibilityLabel={label} style={styles.press} onPress={item.onPress}>
              {content}
            </Pressable>
          ) : <View testID={item.testID} style={styles.press}>{content}</View>}
          {item.toggle ? (
            <Toggle testID={item.toggle.testID} value={item.toggle.value} disabled={item.toggle.disabled} onValueChange={item.toggle.onChange} />
          ) : null}
        </View>
      </View>
    );
  };
  const section = (title: string | null, items: (MenuItem | null | false)[], note?: string) => (
    <View style={styles.group}>
      {title ? <View style={styles.header}><Text accessibilityRole="header" style={styles.headerText}>{title}</Text></View> : null}
      <View style={styles.cell}>{items.filter((item): item is MenuItem => Boolean(item)).map(menuRow)}</View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );

  const caret: FeatherName = 'ChevronRight';
  const nameItem: MenuItem = {
    icon: IOS ? white('User') : feather('User'), color: '#0D62D0',
    title: text('name'), detail: s.userName || text('optional'), value: s.userName || text('optional'), chevron: caret,
    testID: 'settings-name-row', onPress: () => setPage('name'),
  };
  const accountsItem: MenuItem = {
    icon: IOS ? white('CreditCard') : material('account_balance_wallet'), color: '#0D62D0',
    title: t('accounts.title'), detail: accountsSummary, value: accountsSummary, chevron: caret,
    testID: 'settings-accounts', onPress: () => setPage('accounts'),
  };
  const currencyItem: MenuItem = {
    icon: IOS ? white('DollarSign') : material('payments'), color: '#1B7534',
    title: text('currency'), detail: `${text(`currency.${s.currency}`)} (${s.currency})`, value: s.currency, chevron: 'ChevronsDown',
    testID: 'settings-currency', onPress: () => setPage('currency'),
  };
  const appearance = () => setPage('appearance');
  const appearanceItems: MenuItem[] = IOS ? [
    {
      icon: white('Sun'), color: '#5F5F66', title: text('appearance'),
      value: s.theme === 'system' ? text('automatic') : themeName, chevron: 'ChevronsDown',
      testID: 'settings-appearance', onPress: appearance,
    },
    { icon: white('Globe'), color: '#0D62D0', title: text('language'), value: localeName, chevron: caret, testID: 'settings-language', onPress: appearance },
  ] : [{
    icon: glyph('palette'), color: '#5F5F66', title: text('themeAndLanguage'),
    detail: `${themeName}, ${localeName.toLowerCase()}`, testID: 'settings-appearance', onPress: appearance,
  }];
  const soundItem: MenuItem = {
    icon: IOS ? white('Volume2') : feather('Volume2'), color: '#C62828',
    title: text('sounds'), detail: text('soundsDetail'),
    toggle: { testID: 'settings-sound-toggle', value: s.soundEnabled, onChange: s.setSoundEnabled },
  };
  const general = IOS
    ? [accountsItem, currencyItem, ...appearanceItems, soundItem, nameItem]
    : [nameItem, accountsItem, currencyItem, ...appearanceItems, soundItem];

  const streakTime = !streak ? undefined : !streak.enabled ? text('off') : streak.time;
  const alerts: (MenuItem | null)[] = [
    {
      icon: IOS ? white('Bell') : feather('Bell'), color: '#C62828',
      title: text('reminders'), detail: text('activeCount', { count: reminderCount }), value: text('activeCount', { count: reminderCount }),
      chevron: caret, testID: 'settings-notifications', onPress: onOpenNotifications,
    },
    onOpenStreakSettings ? {
      icon: IOS ? white('CheckCircle') : glyph('calendarCheck'), color: '#8A5000',
      title: t('streak.settings'),
      detail: streak?.enabled && streak.time ? text('everyDayAt', { time: streak.time }) : streak ? text(streak.enabled ? 'on' : 'off') : undefined,
      value: streakTime ?? (streak ? text('on') : undefined),
      chevron: caret, testID: 'settings-streaks', onPress: onOpenStreakSettings,
    } : null,
  ];

  const cloudItem: MenuItem | null = CLOUD_ENABLED ? {
    icon: IOS ? white('UploadCloud') : feather('UploadCloud'), color: '#1B7534',
    title: cloudText('cloud.title'),
    detail: cloudProblem ?? (cloudEmail ? cloudText('cloud.summaryOn', { email: cloudEmail }) : text('syncOff')),
    value: cloudProblem ? text('review') : text(cloudEmail ? 'yes' : 'no'), chevron: caret,
    testID: 'settings-cloud', onPress: () => setPage('cloud'),
  } : null;

  const securityItems: (MenuItem | null)[] = IOS ? [
    biometricsShown ? {
      icon: <GlyphIcon name="faceId" color="#FFFFFF" size={20} />, color: '#1B7534', title: text('faceId'),
      toggle: { testID: 'settings-biometric-toggle', value: s.biometricEnabled, disabled: !s.securityEnabled || !bioAvailable, onChange: onToggleBiometric },
    } : null,
    {
      icon: white('Lock'), color: '#5F5F66', title: text('code'), value: text(s.securityEnabled ? 'codeOn' : 'codeOff'), chevron: caret,
      testID: 'settings-security', onPress: () => setPage('privacy'),
    },
    cloudItem,
  ] : [
    {
      icon: feather('Lock'), color: '#5F5F66', title: text(biometricsShown ? 'pinAndBiometrics' : 'pinLock'), detail: text('askedOnOpen'),
      toggle: { testID: 'settings-lock-toggle', value: s.securityEnabled, onChange: onToggleLock },
      testID: 'settings-security', onPress: () => setPage('privacy'),
    },
    cloudItem,
    {
      icon: feather('UploadCloud'), color: '#1B7534', title: text('backupTitle'),
      detail: text('backupDetail'), testID: 'settings-backup', onPress: () => setPage('backup'),
    },
    { icon: glyph('history'), color: '#1B7534', title: text('restore'), detail: text('restoreDetail'), testID: 'settings-restore', onPress: () => openImport('main') },
    { icon: feather('Grid'), color: '#1B7534', title: text('csv'), detail: text('csvDetail'), testID: 'settings-csv', onPress: () => setCsvOpen(true) },
  ];
  /** iPhone: acciones de datos como enlaces, sin icono. */
  const dataLinks: MenuItem[] = [
    { icon: null, color: '', title: text('saveToFiles'), testID: 'settings-backup', onPress: () => openExport('main') },
    { icon: null, color: '', title: text('restoreCopy'), testID: 'settings-restore', onPress: () => openImport('main') },
    { icon: null, color: '', title: text('csv'), testID: 'settings-csv', onPress: () => setCsvOpen(true) },
  ];

  const pageTitles: Record<SettingsPage, string> = {
    main: t('settings.title'),
    name: text('name'),
    appearance: text('appearance'),
    currency: text('currency'),
    privacy: text('security'),
    backup: text('backupTitle'),
    export: text('exportTitle'),
    import: text('importTitle'),
    accounts: t('accounts.title'),
    cloud: cloudText('cloud.title'),
  };
  const pinTitle = pinMode === 'set' ? text('createPin') : pinMode === 'remove' ? t('security.removeLock') : t('security.changePin');
  const back = () => {
    if (pinMode) {
      setPinMode(null);
    } else if (page === 'main') {
      onClose();
    } else {
      setPage(page === 'export' || page === 'import' ? dataOrigin : 'main');
    }
  };

  const footer = pinMode ? pin.footer
    : page === 'cloud' ? cloud.footer
      : page === 'export' ? (
        <Footer>
          <Button testID="settings-export-confirm" label={text('download')} disabled={backupBusy} onPress={() => { void onExportEncrypted(); }} />
          <Button kind="text" label={t('common.cancel')} onPress={() => setPage(dataOrigin)} />
        </Footer>
      ) : page === 'import' ? (
        <Footer>
          <Button testID="settings-import-confirm" label={t('settings.import')} disabled={backupBusy} onPress={() => { void onImport(); }} />
          <Button kind="text" label={t('common.cancel')} onPress={() => setPage(dataOrigin)} />
        </Footer>
      ) : undefined;

  const tileIcon = (node: React.ReactNode) => <IconTile>{node}</IconTile>;

  const renderPage = () => {
    if (pinMode) {
      return pin.body;
    }
    switch (page) {
      case 'main':
        return (
          <View style={styles.menu}>
            {section(text('general'), general)}
            {section(text('alerts'), alerts)}
            {IOS ? (
              <>
                {section(text('security'), securityItems, text(biometricsShown ? 'lockNoteFace' : 'lockNote'))}
                {section(text('yourData'), dataLinks, dataNote)}
              </>
            ) : (
              <>
                {section(text('securityData'), securityItems)}
                <Text style={styles.note}>{dataNote}</Text>
              </>
            )}
            <InstallHint />
          </View>
        );
      case 'name':
        return (
          <Body style={styles.body}>
            <Field testID="settings-name" label={text('name')} value={s.userName} onChangeText={s.setUserName} placeholder={text('optional')} maxLength={40} />
          </Body>
        );
      case 'appearance':
        return (
          <Body style={styles.body}>
            <SectionLabel>{t('settings.theme')}</SectionLabel>
            <Segmented testIDPrefix="theme" value={s.theme} onChange={s.setTheme}
              options={THEMES.map(id => ({ id, label: t(`settings.theme.${id}` as TranslationKey) }))} />
            <SectionLabel>{t('settings.language')}</SectionLabel>
            <Segmented testIDPrefix="locale" value={s.locale} onChange={s.setLocale}
              options={LOCALES.map(id => ({ id, label: id === 'en' ? 'English' : 'Español' }))} />
            <SectionLabel>{text('sounds')}</SectionLabel>
            <Group>
              <Row title={text('soundEffects')} trailing={<Toggle testID="sound-toggle" value={s.soundEnabled} onValueChange={s.setSoundEnabled} />} />
              <Row title={t('settings.soundKeypad')}
                trailing={<Toggle testID="sound-keypad-toggle" value={s.soundKeypad} disabled={!s.soundEnabled} onValueChange={s.setSoundKeypad} />} />
            </Group>
          </Body>
        );
      case 'currency':
        return (
          <Body style={styles.body}>
            <Text style={styles.hint}>{t('settings.currencySummary')}</Text>
            <Group>
              {CURRENCIES.map(code => (
                <Pressable key={code} testID={`currency-${code}`} accessibilityRole="button"
                  accessibilityLabel={`${text(`currency.${code}`)}, ${code}`}
                  accessibilityState={{ selected: s.currency === code }}
                  onPress={() => s.setCurrency(code)}>
                  <Row title={text(`currency.${code}`)} detail={code}
                    leading={tileIcon(<MaterialIcon name="attach_money" color={palette.ink} size={20} />)}
                    trailing={s.currency === code ? <MaterialIcon name="check" color={palette.primary} size={20} /> : null} />
                </Pressable>
              ))}
            </Group>
          </Body>
        );
      case 'privacy': {
        const chevron = <MaterialIcon name="chevron_right" color={palette.muted} size={18} />;
        return (
          <Body style={styles.body}>
            <Group>
              <Row title={text('pinLock')} detail={text('askedOnOpen')}
                leading={tileIcon(<Icon name="Lock" color={palette.ink} size={20} />)}
                trailing={<Toggle testID="pin-toggle" value={s.securityEnabled} onValueChange={onToggleLock} />} />
              {biometricsShown ? (
                <Row title={t('security.biometrics')}
                  leading={tileIcon(<GlyphIcon name="fingerprint" color={palette.ink} size={20} />)}
                  trailing={<Toggle testID="biometric-toggle" value={s.biometricEnabled} disabled={!s.securityEnabled || !bioAvailable} onValueChange={onToggleBiometric} />} />
              ) : null}
              {biometricsShown ? (
                <Row title={text('widgetBalance')} detail={text('widgetBalanceDetail')}
                  leading={tileIcon(<MaterialIcon name="payments" color={palette.ink} size={20} />)}
                  trailing={<Toggle testID="widget-balance-toggle" value={s.widgetShowBalance && !s.securityEnabled}
                    disabled={s.securityEnabled} onValueChange={s.setWidgetShowBalance} />} />
              ) : null}
            </Group>
            {s.securityEnabled ? (
              <Group>
                <Row testID="open-change-pin" title={t('security.changePin')} onPress={() => setPinMode('change')}
                  leading={tileIcon(<Icon name="Edit2" color={palette.ink} size={20} />)} trailing={chevron} />
                <Row testID="open-remove-pin" title={t('security.removeLock')} onPress={() => setPinMode('remove')}
                  leading={tileIcon(<MaterialIcon name="close" color={palette.ink} size={20} />)} trailing={chevron} />
              </Group>
            ) : null}
          </Body>
        );
      }
      case 'backup':
        return (
          <Body style={styles.body}>
            <Card>
              <Text style={styles.calloutTitle}>{pageTitles.backup}</Text>
              <Text style={styles.calloutBody}>{text('backupCallout')}</Text>
            </Card>
            <Button testID="settings-export" label={t('settings.exportEncrypted')} onPress={() => openExport('backup')} />
            <Button testID="settings-import" kind="outline" label={t('settings.import')} onPress={() => openImport('backup')} />
          </Body>
        );
      case 'export':
        return (
          <Body style={styles.body}>
            <Card>
              <Text style={styles.calloutTitle}>{t('settings.exportWarningTitle')}</Text>
              <Text style={styles.calloutBody}>{t('settings.exportWarningBody')}</Text>
            </Card>
            <Text style={styles.hint}>{t('settings.exportPassHint')}</Text>
            <Field testID="settings-export-pass" label={text('passphrase')} value={exportPass ?? ''} onChangeText={setExportPass}
              secureTextEntry autoCapitalize="none" autoCorrect={false} />
            <Field testID="settings-export-pass-confirm" label={text('repeatPassphrase')} value={exportPassConfirm ?? ''}
              onChangeText={setExportPassConfirm} placeholder={text('confirmPassphrase')}
              secureTextEntry autoCapitalize="none" autoCorrect={false} />
          </Body>
        );
      case 'import':
        return (
          <Body style={styles.body}>
            <Text style={styles.hint}>{text(PICKS_FILES ? 'importHint' : 'importHintPaste')}</Text>
            {PICKS_FILES ? (
              <Button testID="settings-import-file" kind="soft" onPress={() => { void onPickFile(); }}
                label={importName ? cloudText('cloud.pickedFile', { name: importName }) : cloudText('cloud.pickFile')} />
            ) : null}
            {importName ? null : (
              <Field testID="settings-import-text" multiline style={styles.paste} value={importText ?? ''}
                onChangeText={setImportText} placeholder={t('settings.importPaste')} />
            )}
            <Field testID="settings-import-pass" label={text('passOnlyEncrypted')} value={importPass} onChangeText={setImportPass}
              placeholder={text('passShort')} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          </Body>
        );
      case 'accounts':
        return <AccountsSheet db={db} />;
      case 'cloud':
        return cloud.body;
    }
  };

  return (
    <>
      <SheetScaffold
        isOpen={isOpen}
        onClose={back}
        title={pinMode ? pinTitle : pageTitles[page]}
        accent={palette.primary}
        accentSoft={palette.primarySoft}
        closeTestID="settings-close"
        contentKey={pinMode ? `pin-${pinMode}` : page}
        pageHeaderMode={pinMode ? 'close' : 'back'}
        footer={footer}
        presentation={presentation}>
        {renderPage()}
      </SheetScaffold>
      {isOpen && csvOpen ? <ReportSheet db={db} visible accountIds={ALL_ACCOUNTS} onClose={() => setCsvOpen(false)} /> : null}
    </>
  );
}

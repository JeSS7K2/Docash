import React, { useEffect, useState } from 'react';
import { Platform, TextInput } from 'react-native';
import { Box, Pressable, Text } from '@gluestack-ui/themed';
import type { Database } from '@nozbe/watermelondb';
import { exportData, importData } from '../../db/backup';
import { clearPin } from '../../security/pin';
import {
  disableBiometric,
  enableBiometric,
  isBiometricAvailable,
} from '../../security/biometrics';
import { useTranslation, type TranslationKey } from '../../i18n';
import { cloudErrorKey, useCloudText } from '../../i18n/cloud';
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
import {
  useSettings,
  type Currency,
  type Locale,
  type ThemePreference,
} from '../../state/useSettings';
import { IOS, usePalette, useThemedStyles } from '../../theme';
import { Icon, type FeatherName } from '../icons';
import InstallHint from './InstallHint';
import ListGroup from './ListGroup';
import PinForm, { type PinMode } from './PinForm';
import SheetScaffold from './SheetScaffold';
import { makeStyles } from './SettingsSheet.styles';
import AccountsSheet from './AccountsSheet';
import CloudSettings from './CloudSettings';
import Toggle from './Toggle';
import { useToast } from '../Toast';

interface SettingsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  db: Database;
  onOpenNotifications: () => void;
  onOpenStreakSettings?: () => void;
  presentation?: 'sheet' | 'page';
}

type SettingsPage = 'main' | 'appearance' | 'currency' | 'privacy' | 'backup' | 'export' | 'import' | 'accounts' | 'cloud';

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
  const { showError, showToast } = useToast();
  const s = useSettings();
  const cloudText = useCloudText();
  const cloudEmail = useCloud(state => state.email);
  const cloudError = useCloud(state => state.error);
  const cloudOther = useCloud(state => state.otherAccount);
  const [importText, setImportText] = useState<string | null>(null);
  const [importName, setImportName] = useState('');
  const [importPass, setImportPass] = useState('');
  const [exportPass, setExportPass] = useState<string | null>(null);
  const [exportPassConfirm, setExportPassConfirm] = useState<string | null>(null);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [pinMode, setPinMode] = useState<PinMode | null>(null);
  const [page, setPage] = useState<SettingsPage>('main');

  useEffect(() => {
    if (isOpen) {
      isBiometricAvailable().then(setBioAvailable);
      setPage('main');
    }
  }, [isOpen]);

  const onToggleSecurity = (value: boolean) => {
    setPinMode(value ? 'set' : 'remove');
  };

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

  const [backupBusy, setBackupBusy] = useState(false);
  React.useEffect(() => {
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
      setPage('backup');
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
      setPage('backup');
      await saveBackupFile(encrypted);
      playSound('success');
    } catch (error) {
      showError(error, 'errors.backupExport');
    } finally {
      setBackupBusy(false);
    }
  };

  const themes: ThemePreference[] = ['light', 'dark', 'system'];
  const locales: Locale[] = ['en', 'es'];
  const currencies: Currency[] = ['USD', 'EUR'];
  const pageTitle =
    page === 'main' ? t('settings.title')
      : page === 'appearance' ? t('settings.appearance')
        : page === 'currency' ? t('settings.currency')
          : page === 'privacy' ? t('security.title')
            : page === 'backup' ? t('settings.backup')
              : page === 'export' ? t('settings.exportEncrypted')
              : page === 'cloud' ? cloudText('cloud.title')
              : page === 'accounts' ? t('accounts.title')
              : t('settings.import');
  const back = page === 'main' ? onClose : () => setPage('main');

  // iPhone: icono en cuadro de color, como en los Ajustes del sistema.
  const rowIcon = (name: FeatherName, color: string) => IOS ? (
    <Box style={[styles.rowIcon, { backgroundColor: color }]}><Icon name={name} color="#FFFFFF" size={18} /></Box>
  ) : null;

  return (
    <SheetScaffold
      isOpen={isOpen}
      onClose={back}
      title={pageTitle}
      accent={palette.primary}
      accentSoft={palette.primarySoft}
      closeTestID="settings-close"
      contentKey={page}
      presentation={presentation}>
      {page === 'main' ? (
        <Box style={styles.body}>
          <InstallHint />
          <Box style={styles.callout}>
            <Text style={styles.calloutTitle}>{cloudEmail ? cloudText('cloud.homeTitle') : t('settings.deviceOnly')}</Text>
            <Text style={styles.calloutBody}>{cloudEmail ? cloudText('cloud.homeBody') : t('settings.deviceOnlyBody')}</Text>
          </Box>
          <Text style={styles.section}>{t('settings.personalization')}</Text>
          <ListGroup>
          <Pressable style={styles.linkCard} onPress={() => setPage('appearance')}>
            {rowIcon('Sun', '#636366')}
            <Box style={styles.linkCopy}>
              <Text style={styles.linkTitle}>{t('settings.appearance')}</Text>
              <Text style={styles.linkBody}>{t('settings.appearanceSummary')}</Text>
            </Box>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
          <Pressable style={styles.linkCard} onPress={() => setPage('currency')}>
            {rowIcon('DollarSign', '#1B7534')}
            <Box style={styles.linkCopy}>
              <Text style={styles.linkTitle}>{t('settings.currency')}</Text>
              <Text style={styles.linkBody}>{t('settings.currencySummary')}</Text>
            </Box>
            <Text style={styles.linkValue}>{s.currency} ›</Text>
          </Pressable>
          </ListGroup>
          <Box style={styles.nameCard}>
            <Text style={styles.linkTitle}>{t('settings.name')}</Text>
            <Text style={styles.linkBody}>{t('settings.nameSummary')}</Text>
            <TextInput
              testID="settings-name"
              style={styles.input}
              value={s.userName}
              onChangeText={s.setUserName}
              placeholder={t('settings.name')}
              placeholderTextColor={palette.muted}
              maxLength={40}
            />
          </Box>

          <Text style={styles.section}>{t('settings.privacyData')}</Text>
          <ListGroup>
          <Pressable style={styles.linkCard} accessibilityRole="button" onPress={() => setPage('accounts')}>
            {rowIcon('CreditCard', '#0D62D0')}
            <Box style={styles.linkCopy}>
              <Text style={styles.linkTitle}>{t('accounts.title')}</Text>
              <Text style={styles.linkBody}>{t('accounts.description')}</Text>
            </Box>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
          <Pressable style={styles.linkCard} onPress={() => setPage('privacy')}>
            {rowIcon('Lock', '#636366')}
            <Box style={styles.linkCopy}>
              <Text style={styles.linkTitle}>{t('security.title')}</Text>
              <Text style={styles.linkBody}>{t('settings.securitySummary')}</Text>
            </Box>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
          <Pressable style={styles.linkCard} onPress={onOpenNotifications}>
            {rowIcon('Bell', '#C62828')}
            <Box style={styles.linkCopy}>
              <Text style={styles.linkTitle}>{t('notif.title')}</Text>
              <Text style={styles.linkBody}>{t('settings.notificationsSummary')}</Text>
            </Box>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
          {onOpenStreakSettings ? (
            <Pressable style={styles.linkCard} onPress={onOpenStreakSettings}>
              {rowIcon('CheckCircle', '#8A4B00')}
              <Box style={styles.linkCopy}>
                <Text style={styles.linkTitle}>{t('streak.settings')}</Text>
                <Text style={styles.linkBody}>{t('settings.streakSummary')}</Text>
              </Box>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          ) : null}
          {CLOUD_ENABLED ? (
            <Pressable testID="settings-cloud" accessibilityRole="button" style={styles.linkCard} onPress={() => setPage('cloud')}>
              {rowIcon('Cloud', '#0D62D0')}
              <Box style={styles.linkCopy}>
                <Text style={styles.linkTitle}>{cloudText('cloud.title')}</Text>
                <Text style={styles.linkBody}>
                  {cloudError || cloudOther ? cloudText(cloudOther ? 'cloud.otherTitle' : cloudErrorKey(cloudError!))
                    : cloudEmail ? cloudText('cloud.summaryOn', { email: cloudEmail }) : cloudText('cloud.summaryOff')}
                </Text>
              </Box>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.linkCard} onPress={() => setPage('backup')}>
            {rowIcon('Archive', '#1B7534')}
            <Box style={styles.linkCopy}>
              <Text style={styles.linkTitle}>{t('settings.backup')}</Text>
              <Text style={styles.linkBody}>{t('settings.backupSummary')}</Text>
            </Box>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
          </ListGroup>
        </Box>
      ) : null}

      {page === 'appearance' ? (
        <Box style={styles.body}>
          <Text style={styles.section}>{t('settings.theme')}</Text>
          <Box style={styles.segmentRow}>
            {themes.map(theme => {
              const active = s.theme === theme;
              return (
                <Pressable
                  key={theme}
                  testID={`theme-${theme}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.segment, active && styles.segmentActive]}
                  onPress={() => s.setTheme(theme)}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {t(`settings.theme.${theme}` as 'settings.theme.light')}
                  </Text>
                </Pressable>
              );
            })}
          </Box>
          <Text style={styles.section}>{t('settings.language')}</Text>
          <Box style={styles.segmentRow}>
            {locales.map(loc => {
              const active = s.locale === loc;
              return (
                <Pressable
                  key={loc}
                  testID={`locale-${loc}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.segment, active && styles.segmentActive]}
                  onPress={() => s.setLocale(loc)}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {loc === 'en' ? 'English' : 'Español'}
                  </Text>
                </Pressable>
              );
            })}
          </Box>
          <Text style={styles.section}>{t('settings.sounds')}</Text>
          <Box style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>{t('settings.sounds')}</Text>
            <Toggle testID="sound-toggle" value={s.soundEnabled} onValueChange={s.setSoundEnabled} />
          </Box>
          <Box style={styles.toggleRow}>
            <Text style={styles.toggleLabel}>{t('settings.soundKeypad')}</Text>
            <Toggle
              testID="sound-keypad-toggle"
              value={s.soundKeypad}
              disabled={!s.soundEnabled}
              onValueChange={s.setSoundKeypad}
            />
          </Box>
        </Box>
      ) : null}

      {page === 'accounts' ? <AccountsSheet db={db} /> : null}

      {page === 'cloud' ? <CloudSettings db={db} /> : null}

      {page === 'currency' ? (
        <Box style={styles.body}>
          <Text style={styles.pageDescription}>{t('settings.currencySummary')}</Text>
          <ListGroup>
          {currencies.map(cur => {
            const active = s.currency === cur;
            return (
              <Pressable
                key={cur}
                testID={`currency-${cur}`}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.linkCard, active && styles.linkCardActive]}
                onPress={() => s.setCurrency(cur)}>
                <Text style={styles.linkTitle}>{cur === 'USD' ? '$ USD' : '€ EUR'}</Text>
                <Text style={styles.chevron}>{active ? '✓' : '›'}</Text>
              </Pressable>
            );
          })}
          </ListGroup>
        </Box>
      ) : null}

      {page === 'privacy' ? (
        <Box style={styles.body}>
          <Box style={styles.callout}>
            <Text style={styles.calloutTitle}>{t('security.title')}</Text>
            <Text style={styles.calloutBody}>{t('settings.securitySummary')}</Text>
          </Box>
          {pinMode ? (
            <PinForm mode={pinMode} onCancel={() => setPinMode(null)} onSuccess={onPinSuccess} />
          ) : (
            <>
              <Box style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>{t('security.pinLock')}</Text>
                <Toggle testID="pin-toggle" value={s.securityEnabled} onValueChange={onToggleSecurity} />
              </Box>
              {Platform.OS !== 'web' ? <Box style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>
                  {s.locale === 'es' ? 'Mostrar importes en widgets' : 'Show amounts in widgets'}
                </Text>
                <Toggle testID="widget-balance-toggle" value={s.widgetShowBalance && !s.securityEnabled}
                  disabled={s.securityEnabled} onValueChange={s.setWidgetShowBalance} />
              </Box> : null}
              {s.securityEnabled ? (
                <Box style={styles.chips}>
                  <Pressable testID="open-change-pin" style={styles.actionButton} onPress={() => setPinMode('change')}>
                    <Text style={styles.actionButtonText}>{t('security.changePin')}</Text>
                  </Pressable>
                  <Pressable testID="open-remove-pin" style={styles.actionButton} onPress={() => setPinMode('remove')}>
                    <Text style={styles.actionButtonText}>{t('security.removeLock')}</Text>
                  </Pressable>
                </Box>
              ) : null}
              {Platform.OS !== 'web' ? <Box style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>{t('security.biometrics')}</Text>
                <Toggle
                  testID="biometric-toggle"
                  value={s.biometricEnabled}
                  disabled={!s.securityEnabled || !bioAvailable}
                  onValueChange={onToggleBiometric}
                />
              </Box> : null}
            </>
          )}
        </Box>
      ) : null}

      {page === 'backup' ? (
        <Box style={styles.body}>
          <Box style={styles.callout}>
            <Text style={styles.calloutTitle}>{t('settings.backup')}</Text>
            <Text style={styles.calloutBody}>{t('settings.backupSummary')}</Text>
          </Box>
          <Pressable testID="settings-export" style={styles.primaryButton} onPress={() => { setExportPass(''); setExportPassConfirm(''); setPage('export'); }}>
            <Text style={styles.primaryButtonText}>{t('settings.exportEncrypted')}</Text>
          </Pressable>
          <Pressable
            testID="settings-import"
            style={styles.secondaryButton}
            onPress={() => { setImportText(''); setImportPass(''); setPage('import'); }}>
            <Text style={styles.secondaryButtonText}>{t('settings.import')}</Text>
          </Pressable>
        </Box>
      ) : null}

      {page === 'export' ? (
        <Box style={styles.body}>
          <Box style={styles.callout}>
            <Text style={styles.calloutTitle}>{t('settings.exportWarningTitle')}</Text>
            <Text style={styles.calloutBody}>{t('settings.exportWarningBody')}</Text>
          </Box>
          <Text style={styles.pageDescription}>{t('settings.exportPassHint')}</Text>
          <TextInput
            testID="settings-export-pass"
            style={styles.input}
            value={exportPass ?? ''}
            onChangeText={setExportPass}
            placeholder={t('settings.exportPass')}
            placeholderTextColor={palette.muted}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TextInput
            testID="settings-export-pass-confirm"
            style={[styles.input, styles.importConfirm]}
            value={exportPassConfirm ?? ''}
            onChangeText={setExportPassConfirm}
            placeholder={t('settings.exportPassConfirm')}
            placeholderTextColor={palette.muted}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable testID="settings-export-confirm" style={styles.primaryButton} disabled={backupBusy} onPress={onExportEncrypted}>
            <Text style={styles.primaryButtonText}>{PICKS_FILES ? cloudText('cloud.saveFile') : t('settings.exportEncrypted')}</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={() => setPage('backup')}>
            <Text style={styles.secondaryButtonText}>{t('common.cancel')}</Text>
          </Pressable>
        </Box>
      ) : null}

      {page === 'import' ? (
        <Box style={styles.body}>
          <Text style={styles.pageDescription}>{t('settings.importPaste')}</Text>
          {PICKS_FILES ? (
            <Pressable testID="settings-import-file" accessibilityRole="button" style={styles.secondaryButton} onPress={onPickFile}>
              <Text style={styles.secondaryButtonText}>
                {importName ? cloudText('cloud.pickedFile', { name: importName }) : cloudText('cloud.pickFile')}
              </Text>
            </Pressable>
          ) : null}
          {importName ? null : (
            <TextInput
              testID="settings-import-text"
              style={styles.importInput}
              multiline
              value={importText ?? ''}
              onChangeText={setImportText}
              placeholder={t('settings.importPaste')}
              placeholderTextColor={palette.muted}
            />
          )}
          <TextInput
            testID="settings-import-pass"
            style={[styles.input, styles.importConfirm]}
            value={importPass}
            onChangeText={setImportPass}
            placeholder={t('settings.importPass')}
            placeholderTextColor={palette.muted}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable testID="settings-import-confirm" style={styles.primaryButton} disabled={backupBusy} onPress={onImport}>
            <Text style={styles.primaryButtonText}>{t('settings.import')}</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={() => setPage('backup')}>
            <Text style={styles.secondaryButtonText}>{t('common.cancel')}</Text>
          </Pressable>
        </Box>
      ) : null}
    </SheetScaffold>
  );
}

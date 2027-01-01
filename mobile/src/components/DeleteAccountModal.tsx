import TriangleAlert from 'lucide-react-native/icons/triangle-alert';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PALETTE } from '../theme/colors';
import { RADII, SPACING, TYPOGRAPHY } from '../theme/tokens';

export interface DeleteAccountModalProps {
  visible: boolean;
  roleLabel: 'Owner' | 'Resident';
  onCancel: () => void;
  onConfirm: (reason?: string) => Promise<void>;
}

const CONFIRM_KEYWORD = 'DELETE';

function extractDeleteError(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim();
  }
  return 'Unable to delete your account right now. Please try again.';
}

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  visible,
  roleLabel,
  onCancel,
  onConfirm,
}) => {
  const [confirmText, setConfirmText] = useState('');
  const [reason, setReason] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlightRef = useRef(false);
  const wasVisibleRef = useRef(false);

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      setConfirmText('');
      setReason('');
      setErrorText(null);
      setSubmitting(false);
      inFlightRef.current = false;
    }
    wasVisibleRef.current = visible;
  }, [visible]);

  const canConfirm = confirmText.trim() === CONFIRM_KEYWORD && !submitting;

  const handleCancel = () => {
    if (submitting || inFlightRef.current) {
      return;
    }
    setConfirmText('');
    setReason('');
    setErrorText(null);
    onCancel();
  };

  const handleConfirm = async () => {
    if (confirmText.trim() !== CONFIRM_KEYWORD || inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    setSubmitting(true);
    setErrorText(null);
    try {
      const trimmedReason = reason.trim();
      await onConfirm(trimmedReason ? trimmedReason.slice(0, 250) : undefined);
    } catch (error) {
      setErrorText(extractDeleteError(error));
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const deletedItemsCopy =
    roleLabel === 'Owner'
      ? 'Name, mobile number, email, profile & KYC fields, business/PAN/GST/UPI/bank profile fields, push notification tokens, and active sessions.'
      : 'Name, mobile number, email, profile & KYC fields, push notification tokens, and active sessions.';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleCancel}
    >
      <SafeAreaView style={styles.backdrop} edges={['top', 'bottom', 'left', 'right']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.sheet}>
              <View style={styles.headerRow}>
                <View style={styles.iconWrap}>
                  <TriangleAlert size={22} color={PALETTE.error} />
                </View>
                <View style={styles.headerText}>
                  <Text style={[TYPOGRAPHY.h2, styles.title]}>Delete {roleLabel} Account</Text>
                  <Text style={TYPOGRAPHY.caption}>This action is permanent and cannot be undone.</Text>
                </View>
              </View>

              <View style={styles.disclosureBox}>
                <View style={styles.disclosureItem}>
                  <Text style={[TYPOGRAPHY.label, styles.disclosureHeading]}>
                    Deleted / Anonymized immediately
                  </Text>
                  <Text style={TYPOGRAPHY.caption}>{deletedItemsCopy}</Text>
                </View>
                <View style={styles.divider} />
                <View style={styles.disclosureItem}>
                  <Text style={[TYPOGRAPHY.label, styles.disclosureHeading]}>
                    Legally retained
                  </Text>
                  <Text style={TYPOGRAPHY.caption}>
                    Anonymized rent invoices, payment records, confirmations, audit logs, and
                    settled stay history for statutory tax and accounting compliance.
                  </Text>
                </View>
                <View style={styles.divider} />
                <View style={styles.disclosureItem}>
                  <Text style={[TYPOGRAPHY.label, styles.disclosureHeading]}>
                    Requirement
                  </Text>
                  <Text style={TYPOGRAPHY.caption}>
                    Active, notice-given, or pending stays, unpaid invoices, pending verifications,
                    or unsettled deposits/refunds must be resolved first.
                  </Text>
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={TYPOGRAPHY.label}>Type DELETE to confirm</Text>
                <TextInput
                  testID="delete-account-confirm-input"
                  accessibilityLabel="Type DELETE to confirm"
                  style={styles.input}
                  value={confirmText}
                  onChangeText={(text) => {
                    setConfirmText(text);
                    if (errorText) setErrorText(null);
                  }}
                  placeholder="DELETE"
                  placeholderTextColor={PALETTE.muted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!submitting}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={TYPOGRAPHY.label}>Reason (optional)</Text>
                <TextInput
                  testID="delete-account-reason-input"
                  accessibilityLabel="Reason for deleting account"
                  style={[styles.input, styles.reasonInput]}
                  value={reason}
                  onChangeText={setReason}
                  placeholder="Reason (optional)"
                  placeholderTextColor={PALETTE.muted}
                  maxLength={250}
                  multiline
                  editable={!submitting}
                />
              </View>

              {errorText ? (
                <View style={styles.errorBanner}>
                  <Text
                    testID="delete-account-error-text"
                    accessibilityRole="alert"
                    style={[TYPOGRAPHY.caption, styles.errorText]}
                  >
                    {errorText}
                  </Text>
                </View>
              ) : null}

              <View style={styles.actions}>
                <Pressable
                  testID="delete-account-confirm-button"
                  accessibilityRole="button"
                  accessibilityLabel="Delete Permanently"
                  accessibilityState={{ disabled: !canConfirm, busy: submitting }}
                  disabled={!canConfirm}
                  onPress={() => {
                    void handleConfirm();
                  }}
                  style={({ pressed }) => [
                    styles.buttonBase,
                    styles.confirmButton,
                    !canConfirm && styles.confirmButtonDisabled,
                    pressed && canConfirm && styles.confirmButtonPressed,
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color={PALETTE.neutral} />
                  ) : (
                    <Text
                      style={[
                        styles.confirmButtonText,
                        !canConfirm && styles.confirmButtonTextDisabled,
                      ]}
                    >
                      Delete Permanently
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  testID="delete-account-cancel-button"
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  accessibilityState={{ disabled: submitting }}
                  disabled={submitting}
                  onPress={handleCancel}
                  style={({ pressed }) => [
                    styles.buttonBase,
                    styles.cancelButton,
                    pressed && !submitting && styles.cancelButtonPressed,
                    submitting && styles.cancelButtonDisabled,
                  ]}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: PALETTE.backdrop,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: PALETTE.neutral,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: PALETTE.secondary,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PALETTE.errorSurface,
    borderWidth: 1,
    borderColor: PALETTE.errorBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    color: PALETTE.errorText,
  },
  disclosureBox: {
    backgroundColor: PALETTE.canvas,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: PALETTE.secondary,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  disclosureItem: {
    gap: 2,
  },
  disclosureHeading: {
    color: PALETTE.primary,
  },
  divider: {
    height: 1,
    backgroundColor: PALETTE.secondary,
  },
  fieldGroup: {
    gap: 6,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: PALETTE.secondary,
    borderRadius: RADII.md,
    backgroundColor: PALETTE.neutral,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: 15,
    fontFamily: 'Inter',
    color: PALETTE.primary,
  },
  reasonInput: {
    minHeight: 68,
    textAlignVertical: 'top',
  },
  errorBanner: {
    backgroundColor: PALETTE.errorSurface,
    borderWidth: 1,
    borderColor: PALETTE.errorBorder,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  errorText: {
    color: PALETTE.errorText,
    fontFamily: 'InterMedium',
  },
  actions: {
    gap: SPACING.sm,
    paddingTop: SPACING.xs,
  },
  buttonBase: {
    minHeight: 48,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButton: {
    backgroundColor: PALETTE.error,
  },
  confirmButtonPressed: {
    backgroundColor: PALETTE.errorText,
  },
  confirmButtonDisabled: {
    backgroundColor: PALETTE.secondary,
  },
  confirmButtonText: {
    fontSize: 15,
    fontFamily: 'InterBold',
    color: PALETTE.neutral,
    textAlign: 'center',
  },
  confirmButtonTextDisabled: {
    color: PALETTE.muted,
  },
  cancelButton: {
    backgroundColor: PALETTE.neutral,
    borderWidth: 1,
    borderColor: PALETTE.secondary,
  },
  cancelButtonPressed: {
    backgroundColor: PALETTE.softBg,
  },
  cancelButtonDisabled: {
    opacity: 0.6,
  },
  cancelButtonText: {
    fontSize: 15,
    fontFamily: 'InterSemiBold',
    color: PALETTE.primary,
    textAlign: 'center',
  },
});

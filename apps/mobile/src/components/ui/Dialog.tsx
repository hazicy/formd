import * as DialogPrimitive from '@rn-primitives/dialog';
import { Fragment, type ComponentProps } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { colors, radius } from './tokens';

const WindowOverlay = Platform.OS === 'ios' ? FullWindowOverlay : Fragment;

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  children,
  style,
  portalHost,
  closeOnOverlayPress = true,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
  portalHost?: string;
  closeOnOverlayPress?: boolean;
}) {
  return (
    <DialogPrimitive.Portal hostName={portalHost}>
      <WindowOverlay>
        <DialogPrimitive.Overlay
          closeOnPress={closeOnOverlayPress}
          style={[StyleSheet.absoluteFill, styles.overlay]}
        >
          <DialogPrimitive.Content style={[styles.content, style]} {...props}>
            {children}
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </WindowOverlay>
    </DialogPrimitive.Portal>
  );
}

export function DialogTitle({
  style,
  ...props
}: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title style={[styles.title, style]} {...props} />;
}

export function DialogDescription({
  style,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      style={[styles.description, style]}
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  overlay: {
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: 24,
  },
  content: {
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    padding: 20,
    gap: 12,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '600',
  },
  description: {
    color: colors.textMuted,
    fontSize: 14,
  },
});

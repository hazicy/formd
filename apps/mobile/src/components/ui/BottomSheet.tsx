import { useMemo, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from './tokens';

export function BottomSheet({
  visible,
  onClose,
  onRequestClose,
  header,
  children,
  animationType = 'slide',
  avoidKeyboard = true,
  dragThreshold = 48,
  sheetStyle,
}: {
  visible: boolean;
  onClose: () => void;
  onRequestClose?: () => void;
  header?: ReactNode;
  children: ReactNode;
  animationType?: 'slide' | 'fade' | 'none';
  avoidKeyboard?: boolean;
  dragThreshold?: number;
  sheetStyle?: ViewStyle;
}) {
  const insets = useSafeAreaInsets();

  const dragDismissPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          gesture.dy > 10 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > dragThreshold) {
            onClose();
          }
        },
      }),
    [dragThreshold, onClose],
  );

  const content = (
    <>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View
        style={[
          styles.sheet,
          { paddingBottom: Math.max(insets.bottom, 10) },
          sheetStyle,
        ]}
      >
        <View {...dragDismissPan.panHandlers}>
          <View style={styles.handleWrap}>
            <View style={styles.handle} />
          </View>
          {header}
        </View>
        {children}
      </View>
    </>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType={animationType}
      statusBarTranslucent
      onRequestClose={onRequestClose ?? onClose}
    >
      {avoidKeyboard ? (
        <KeyboardAvoidingView style={styles.root} behavior="padding">
          {content}
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.root}>{content}</View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.canvas,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 18,
    overflow: 'hidden',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.inputBorder,
  },
});

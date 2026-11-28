import { type ReactNode } from 'react';
import {
  Pressable,
  type PressableProps,
  StyleSheet,
  Text,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { colors, radius } from './tokens';

export type ButtonVariant = 'ghost' | 'subtle' | 'primary' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'icon';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label?: string;
  icon?: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  style?: ViewStyle;
  labelStyle?: TextStyle;
}

export function Button({
  label,
  icon,
  variant = 'ghost',
  size = 'md',
  disabled,
  style,
  labelStyle,
  ...props
}: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        variant === 'subtle' && styles.subtle,
        variant === 'primary' && styles.primary,
        size === 'sm' && styles.sm,
        size === 'icon' && styles.icon,
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
      {...props}
    >
      {icon}
      {label !== undefined && (
        <Text
          style={[
            styles.label,
            variant === 'primary' && styles.primaryLabel,
            variant === 'danger' && styles.dangerLabel,
            size === 'sm' && styles.smLabel,
            labelStyle,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
  },
  sm: {
    paddingVertical: 5,
    paddingHorizontal: 8,
    gap: 4,
  },
  icon: {
    width: 36,
    height: 36,
    paddingVertical: 0,
    paddingHorizontal: 0,
    borderRadius: radius.pill,
  },
  subtle: {
    backgroundColor: colors.surface,
  },
  primary: {
    backgroundColor: colors.brand,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  pressed: {
    opacity: 0.65,
  },
  disabled: {
    opacity: 0.4,
  },
  label: {
    color: colors.brand,
    fontSize: 14,
    fontWeight: '500',
  },
  smLabel: {
    fontSize: 13,
  },
  primaryLabel: {
    color: colors.brandForeground,
  },
  dangerLabel: {
    color: colors.danger,
  },
});

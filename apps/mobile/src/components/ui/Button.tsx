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

export type ButtonVariant = 'ghost' | 'primary' | 'danger';
export type ButtonSize = 'sm' | 'md';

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
        variant === 'primary' && styles.primary,
        size === 'sm' && styles.sm,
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
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
  },
  sm: {
    paddingVertical: 4,
    paddingHorizontal: 6,
    gap: 4,
  },
  primary: {
    backgroundColor: colors.brand,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pressed: {
    opacity: 0.65,
  },
  disabled: {
    opacity: 0.45,
  },
  label: {
    color: colors.brand,
    fontSize: 15,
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

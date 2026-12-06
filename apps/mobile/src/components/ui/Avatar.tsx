import { PRESENCE_COLORS } from "@formd/shared";
import { StyleSheet, Text, View } from "react-native";
import { getAvatarInitial } from "../../lib/profile";
import { colors } from "./tokens";

export function colorForName(name: string): string {
  let hash = 0;

  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }

  return PRESENCE_COLORS[hash % PRESENCE_COLORS.length];
}

export function Avatar({
  name,
  size = 26,
  color,
}: {
  name: string;
  size?: number;
  color?: string;
}) {
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color ?? colorForName(name),
        },
      ]}
    >
      <Text style={[styles.avatarText, { fontSize: Math.round(size * 0.44) }]}>
        {getAvatarInitial(name)}
      </Text>
    </View>
  );
}

export function AvatarStack({
  names,
  max = 3,
  size = 20,
}: {
  names: readonly string[];
  max?: number;
  size?: number;
}) {
  const unique: string[] = [];

  for (const name of names) {
    if (!unique.includes(name)) unique.push(name);
    if (unique.length >= max) break;
  }

  if (unique.length === 0) return null;

  return (
    <View style={styles.stack}>
      {unique.map((name, idx) => (
        <View
          key={name}
          style={[
            styles.stackItem,
            {
              width: size + 2,
              height: size + 2,
              borderRadius: (size + 2) / 2,
              marginLeft: idx === 0 ? 0 : -Math.round(size * 0.32),
              zIndex: max - idx,
            },
          ]}
        >
          <Avatar name={name} size={size} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontWeight: "700",
    color: "#FFFFFF",
  },
  stack: {
    flexDirection: "row",
    alignItems: "center",
  },
  stackItem: {
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
});

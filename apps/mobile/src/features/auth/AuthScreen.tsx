import { createFormdAuthClient } from "@formd/client";
import { Server } from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServerSettings } from "../library/ServerSettings";

function formatServerHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function AuthScreen({
  apiUrl,
  onAuthenticated,
}: {
  apiUrl: string;
  onAuthenticated: (token: string, name?: string) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [serverOpen, setServerOpen] = useState(false);

  async function handleSubmit() {
    setError("");
    const trimmedEmail = email.trim();

    if (!trimmedEmail || password.length < 6) {
      setError("请输入有效邮箱和至少 6 位密码");

      return;
    }

    setBusy(true);

    try {
      let capturedToken = "";
      const auth = createFormdAuthClient(apiUrl, {
        onToken: (token) => {
          if (token) capturedToken = token;
        },
      });

      if (mode === "login") {
        const res = await auth.signIn.email({
          email: trimmedEmail,
          password,
        });

        if (res.error) {
          setError(res.error.message || "登录失败");

          return;
        }

        const token = capturedToken || res.data?.token;

        if (!token) {
          setError("未获取到登录凭证");

          return;
        }

        onAuthenticated(token, res.data?.user?.name);
      } else {
        const displayName = name.trim() || trimmedEmail.split("@")[0];
        const res = await auth.signUp.email({
          email: trimmedEmail,
          password,
          name: displayName,
        });

        if (res.error) {
          setError(res.error.message || "注册失败");

          return;
        }

        const token = capturedToken || res.data?.token;

        if (!token) {
          setError("未获取到登录凭证");

          return;
        }

        onAuthenticated(token, res.data?.user?.name || displayName);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.page}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.card}>
        <Text style={styles.title}>{mode === "login" ? "登录 Formd" : "注册 Formd"}</Text>
        <Text style={styles.subtitle}>
          {mode === "login"
            ? "使用邮箱和密码登录你的文档工作空间"
            : "创建账号以同步文档、收藏与置顶"}
        </Text>

        {mode === "register" && (
          <TextInput
            style={styles.input}
            placeholder="显示名称"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
          />
        )}

        <TextInput
          style={styles.input}
          placeholder="邮箱"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />

        <TextInput
          style={styles.input}
          placeholder="密码（至少 6 位）"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === "login" ? "password" : "new-password"}
        />

        {!!error && <Text style={styles.error}>{error}</Text>}

        <Pressable
          style={[styles.button, busy && styles.buttonDisabled]}
          disabled={busy}
          onPress={() => void handleSubmit()}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>{mode === "login" ? "登录" : "注册并登录"}</Text>
          )}
        </Pressable>

        <Pressable
          style={styles.switch}
          onPress={() => {
            setError("");
            setMode(mode === "login" ? "register" : "login");
          }}
        >
          <Text style={styles.switchText}>
            {mode === "login" ? "还没有账号？立即注册" : "已有账号？返回登录"}
          </Text>
        </Pressable>

        <View style={styles.serverRow}>
          <View style={styles.serverInfo}>
            <Server size={13} color="#666666" strokeWidth={1.9} />
            <Text style={styles.serverHost} numberOfLines={1}>
              {formatServerHost(apiUrl)}
            </Text>
          </View>
          <Pressable onPress={() => setServerOpen(true)}>
            <Text style={styles.serverAction}>切换服务器</Text>
          </Pressable>
        </View>
      </View>
      {serverOpen && <ServerSettings onClose={() => setServerOpen(false)} />}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#f7f6f3",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 24,
    gap: 12,
    borderWidth: 1,
    borderColor: "#e5e5e5",
  },
  title: {
    fontSize: 22,
    fontWeight: "600",
    color: "#1f1f1f",
  },
  subtitle: {
    fontSize: 13,
    color: "#666666",
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d4d4d4",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    backgroundColor: "#fafafa",
  },
  error: {
    color: "#b91c1c",
    fontSize: 13,
  },
  button: {
    backgroundColor: "#1f1f1f",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
  },
  switch: {
    alignItems: "center",
    paddingTop: 6,
  },
  switchText: {
    color: "#555555",
    fontSize: 13,
  },
  serverRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#e5e5e5",
    gap: 8,
  },
  serverInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  serverHost: {
    color: "#666666",
    fontSize: 12,
    flexShrink: 1,
  },
  serverAction: {
    color: "#1f1f1f",
    fontSize: 12,
    fontWeight: "600",
  },
});

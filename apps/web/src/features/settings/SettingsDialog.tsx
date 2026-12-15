import { Dialog } from "@base-ui/react/dialog";
import { type PresenceUser } from "@formd/shared";
import {
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  RotateCcw,
  Server,
  Sun,
  SunMoon,
  User,
  X,
} from "lucide-react";
import { m } from "motion/react";
import { type FormEvent, useState } from "react";
import { normalizeServerUrl } from "@formd/shared";
import { formatBackendHost, useBackend } from "../../lib/backend";
import { type ThemePreference, useTheme } from "../../lib/theme";
import { Button, Input } from "../../ui";
import { islandSpring } from "../../ui/motion";
import styles from "./settings.module.css";

type SettingsTab = "profile" | "appearance" | "server" | "tokens";

const avatarColors = [
  "#007aff",
  "#5856d6",
  "#af52de",
  "#ff2d55",
  "#ff9500",
  "#34c759",
  "#00a3a3",
  "#5c5955",
];

const tabMeta: Record<SettingsTab, { label: string; icon: typeof User }> = {
  profile: { label: "个人资料", icon: User },
  appearance: { label: "外观", icon: SunMoon },
  server: { label: "服务器", icon: Server },
  tokens: { label: "Agent 与 MCP", icon: KeyRound },
};

const themeOptions: Array<{
  value: ThemePreference;
  label: string;
  hint: string;
  icon: typeof Sun;
}> = [
  { value: "system", label: "跟随系统", hint: "自动匹配设备外观", icon: Monitor },
  { value: "light", label: "浅色", hint: "暖白纸张质感", icon: Sun },
  { value: "dark", label: "深色", hint: "深夜炭黑质感", icon: Moon },
];

export function SettingsDialog({
  user,
  onUpdateProfile,
  onOpenTokens,
  onClose,
  notify,
}: {
  user: PresenceUser;
  onUpdateProfile: (profile: PresenceUser) => void;
  onOpenTokens: () => void;
  onClose: () => void;
  notify: (message: string) => void;
}) {
  const { url, defaultUrl, save, authClient } = useBackend();
  const { preference: theme, setPreference: setTheme } = useTheme();
  const [tab, setTab] = useState<SettingsTab>("profile");
  const [name, setName] = useState(user.name);
  const [color, setColor] = useState(user.color);
  const [serverDraft, setServerDraft] = useState(url);
  const [serverError, setServerError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  function handleSaveProfile(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onUpdateProfile({ ...user, name: trimmed, color });
    notify("个人资料已更新");
  }

  function handleSaveServer(event: FormEvent) {
    event.preventDefault();
    setServerError("");

    let next: string;

    try {
      next = normalizeServerUrl(serverDraft);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "请输入有效的服务器地址");

      return;
    }

    save(next);
    onClose();
  }

  async function handleSignOut() {
    setSigningOut(true);

    try {
      await authClient.signOut();
      onClose();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={styles.backdrop} />
        <Dialog.Popup className={styles.popup} aria-label="设置">
          <m.div
            className={styles.dialog}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={islandSpring}
          >
            <div className={styles.nav} role="tablist" aria-label="设置分类">
              <p className={styles.navTitle}>设置</p>
              {(Object.keys(tabMeta) as SettingsTab[]).map((key) => {
                const { label, icon: Icon } = tabMeta[key];

                return (
                  <Button
                    key={key}
                    role="tab"
                    className={styles.navItem}
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                  >
                    <Icon size={15} />
                    <span>{label}</span>
                  </Button>
                );
              })}
            </div>

            <section className={styles.content}>
              <header className={styles.header}>
                <h2>{tabMeta[tab].label}</h2>
                <Button className={styles.closeBtn} aria-label="关闭设置" onClick={onClose}>
                  <X size={15} />
                </Button>
              </header>

              <div className={styles.body}>
                {tab === "appearance" && (
                  <div className={styles.field}>
                    <span className={styles.fieldLabel}>主题模式</span>
                    <div className={styles.themeGrid} role="radiogroup" aria-label="选择主题模式">
                      {themeOptions.map((option) => {
                        const Icon = option.icon;
                        const active = theme === option.value;

                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            className={styles.themeCard}
                            onClick={() => setTheme(option.value)}
                          >
                            <Icon size={18} aria-hidden="true" />
                            <strong>{option.label}</strong>
                            <span>{option.hint}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {tab === "profile" && (
                  <>
                    <form className={styles.field} onSubmit={handleSaveProfile}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>显示名称</span>
                        <Input
                          value={name}
                          maxLength={40}
                          placeholder="你的名字"
                          onChange={(event) => setName(event.target.value)}
                        />
                      </label>

                      <div className={styles.field}>
                        <span className={styles.fieldLabel}>协作标识色</span>
                        <div className={styles.swatches} role="group" aria-label="选择头像颜色">
                          {avatarColors.map((swatch) => (
                            <button
                              key={swatch}
                              type="button"
                              className={styles.swatch}
                              style={{ backgroundColor: swatch }}
                              aria-label={`颜色 ${swatch}`}
                              aria-pressed={color.toLowerCase() === swatch.toLowerCase()}
                              onClick={() => setColor(swatch)}
                            />
                          ))}
                        </div>
                      </div>

                      <div className={styles.actions}>
                        <Button
                          type="submit"
                          className={styles.primary}
                          disabled={
                            !name.trim() || (name.trim() === user.name && color === user.color)
                          }
                        >
                          保存更改
                        </Button>
                      </div>
                    </form>

                    <hr className={styles.divider} />

                    <div className={styles.row}>
                      <div>
                        <strong style={{ fontSize: "var(--text-sm)" }}>退出当前账号</strong>
                        <p className={styles.hint}>退出后将返回登录界面。</p>
                      </div>
                      <Button
                        type="button"
                        className={styles.dangerBtn}
                        disabled={signingOut}
                        onClick={() => void handleSignOut()}
                      >
                        <LogOut size={14} />
                        {signingOut ? "正在退出…" : "退出登录"}
                      </Button>
                    </div>
                  </>
                )}

                {tab === "server" && (
                  <form className={styles.field} onSubmit={handleSaveServer}>
                    <p className={styles.hint}>
                      当前连接：<strong>{formatBackendHost(url)}</strong>
                      。切换后端服务器后将重置工作区并重新验证登录状态。
                    </p>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>后端服务地址</span>
                      <Input
                        type="url"
                        placeholder={defaultUrl}
                        value={serverDraft}
                        onChange={(event) => {
                          setServerDraft(event.target.value);
                          if (serverError) setServerError("");
                        }}
                      />
                    </label>

                    {serverError && (
                      <p className={styles.error} role="alert">
                        {serverError}
                      </p>
                    )}

                    <div className={styles.row}>
                      <Button
                        type="button"
                        disabled={serverDraft.trim().replace(/\/+$/, "") === defaultUrl}
                        onClick={() => {
                          setServerDraft(defaultUrl);
                          setServerError("");
                        }}
                      >
                        <RotateCcw size={14} /> 恢复默认
                      </Button>
                      <Button type="submit" className={styles.primary}>
                        保存并切换
                      </Button>
                    </div>
                  </form>
                )}

                {tab === "tokens" && (
                  <div className={styles.card}>
                    <div className={styles.cardText}>
                      <strong>Agent 令牌与 MCP 配置</strong>
                      <p className={styles.hint}>
                        创建 API 令牌，让外部 AI Agent 或 MCP 客户端读写你的 Formd 文档。
                      </p>
                    </div>
                    <Button
                      type="button"
                      className={styles.primary}
                      onClick={() => {
                        onClose();
                        onOpenTokens();
                      }}
                    >
                      管理令牌
                    </Button>
                  </div>
                )}
              </div>
            </section>
          </m.div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

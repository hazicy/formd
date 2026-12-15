export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function resolveLogLevel(): LogLevel {
  const raw = process.env.LOG_LEVEL?.toLowerCase();

  if (raw && raw in LEVEL_RANK) return raw as LogLevel;
  if (process.env.NODE_ENV === "test") return "silent";

  return "info";
}

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      ...(error.stack ? { stack: error.stack } : {}),
    };
  }

  return { message: String(error) };
}

export interface Logger {
  debug(msg: string, fields?: Record<string, unknown>): void;
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}

export function createLogger(minLevel: LogLevel = resolveLogLevel()): Logger {
  const threshold = LEVEL_RANK[minLevel];

  function emit(level: Exclude<LogLevel, "silent">, msg: string, fields?: Record<string, unknown>) {
    if (LEVEL_RANK[level] < threshold) return;

    const payload: Record<string, unknown> = {
      time: new Date().toISOString(),
      level,
      msg,
      ...fields,
    };

    if ("error" in payload) {
      payload.error = serializeError(payload.error);
    }

    const line = JSON.stringify(payload);
    if (level === "error" || level === "warn") console.error(line);
    else console.log(line);
  }

  return {
    debug: (msg, fields) => emit("debug", msg, fields),
    info: (msg, fields) => emit("info", msg, fields),
    warn: (msg, fields) => emit("warn", msg, fields),
    error: (msg, fields) => emit("error", msg, fields),
  };
}

export const logger = createLogger();

import { createContext } from "react";

export const defaultBackend = process.env.EXPO_PUBLIC_API_URL || "http://localhost:3001";
export const backendStorageKey = "formd.backend-url";

export const BackendContext = createContext({
  url: defaultBackend,
  save: async (_url: string): Promise<void> => {},
});

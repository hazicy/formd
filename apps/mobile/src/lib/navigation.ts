import { router } from "expo-router";

/**
 * The single exit for every "back" affordance (header button, empty states,
 * post-delete). Falls back to the home route when there is nothing to pop,
 * e.g. when the app was opened straight into a document via a deep link.
 */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

export type LibraryTab = "home" | "all" | "recent";

/**
 * Bottom-dock tab switch. Tabs are peers, so switching between collections
 * replaces instead of stacking: back from any tab always lands on home.
 */
export function switchLibraryTab(current: LibraryTab | null, next: LibraryTab) {
  if (current === next) return;

  if (next === "home") {
    router.dismissTo("/");
  } else if (current === "home" || current === null) {
    router.push({ pathname: "/collection/[kind]", params: { kind: next } });
  } else {
    router.replace({ pathname: "/collection/[kind]", params: { kind: next } });
  }
}

export function openDocument(documentId: string, threadId?: string) {
  router.push({
    pathname: "/document/[id]",
    params: threadId ? { id: documentId, threadId } : { id: documentId },
  });
}

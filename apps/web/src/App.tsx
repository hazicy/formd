import { lazy, Suspense } from "react";
import { AuthGate } from "./features/auth/AuthGate";
import { BackendProvider, useBackend } from "./lib/backend";
import { MotionProvider } from "./ui/MotionProvider";

const SharedDocumentPage = lazy(() =>
  import("./features/sharing/SharedDocumentPage").then((m) => ({
    default: m.SharedDocumentPage,
  })),
);

const Workspace = lazy(() =>
  import("./features/workspace/Workspace").then((m) => ({
    default: m.Workspace,
  })),
);

function readShareToken() {
  return new URLSearchParams(location.search).get("share")?.trim() || "";
}

function AppContent() {
  const { url } = useBackend();
  const shareToken = readShareToken();

  if (shareToken) {
    return (
      <Suspense fallback={null}>
        <SharedDocumentPage key={url} token={shareToken} />
      </Suspense>
    );
  }

  return (
    <AuthGate key={url}>
      <Suspense fallback={null}>
        <Workspace key={url} />
      </Suspense>
    </AuthGate>
  );
}

export default function App() {
  return (
    <MotionProvider>
      <BackendProvider>
        <AppContent />
      </BackendProvider>
    </MotionProvider>
  );
}

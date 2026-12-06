import { lazy, Suspense } from "react";
import { AuthGate } from "./features/auth/AuthGate";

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

export default function App() {
  const shareToken = readShareToken();

  if (shareToken) {
    return (
      <Suspense fallback={null}>
        <SharedDocumentPage token={shareToken} />
      </Suspense>
    );
  }

  return (
    <AuthGate>
      <Suspense fallback={null}>
        <Workspace />
      </Suspense>
    </AuthGate>
  );
}

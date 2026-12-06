import { AuthGate } from "./features/auth/AuthGate";
import { SharedDocumentPage } from "./features/sharing/SharedDocumentPage";
import { Workspace } from "./features/workspace/Workspace";

function readShareToken() {
  return new URLSearchParams(location.search).get("share")?.trim() || "";
}

export default function App() {
  const shareToken = readShareToken();

  if (shareToken) {
    return <SharedDocumentPage token={shareToken} />;
  }

  return (
    <AuthGate>
      <Workspace />
    </AuthGate>
  );
}

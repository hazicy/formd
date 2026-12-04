import { AuthGate } from './features/auth/AuthGate';
import { Workspace } from './features/workspace/Workspace';

export default function App() {
  return (
    <AuthGate>
      <Workspace />
    </AuthGate>
  );
}

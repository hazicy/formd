import {
  captureSelection,
  resolveSelection,
  type ConnectionStatus,
  type DocumentSession,
  type FormdApi,
  type PersistenceStatus,
} from '@formd/client';
import type { PresenceMember, RelativeSelection } from '@formd/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { TextEditResult, TextSelection } from './commands';

export function useYjsTextBridge(client: FormdApi, documentId: string) {
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [persistenceStatus, setPersistenceStatus] =
    useState<PersistenceStatus>('saving');
  const [members, setMembers] = useState<readonly PresenceMember[]>([]);
  const [connectionId, setConnectionId] = useState('');
  // Controlled selection is only set on programmatic/remote updates, then cleared
  // on the next native selection event so it never fights user cursor movement.
  const [forcedSelection, setForcedSelection] = useState<
    TextSelection | undefined
  >(undefined);

  const sessionRef = useRef<DocumentSession | null>(null);
  const textRef = useRef('');
  const selectionRef = useRef<TextSelection>({ start: 0, end: 0 });
  const relativeSelectionRef = useRef<RelativeSelection | null>(null);
  const presenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const active = client.connect(documentId);
    sessionRef.current = active;

    const handleDocUpdate = (_update: Uint8Array, origin: unknown) => {
      if (!active.isRemoteOrigin(origin)) return;
      const remoteText = active.text.toString();
      if (remoteText === textRef.current) return;
      textRef.current = remoteText;
      setValue(remoteText);

      if (relativeSelectionRef.current) {
        const resolved = resolveSelection(
          active.text,
          relativeSelectionRef.current,
        );
        if (resolved) {
          const nextSel = {
            start: Math.min(resolved.anchor, resolved.head),
            end: Math.max(resolved.anchor, resolved.head),
          };
          selectionRef.current = nextSel;
          setForcedSelection(nextSel);
        }
      }
    };

    active.doc.on('update', handleDocUpdate);
    const unsubscribe = active.subscribe(() => {
      setStatus(active.status);
      setPersistenceStatus(active.persistenceStatus);
      setConnectionId(active.connectionId);
    });
    const unsubscribePresence = active.subscribePresence(() => {
      setMembers(active.members);
      setConnectionId(active.connectionId);
    });

    return () => {
      active.doc.off('update', handleDocUpdate);
      unsubscribe();
      unsubscribePresence();
      active.destroy();
      if (sessionRef.current === active) sessionRef.current = null;
      if (presenceTimerRef.current) {
        clearTimeout(presenceTimerRef.current);
        presenceTimerRef.current = null;
      }
    };
  }, [client, documentId]);

  const handleChangeText = useCallback(
    (next: string) => {
      if (forcedSelection) setForcedSelection(undefined);
      textRef.current = next;
      setValue(next);
      sessionRef.current?.replace(next);
    },
    [forcedSelection],
  );

  const handleSelectionChange = useCallback(
    (next: TextSelection) => {
      selectionRef.current = next;
      if (forcedSelection) setForcedSelection(undefined);

      const active = sessionRef.current;
      if (!active) return;
      const rel = captureSelection(active.text, next.start, next.end);
      relativeSelectionRef.current = rel;

      if (presenceTimerRef.current) clearTimeout(presenceTimerRef.current);
      presenceTimerRef.current = setTimeout(() => {
        active.setSelection(rel);
      }, 120);
    },
    [forcedSelection],
  );

  const applyEdit = useCallback(
    (transform: (text: string, selection: TextSelection) => TextEditResult) => {
      const result = transform(textRef.current, selectionRef.current);
      textRef.current = result.text;
      selectionRef.current = result.selection;
      setValue(result.text);
      setForcedSelection(result.selection);

      const active = sessionRef.current;
      if (!active) return;
      active.replace(result.text);
      const rel = captureSelection(
        active.text,
        result.selection.start,
        result.selection.end,
      );
      relativeSelectionRef.current = rel;
      active.setSelection(rel);
    },
    [],
  );

  const jumpToMember = useCallback((member: PresenceMember) => {
    const active = sessionRef.current;
    if (!active || !member.selection) return false;
    const resolved = resolveSelection(active.text, member.selection);
    if (!resolved) return false;
    const nextSel = {
      start: Math.min(resolved.anchor, resolved.head),
      end: Math.max(resolved.anchor, resolved.head),
    };
    selectionRef.current = nextSel;
    setForcedSelection(nextSel);
    return true;
  }, []);

  const getContent = useCallback(() => textRef.current, []);

  return {
    value,
    status,
    persistenceStatus,
    members,
    connectionId,
    forcedSelection,
    getContent,
    handleChangeText,
    handleSelectionChange,
    applyEdit,
    jumpToMember,
  };
}

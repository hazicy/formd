import {
  captureSelection,
  resolveSelection,
  type ConnectionStatus,
  type DocumentSession,
  type FormdApi,
  type PersistenceStatus,
} from '@formd/client';
import type {
  PresenceMember,
  PresenceUser,
  RelativeSelection,
} from '@formd/shared';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type {
  EnrichedMarkdownTextInputInstance,
  StyleState,
} from 'react-native-enriched-markdown';
import {
  buildOffsetMap,
  markdownToApproxPlainText,
  type TextRange,
} from './markdownOffsetMap';

export const EMPTY_STYLE_STATE: StyleState = {
  bold: { isActive: false },
  italic: { isActive: false },
  underline: { isActive: false },
  strikethrough: { isActive: false },
  spoiler: { isActive: false },
  link: { isActive: false, destination: '' },
  heading: { isActive: false, level: 1 },
  unorderedList: { isActive: false, depth: 0 },
  orderedList: { isActive: false, depth: 0 },
};

export function useEnrichedDocumentSession(
  client: FormdApi,
  documentId: string,
  editorRef: RefObject<EnrichedMarkdownTextInputInstance | null>,
  user?: PresenceUser,
) {
  const [session, setSession] = useState<DocumentSession | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [plainText, setPlainText] = useState('');
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [persistenceStatus, setPersistenceStatus] =
    useState<PersistenceStatus>('saving');
  const [members, setMembers] = useState<readonly PresenceMember[]>([]);
  const [connectionId, setConnectionId] = useState('');
  const [plainSelection, setPlainSelection] = useState<TextRange>({
    start: 0,
    end: 0,
  });
  const [styleState, setStyleState] = useState<StyleState>(EMPTY_STYLE_STATE);

  const sessionRef = useRef<DocumentSession | null>(null);
  const markdownRef = useRef('');
  const plainTextRef = useRef('');
  const plainSelectionRef = useRef<TextRange>({ start: 0, end: 0 });
  const relativeSelectionRef = useRef<RelativeSelection | null>(null);
  const presenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const offsetMap = useMemo(
    () => buildOffsetMap(markdown, plainText),
    [markdown, plainText],
  );

  const markdownSelection = useMemo(
    () => offsetMap.plainRangeToMarkdown(plainSelection),
    [offsetMap, plainSelection],
  );

  const charCount = useMemo(() => {
    if (plainText.length > 0 || markdown.length === 0) return plainText.length;
    return markdownToApproxPlainText(markdown).length;
  }, [markdown, plainText]);

  useEffect(() => {
    const active = client.connect(documentId, user);
    sessionRef.current = active;
    queueMicrotask(() => {
      if (sessionRef.current === active) setSession(active);
    });

    const applyRemoteMarkdown = (remoteMarkdown: string) => {
      if (remoteMarkdown === markdownRef.current) return;
      markdownRef.current = remoteMarkdown;
      plainTextRef.current = '';
      setMarkdown(remoteMarkdown);
      setPlainText('');
      editorRef.current?.setValue(remoteMarkdown);

      if (relativeSelectionRef.current) {
        const resolved = resolveSelection(
          active.text,
          relativeSelectionRef.current,
        );
        if (resolved) {
          const mdRange: TextRange = {
            start: Math.min(resolved.anchor, resolved.head),
            end: Math.max(resolved.anchor, resolved.head),
          };
          const nextMap = buildOffsetMap(remoteMarkdown, '');
          const nextPlainSel = nextMap.markdownRangeToPlain(mdRange);
          plainSelectionRef.current = nextPlainSel;
          setPlainSelection(nextPlainSel);
          editorRef.current?.setSelection(nextPlainSel.start, nextPlainSel.end);
        }
      }
    };

    const handleDocUpdate = (_update: Uint8Array, origin: unknown) => {
      if (!active.isRemoteOrigin(origin)) return;
      applyRemoteMarkdown(active.text.toString());
    };

    active.doc.on('update', handleDocUpdate);
    if (active.text.length > 0) {
      applyRemoteMarkdown(active.text.toString());
    }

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
      if (sessionRef.current === active) {
        sessionRef.current = null;
        setSession(null);
      }
      if (presenceTimerRef.current) {
        clearTimeout(presenceTimerRef.current);
        presenceTimerRef.current = null;
      }
    };
    // Intentionally reconnect only when client or documentId changes; profile updates sync via setUser below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, documentId]);

  useEffect(() => {
    if (user && sessionRef.current) {
      try {
        sessionRef.current.setUser(user);
      } catch {
        // Ignore invalid intermediate profile
      }
    }
  }, [user]);

  const handleChangeMarkdown = useCallback((nextMarkdown: string) => {
    if (nextMarkdown === markdownRef.current) return;
    markdownRef.current = nextMarkdown;
    setMarkdown(nextMarkdown);
    sessionRef.current?.replace(nextMarkdown);
  }, []);

  const handleChangeText = useCallback((nextPlain: string) => {
    if (nextPlain === plainTextRef.current) return;
    plainTextRef.current = nextPlain;
    setPlainText(nextPlain);
  }, []);

  const handleSelectionChange = useCallback((nextPlainSel: TextRange) => {
    plainSelectionRef.current = nextPlainSel;
    setPlainSelection((prev) =>
      prev.start === nextPlainSel.start && prev.end === nextPlainSel.end
        ? prev
        : nextPlainSel,
    );

    const active = sessionRef.current;
    if (!active) return;

    const currentMap = buildOffsetMap(
      markdownRef.current,
      plainTextRef.current,
    );
    const mdRange = currentMap.plainRangeToMarkdown(nextPlainSel);
    const rel = captureSelection(active.text, mdRange.start, mdRange.end);
    relativeSelectionRef.current = rel;

    if (presenceTimerRef.current) clearTimeout(presenceTimerRef.current);
    presenceTimerRef.current = setTimeout(() => {
      active.setSelection(rel);
    }, 120);
  }, []);

  const handleStateChange = useCallback((nextState: StyleState) => {
    setStyleState(nextState);
  }, []);

  const locateAnchor = useCallback(
    (anchor: RelativeSelection | null): boolean => {
      const active = sessionRef.current;
      if (!active || !anchor) return false;
      const resolved = resolveSelection(active.text, anchor);
      if (!resolved) return false;
      const mdRange: TextRange = {
        start: Math.min(resolved.anchor, resolved.head),
        end: Math.max(resolved.anchor, resolved.head),
      };
      const currentMap = buildOffsetMap(
        markdownRef.current,
        plainTextRef.current,
      );
      const nextPlainSel = currentMap.markdownRangeToPlain(mdRange);
      plainSelectionRef.current = nextPlainSel;
      setPlainSelection(nextPlainSel);
      editorRef.current?.focus();
      editorRef.current?.setSelection(nextPlainSel.start, nextPlainSel.end);
      return true;
    },
    [editorRef],
  );

  const jumpToMember = useCallback(
    (member: PresenceMember) => locateAnchor(member.selection),
    [locateAnchor],
  );

  const getContent = useCallback(() => markdownRef.current, []);

  const getSelectedPlainText = useCallback((range?: TextRange) => {
    const target = range ?? plainSelectionRef.current;
    const text =
      plainTextRef.current.length > 0 || markdownRef.current.length === 0
        ? plainTextRef.current
        : markdownToApproxPlainText(markdownRef.current);
    const start = Math.max(0, Math.min(target.start, target.end, text.length));
    const end = Math.max(
      start,
      Math.min(Math.max(target.start, target.end), text.length),
    );
    return text.slice(start, end);
  }, []);

  const mapPlainRangeToMarkdown = useCallback((range: TextRange): TextRange => {
    const currentMap = buildOffsetMap(
      markdownRef.current,
      plainTextRef.current,
    );
    return currentMap.plainRangeToMarkdown(range);
  }, []);

  return {
    session,
    markdown,
    plainText,
    offsetMap,
    charCount,
    status,
    persistenceStatus,
    members,
    connectionId,
    plainSelection,
    markdownSelection,
    styleState,
    getContent,
    getSelectedPlainText,
    mapPlainRangeToMarkdown,
    handleChangeMarkdown,
    handleChangeText,
    handleSelectionChange,
    handleStateChange,
    locateAnchor,
    jumpToMember,
  };
}

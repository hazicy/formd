import { useLocalSearchParams } from 'expo-router';
import {
  CollectionScreen,
  type CollectionKind,
} from '../../components/CollectionScreen';

export default function CollectionRoute() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const safeKind: CollectionKind =
    kind === 'recent' || kind === 'uncategorized' ? kind : 'all';
  return <CollectionScreen kind={safeKind} />;
}

import { useLocalSearchParams } from 'expo-router';
import { CollectionScreen } from '../../components/CollectionScreen';

export default function FolderRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CollectionScreen kind="folder" folderId={id} />;
}

import { Text } from '@mantine/core';
import { UploadOfferDialog } from '../../components/UploadOfferDialog';
import { dismissScanUpload, uploadOfferedScan, useScanUploadStore } from './uploadLocalScan';

export function LocalScanUploadOffer() {
  const { offer, isUploading, problem } = useScanUploadStore();
  if (!offer) return null;
  return (
    <UploadOfferDialog
      name={offer.name}
      testId="scan-upload-offer"
      isUploading={isUploading}
      problem={problem}
      onUpload={uploadOfferedScan}
      onDismiss={dismissScanUpload}
    >
      <Text size="xs" c="dimmed">
        {offer.files.length === 1 ? 'The file is' : 'The files are'} stored under Assets in your account. When the
        tiles are ready they replace this layer, which is then saved with projects and can be shared.
      </Text>
    </UploadOfferDialog>
  );
}

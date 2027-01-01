import { Text } from '@mantine/core';
import { UploadOfferDialog } from '../../components/UploadOfferDialog';
import { useRasterUploadStore } from './uploadOffer';

export function RasterUploadOffer() {
  const { offers, isUploading, problem, dismiss, upload } = useRasterUploadStore();
  const [raster] = offers;
  if (!raster) return null;

  return (
    <UploadOfferDialog
      name={raster.name}
      testId="raster-upload-offer"
      isUploading={isUploading}
      problem={problem}
      onUpload={upload}
      onDismiss={dismiss}
    >
      {raster.reason && <Text size="sm">{raster.reason}</Text>}
      <Text size="xs" c="dimmed">
        {raster.reason ? 'The server draws files of any size. ' : 'The layer is then saved with projects and can be shared. '}
        The file is stored under Assets in your account.
      </Text>
    </UploadOfferDialog>
  );
}

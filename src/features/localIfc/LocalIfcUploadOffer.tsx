import { Text } from '@mantine/core';
import { UploadOfferDialog } from '../../components/UploadOfferDialog';
import { dismissIfcUpload, uploadOfferedIfc, useIfcUploadStore } from './uploadLocalIfc';

export function LocalIfcUploadOffer() {
  const { offer, isUploading, problem } = useIfcUploadStore();
  if (!offer) return null;
  return (
    <UploadOfferDialog
      name={offer.name}
      testId="ifc-upload-offer"
      isUploading={isUploading}
      problem={problem}
      onUpload={uploadOfferedIfc}
      onDismiss={dismissIfcUpload}
    >
      <Text size="xs" c="dimmed">
        The file is stored under Assets in your account, with your property edits. When its tiles are ready they replace
        this layer, which is then saved with projects and can be shared. Issues stay in this browser, download them as a
        BCF first if you need them.
      </Text>
    </UploadOfferDialog>
  );
}

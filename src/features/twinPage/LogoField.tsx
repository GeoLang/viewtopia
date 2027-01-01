import { useEffect, useState } from 'react';
import { Button, FileButton, Group, Text } from '@mantine/core';
import { IconPhoto } from '@tabler/icons-react';
import { getProjectAttachmentDataUrl, uploadProjectAttachment } from '../../projects/api';
import { PAGE_FILE } from './content';
import type { SavePage } from './useTwinDraft';

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MOST_PIXELS_A_SIDE = 512;

async function redrawnAsPng(file: File): Promise<string> {
  if (!LOGO_TYPES.includes(file.type)) throw new Error('Choose a PNG, JPEG or WebP image.');
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MOST_PIXELS_A_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw the image.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

interface LogoFieldProps {
  projectId: string;
  logo: string | undefined;
  isSaving: boolean;
  save: SavePage;
}

export function LogoField({ projectId, logo, isSaving, save }: LogoFieldProps) {
  const [picture, setPicture] = useState<{ logo: string; dataUrl: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const showProblem = (failure: unknown) => setProblem(failure instanceof Error ? failure.message : String(failure));

  useEffect(() => {
    if (!logo) return;
    let isCurrent = true;
    getProjectAttachmentDataUrl(projectId, logo).then(
      (dataUrl) => isCurrent && setPicture({ logo, dataUrl }),
      (failure: unknown) => isCurrent && setProblem(failure instanceof Error ? failure.message : String(failure)),
    );
    return () => {
      isCurrent = false;
    };
  }, [projectId, logo]);

  const upload = async (file: File | null) => {
    if (!file) return;
    setProblem(null);
    setIsUploading(true);
    try {
      const uploaded = await uploadProjectAttachment(projectId, 'logo.png', await redrawnAsPng(file), PAGE_FILE);
      await save((page) => ({ ...page, logo: uploaded }));
    } catch (failure) {
      showProblem(failure);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <>
      <Group gap="xs">
        {logo && picture?.logo === logo && <img src={picture.dataUrl} alt="Logo" style={{ maxHeight: 32, maxWidth: 120 }} />}
        <FileButton onChange={(file) => void upload(file)} accept={LOGO_TYPES.join()}>
          {(props) => (
            <Button {...props} size="xs" variant="default" leftSection={<IconPhoto size={14} />} loading={isUploading} disabled={isSaving}>
              {logo ? 'Replace logo' : 'Add a logo'}
            </Button>
          )}
        </FileButton>
        {logo && (
          <Button size="xs" variant="subtle" color="red" disabled={isSaving} onClick={() => void save(({ logo: _removed, ...page }) => page)}>
            Remove logo
          </Button>
        )}
      </Group>
      {problem && (
        <Text size="xs" c="red">
          {problem}
        </Text>
      )}
    </>
  );
}

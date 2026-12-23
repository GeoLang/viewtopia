import { useState } from 'react';
import { Alert, Button, Center, Text } from '@mantine/core';
import { useAppStore } from '../store/app';
import { browserShowsWebglPictures } from '../viewer/webglPictures';

export function NoWebglNotice() {
  const [showsPictures] = useState(browserShowsWebglPictures);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  if (showsPictures) return null;
  return (
    <Center pos="absolute" inset={0} p="md" style={{ zIndex: 2, pointerEvents: 'none' }}>
      <Alert
        color="yellow"
        variant="filled"
        maw={440}
        title="This browser cannot show the 3D map"
        style={{ pointerEvents: 'auto' }}
      >
        <Text size="sm" mb="sm">
          Turn on graphics acceleration in the browser settings and undo any graphics flags you
          changed, such as Vulkan. Then restart the browser. The 2D map works without it.
        </Text>
        <Button size="xs" color="dark" onClick={() => setActiveTab('map')}>
          Open the 2D map
        </Button>
      </Alert>
    </Center>
  );
}

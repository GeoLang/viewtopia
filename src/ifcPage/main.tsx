import '@mantine/core/styles.css';
import '../global.css';

import { createRoot } from 'react-dom/client';
import { MantineProvider } from '@mantine/core';
import { theme } from '../theme';
import { IfcPage } from './IfcPage';

const container = document.getElementById('ifc-root');
if (!container) throw new Error('The page has no ifc-root element.');
createRoot(container).render(
  <MantineProvider theme={theme} forceColorScheme="dark">
    <IfcPage />
  </MantineProvider>,
);

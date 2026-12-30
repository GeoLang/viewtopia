import '@mantine/core/styles.css';
import '../global.css';

import { createRoot } from 'react-dom/client';
import { MantineProvider, v8CssVariablesResolver } from '@mantine/core';
import { theme } from '../theme';
import { ScanPage } from './ScanPage';

const container = document.getElementById('scan-root');
if (!container) throw new Error('The page has no scan-root element.');
createRoot(container).render(
  <MantineProvider theme={theme} cssVariablesResolver={v8CssVariablesResolver} forceColorScheme="dark">
    <ScanPage />
  </MantineProvider>,
);

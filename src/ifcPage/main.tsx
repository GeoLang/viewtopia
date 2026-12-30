import '@mantine/core/styles.css';
import '../global.css';

import { createRoot } from 'react-dom/client';
import { MantineProvider, v8CssVariablesResolver } from '@mantine/core';
import { theme } from '../theme';
import { IfcPage } from './IfcPage';

const container = document.getElementById('ifc-root');
if (!container) throw new Error('The page has no ifc-root element.');
createRoot(container).render(
  <MantineProvider theme={theme} cssVariablesResolver={v8CssVariablesResolver} forceColorScheme="dark">
    <IfcPage />
  </MantineProvider>,
);

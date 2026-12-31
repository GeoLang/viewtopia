import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/spotlight/styles.css';
import './global.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { takeAccountLink } from './features/auth/accountLink';
import { takeStartedSignOn } from './features/auth/startedSignOn';
import { isStoryPresenterRequested } from './lib/storyPresenter';
import { twinPageAddress } from './lib/twinPageAddress';

type AccountLink = ReturnType<typeof takeAccountLink>;
type StartedSignOn = ReturnType<typeof takeStartedSignOn>;

// the views load late, so the presenter window never pulls in the viewer
async function view(accountLink: AccountLink, startedSignOn: StartedSignOn) {
  if (isStoryPresenterRequested()) {
    const { StoryPresenterView } = await import('./components/StoryPresenterView');
    return <StoryPresenterView />;
  }
  const twinPage = twinPageAddress();
  if (twinPage !== null) {
    const { TwinPage } = await import('./features/twinPage/TwinPage');
    return <TwinPage address={twinPage} />;
  }
  const { App } = await import('./App');
  // App's imports register the built-in plugins, so an installed plugin
  // can never claim an id the build already owns
  const { loadInstalledPlugins } = await import('./plugins/runtime/manager');
  loadInstalledPlugins();
  const { openAccountLink } = await import('./features/auth/openAccountLink');
  await openAccountLink(accountLink, startedSignOn);
  return <App />;
}

const container = document.getElementById('react-root');
if (container) {
  const accountLink = takeAccountLink();
  const startedSignOn = takeStartedSignOn();
  const root = createRoot(container);
  view(accountLink, startedSignOn)
    .then((element) => root.render(<StrictMode>{element}</StrictMode>))
    .catch((failure: unknown) => {
      document.documentElement.dataset.failed = '';
      throw failure;
    });
}

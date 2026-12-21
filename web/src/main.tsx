import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { registerServiceWorker } from './lib/offline';
import { watchForNewVersion } from './lib/updates';

registerServiceWorker();
watchForNewVersion();

createRoot(document.getElementById('root')!).render(<App />);

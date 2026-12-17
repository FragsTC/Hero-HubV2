// Which Settings page this device shows: ?settings=old brings back the previous one (js/settings.js) for one release.
import { pageMode } from '../lib/page-mode.js';
export const { mode, reactOn, setMode } = pageMode('settings', 'hq-rsettings');

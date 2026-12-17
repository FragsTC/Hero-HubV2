// Which Team Directory this device shows: ?profiles=old brings back the previous one (js/app.js, js/team-admin.js)
// for one release; ?profiles=new turns the React page back on.
import { pageMode } from '../lib/page-mode.js';
export const { mode, reactOn, setMode } = pageMode('profiles', 'hq-rprofiles');

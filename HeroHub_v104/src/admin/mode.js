// Which Admin page this device shows: ?admin=old brings back the previous one (js/app.js adminDashboardLoad,
// js/team-admin.js, js/content.js) for one release; ?admin=new turns the React page back on.
import { pageMode } from '../lib/page-mode.js';
export const { mode, reactOn, setMode } = pageMode('admin', 'hq-radmin');

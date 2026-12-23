// The pictures. They are loaded only on computers, one room at a time, and never kept for offline use (the service
// worker's list has no webp files), so a phone never downloads them. How they are made: see README.md here.
import outD from './img/outD.webp'; import outE from './img/outE.webp'; import outR from './img/outR.webp';
import offD from './img/offD.webp'; import offE from './img/offE.webp'; import offR from './img/offR.webp';
import outDl from './img/outDl.webp'; import outEl from './img/outEl.webp'; import outRl from './img/outRl.webp';
import offDl from './img/offDl.webp'; import offEl from './img/offEl.webp'; import offRl from './img/offRl.webp';
import gar from './img/gar.webp'; import garl from './img/garl.webp'; import garempty from './img/garempty.webp';
import lshut from './img/lshut.webp'; import lshutl from './img/lshutl.webp'; import lopen from './img/lopen.webp';
import brk from './img/brk.webp'; import brk0 from './img/brk0.webp'; import brk0l from './img/brk0l.webp';
import sal from './img/sal.webp'; import sall from './img/sall.webp';
import shelves from './img/shelves.webp'; import shelvesl from './img/shelvesl.webp';

// A supply's picture: every bay full of that kind of container, at one of three levels. Only the bay it stands in shows.
const stock = import.meta.glob('./img/stock/*.webp', { eager: true, query: '?url', import: 'default' });
export const stockImg = (kind, level) => stock['./img/stock/' + kind + level + '.webp'] || stock['./img/stock/box' + level + '.webp'];

export function pictureOf(room, sky) {
  if (room === 'out') return { D: [outD, outDl], E: [outE, outEl], R: [outR, outRl] }[sky];
  if (room === 'office') return { D: [offD, offDl], E: [offE, offEl], R: [offR, offRl] }[sky];
  return { supply: [shelves, shelvesl], garage: [gar, garl], lockers: [lshut, lshutl], breakroom: [brk0, brk0l], sales: [sal, sall] }[room];
}
export const OVER = { emptyBay: garempty, openLocker: lopen, notes: brk };
export const allOf = sky => ['office', 'supply', 'garage', 'lockers', 'breakroom', 'sales'].map(r => pictureOf(r, sky)[0]).concat([garempty, lopen, brk]);

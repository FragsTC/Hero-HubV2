// The containers in the supply room, drawn from standard sizes (10 units to an inch). Each stands on y = 0 and goes up.
// Order matters: the liquid is behind the hoops and label, bin contents are behind the bin's front lip, and handles pass
// through the ears that hold them. Look at every joint at 4x after a change here.
import React, { useId } from 'react';
import * as m from 'motion/react-m';
import { SPRING } from './parts.jsx';
import { DRUM } from './shelf.js';

export function ArtDefs() {
  const g = (id, x2, y2, stops) => <linearGradient id={'sr-' + id} x1="0" y1="0" x2={x2} y2={y2}>{stops.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}</linearGradient>;
  return (
    <svg width="0" height="0" className="sr-defs" aria-hidden="true"><defs>
      {g('hdpe', 1, 0, [[0, '#D3DAE0'], [0.3, '#FBFCFD'], [0.75, '#EDF1F4'], [1, '#C9D2DB']])}
      {g('pail', 1, 0, [[0, '#CBD3DA'], [0.35, '#FFFFFF'], [1, '#C3CCD4']])}
      {g('post', 1, 0, [[0, '#6F7A86'], [0.45, '#C9D0D6'], [1, '#7C8792']])}
      {g('beam', 0, 1, [[0, '#D5DBE1'], [0.5, '#A7AFB7'], [1, '#7C8792']])}
      {g('kraft', 0, 1, [[0, '#D2AC76'], [1, '#B8915C']])}
    </defs></svg>
  );
}

// Liquid inside a container: clipped to its walls, it moves down as the level drops. level is 0 to 1.
function Liquid({ clip, x, w, h, bottom, level, color, opacity }) {
  const id = 'srq' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <g clipPath={'url(#' + id + ')'}>
      <clipPath id={id}>{clip}</clipPath>
      <m.rect x={x} width={w} height={h} fill={color} opacity={opacity || 0.5} initial={false} animate={{ y: -bottom - h * Math.max(0, Math.min(1, level)) }} transition={SPRING} />
    </g>
  );
}

// ---------- 55 gallon drum on a spill tray ----------
const HAZARD = /sodium hypo|\bsh\b|bleach|acid|hypochlor/i;
function DrumLabel({ name }) {
  const pct = (String(name).match(/\d+(\.\d+)?\s*%/) || [''])[0];
  if (!HAZARD.test(name)) {
    const w = String(name).split(/\s+/), a = w.slice(0, 2).join(' '), b = w.slice(2, 4).join(' ');
    return <><text x="30" y="-184" fontSize="15" fontWeight="800" fill="#1B1F24">{a.slice(0, 16)}</text><text x="30" y="-165" fontSize="15" fontWeight="800" fill="#1B1F24">{b.slice(0, 16)}</text><text x="28" y="-138" fontSize="12" fontWeight="600" fill="#1B1F24">55 gal</text></>;
  }
  const sh = !/acid/i.test(name);
  return (
    <>
      <path d="M53 -214L83 -184L53 -154L23 -184Z" fill="#fff" stroke="#D32F2F" strokeWidth="3.5" />
      <g transform="translate(53 -184)" fill="#1B1F24">
        <path d="M-15 -9L-4 -13L-3 -10L-14 -6Z" /><path d="M15 -9L4 -13L3 -10L14 -6Z" />
        <path d="M-4 -8q-1.6 2.6 0 3.6q1.6 -1 0 -3.6ZM-6 -2q-1.6 2.6 0 3.6q1.6 -1 0 -3.6ZM4 -8q-1.6 2.6 0 3.6q1.6 -1 0 -3.6ZM6 -2q-1.6 2.6 0 3.6q1.6 -1 0 -3.6Z" />
        <path d="M-19 4H-9L-7 6.5L-5 4H-2V8H-15Z" /><path d="M2 7L5 4.5L7 6L9 4L19 4L14 9.5H4Z" />
      </g>
      <text x="90" y="-193" fontSize="15" fontWeight="800" fill="#1B1F24">{sh ? 'Sodium' : String(name).split(/\s+/)[0].slice(0, 9)}</text>
      <text x="90" y="-176" fontSize="15" fontWeight="800" fill="#1B1F24">{sh ? 'hypo.' : 'acid'}</text>
      <text x="90" y="-159" fontSize="13" fontWeight="700" fill="#1B1F24">{pct}</text>
      <text x="28" y="-138" fontSize="12" fontWeight="600" fill="#1B1F24">Corrosive, 55 gal</text>
    </>
  );
}
export function Drum({ x, gal, n, name }) {
  const use = gal > 0 && gal < DRUM, bg = use ? '#FFC65C' : gal ? '#FFFFFF' : '#B3311D', ink = gal ? '#10202E' : '#FFFFFF';
  return (
    <g transform={'translate(' + x + ' 376)'} data-sr-drum={gal}>
      <ellipse cx="115" cy="29" rx="126" ry="7" fill="#050C16" opacity=".6" />
      {[46, 158].map(k => <rect key={k} x={k} y="-358" width="26" height="11" rx="2" fill="#5F6B77" stroke="#8894A1" />)}
      <rect y="-345" width="230" height="345" rx="16" fill="url(#sr-hdpe)" stroke="#AEB8C2" strokeWidth="2" />
      <Liquid clip={<rect x="4" y="-341" width="222" height="335" rx="12" />} x="4" w="222" h={330} bottom={6} level={gal / DRUM} color="#BDBB3A" />
      <rect x="-3" y="-350" width="236" height="12" rx="5" fill="#E3E8EC" stroke="#AEB8C2" strokeWidth="1.5" />
      <rect x="-3" y="-12" width="236" height="12" rx="5" fill="#D3DAE0" stroke="#AEB8C2" strokeWidth="1.5" />
      {[-240, -120].map(k => <rect key={k} x="-3" y={k} width="236" height="10" rx="5" fill="#E3E8EC" stroke="#AEB8C2" strokeWidth="1.5" />)}
      <rect x="18" y="-222" width="152" height="92" rx="3" fill="#fff" stroke="#AEB8C2" />
      <DrumLabel name={name} />
      <rect x="188" y="-336" width="30" height="322" rx="2" fill="#fff" opacity=".92" />
      <path d="M188 -306h9M188 -246h9M188 -186h9M188 -126h9M188 -66h9M188 -276h5M188 -216h5M188 -156h5M188 -96h5M188 -36h5" stroke="#1B1F24" strokeWidth="1.5" />
      {[50, 40, 30, 20, 10].map(k => <text key={k} x="200" y={-k * 6 - 2} fontSize="12" fontWeight="700" fill="#1B1F24">{k}</text>)}
      <rect x="-7" y="-4" width="244" height="32" rx="4" fill="#1B1F24" /><rect x="-7" y="-4" width="244" height="5" rx="2" fill="#343B44" />
      <rect x="8" y="4" width="214" height="20" rx="3" fill={bg} />
      <text x="16" y="19" fontSize="14" fontWeight="700" fill={ink}>{'Drum ' + n + (use ? ', in use' : gal ? '' : ', empty')}</text>
      <text x="214" y="19" textAnchor="end" fontSize="14" fontWeight="700" fill={ink}>{gal} gal</text>
    </g>
  );
}
// Where a drum will stand, before the supply has been added.
export function DrumSpot({ x, n }) {
  return (
    <g transform={'translate(' + x + ' 376)'}>
      <rect x="4" y="-346" width="222" height="340" rx="16" fill="none" stroke="#5C7391" strokeWidth="2" strokeDasharray="9 9" />
      <text x="115" y="-170" textAnchor="middle" fontSize="17" fontWeight="600" fill="#A9BBD0">Drum {n}</text>
      <rect x="-7" y="-4" width="244" height="32" rx="4" fill="#1B1F24" /><rect x="-7" y="-4" width="244" height="5" rx="2" fill="#343B44" />
    </g>
  );
}

// ---------- on the shelves ----------
const LIQ = { soap: '#1487D0', other: '#C98A1B' };
const HUES = ['#0074BA', '#00806F', '#B8285F', '#8A5A00', '#5B4BB0'];
const lines = (x, y, w, n) => Array.from({ length: n }, (_, i) => <path key={i} d={'M' + x + ' ' + (y + i * 8) + 'h' + (i === n - 1 ? w * 0.6 : w)} stroke="#AEB8C2" strokeWidth="1.6" />);

function Jug({ level, color }) {
  const body = 'M5 0H50Q55 0 55 -5V-80Q55 -90 48 -95L31 -104V-110H14V-104L7 -98Q0 -93 0 -84V-5Q0 0 5 0Z';
  return (
    <g>
      <path d={body} fill="url(#sr-hdpe)" stroke="#AEB8C2" strokeWidth="1.5" strokeLinejoin="round" />
      <Liquid clip={<path d={body} />} x="2" w="51" h={88} bottom={2} level={level} color={color} opacity={0.55} />
      <path d="M35 -90Q46 -88 48 -78V-64Q41 -62 37 -70Z" fill="#12233A" stroke="#AEB8C2" strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="13" y="-119" width="19" height="10" rx="2" fill="#F7F9FA" stroke="#8894A1" /><path d="M17 -118v8M20.5 -118v8M24 -118v8M27.5 -118v8" stroke="#AEB8C2" />
      <rect x="6" y="-56" width="43" height="40" rx="1.5" fill="#fff" stroke="#C3CCD4" strokeWidth=".8" /><rect x="6" y="-56" width="43" height="10" fill="#0074BA" />{lines(11, -38, 33, 3)}
    </g>
  );
}
function Carboy({ level, color, hue }) {
  return (
    <g>
      <rect x="40" y="-143" width="60" height="22" rx="9" fill="#DDE3E8" stroke="#AEB8C2" strokeWidth="1.5" /><rect x="50" y="-137" width="40" height="8" rx="4" fill="#12233A" />
      <rect y="-126" width="110" height="126" rx="12" fill="url(#sr-hdpe)" stroke="#AEB8C2" strokeWidth="1.5" />
      <Liquid clip={<rect x="3" y="-123" width="104" height="120" rx="9" />} x="3" w="104" h={112} bottom={3} level={level} color={color} />
      <rect x="13" y="-134" width="20" height="9" fill="#DDE3E8" stroke="#AEB8C2" /><rect x="10" y="-144" width="26" height="12" rx="3" fill="#F5C542" stroke="#9A7420" />
      <path d="M8 -100H102M8 -28H102" stroke="#AEB8C2" opacity=".8" />
      <rect x="24" y="-88" width="62" height="48" rx="2" fill="#fff" stroke="#C3CCD4" strokeWidth=".8" /><rect x="24" y="-88" width="62" height="11" fill={hue} />{lines(31, -66, 48, 3)}
    </g>
  );
}
function Pail({ hue }) {
  return (
    <g transform="translate(5 0)">
      <path d="M9 0H111L120 -126H0Z" fill="url(#sr-pail)" stroke="#AEB8C2" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M2 -100H118M4 -88H116" stroke="#C3CCD4" strokeWidth="1.5" />
      <path d="M1 -112Q60 -24 119 -112" fill="none" stroke="#7C8792" strokeWidth="2.6" />
      <rect x="43" y="-73" width="34" height="10" rx="5" fill="#F7F9FA" stroke="#8894A1" />
      <rect x="-5" y="-119" width="11" height="14" rx="2" fill="#E3E8EC" stroke="#8894A1" /><rect x="114" y="-119" width="11" height="14" rx="2" fill="#E3E8EC" stroke="#8894A1" />
      <rect x="-4" y="-140" width="128" height="15" rx="4" fill="#E9EDF0" stroke="#AEB8C2" strokeWidth="1.5" /><path d="M-2 -130H122" stroke="#C3CCD4" />
      <rect x="30" y="-56" width="60" height="42" rx="2" fill="#fff" stroke="#C3CCD4" strokeWidth=".8" /><rect x="30" y="-56" width="60" height="10" fill={hue} />{lines(37, -37, 46, 3)}
    </g>
  );
}
function Sack({ hue }) {
  return (
    <g>
      <path d="M4 -3Q0 -15 4 -28Q30 -33 58 -31Q90 -33 112 -28Q117 -15 112 -3Q84 1 58 -1Q28 1 4 -3Z" fill="#EFE6D2" stroke="#B9A57C" strokeWidth="1.2" />
      <path d="M10 -27V-4M106 -27V-4" stroke="#B9A57C" strokeWidth="1.4" strokeDasharray="3 2.4" />
      <rect x="32" y="-25" width="52" height="18" rx="1.5" fill={hue} /><path d="M39 -18.5h38M39 -13.5h24" stroke="#fff" strokeWidth="2" />
    </g>
  );
}
function Box({ hue }) {
  return (
    <g>
      <rect y="-52" width="86" height="52" rx="2" fill="url(#sr-kraft)" stroke="#8E6E3F" strokeWidth="1.2" /><rect x="36" y="-52" width="14" height="15" fill="#E7D7B2" opacity=".85" /><path d="M0 -49H86" stroke="#8E6E3F" />
      <rect x="13" y="-33" width="60" height="24" rx="1.5" fill="#fff" stroke="#C3CCD4" strokeWidth=".8" /><rect x="13" y="-33" width="60" height="6" fill={hue} />{lines(19, -20, 40, 2)}
    </g>
  );
}
export function Carton({ hue }) {
  return (
    <g transform="translate(8 0)">
      <rect y="-95" width="105" height="95" rx="2" fill="url(#sr-kraft)" stroke="#8E6E3F" strokeWidth="1.2" /><rect x="44" y="-95" width="17" height="26" fill="#E7D7B2" opacity=".85" /><path d="M0 -92H105" stroke="#8E6E3F" />
      <rect x="14" y="-58" width="77" height="40" rx="1.5" fill="#fff" stroke="#C3CCD4" strokeWidth=".8" /><rect x="14" y="-58" width="77" height="9" fill={hue} />{lines(20, -42, 40, 2)}
      <path d="M66 -42v16M69 -42v16M73 -42v16M75 -42v16M79 -42v16M83 -42v16M85 -42v16" stroke="#1B1F24" strokeWidth="1.2" />
    </g>
  );
}
function Coil() {
  return (
    <g transform="translate(3 0)">
      <rect y="-29" width="118" height="29" rx="10" fill="#2F7BC0" stroke="#1D4A85" strokeWidth="1.2" /><path d="M4 -21.7H114M2 -14.5H116M4 -7.3H114" stroke="#1D4A85" strokeWidth="1.4" />
      <rect x="22" y="-30.5" width="9" height="31" rx="1.5" fill="#1B1F24" /><rect x="87" y="-30.5" width="9" height="31" rx="1.5" fill="#1B1F24" />
    </g>
  );
}
function Gloves() {
  return <g><rect y="-26" width="95" height="26" rx="2" fill="#2B62A8" stroke="#1D4A85" /><rect y="-26" width="95" height="6" fill="#5C92D6" /><rect x="8" y="-17" width="44" height="12" rx="1" fill="#fff" /><rect x="62" y="-17" width="24" height="12" rx="6" fill="#8FB8EA" /></g>;
}
function Towels() {
  return <g><rect y="-28" width="110" height="28" rx="7" fill="#2F9BD8" stroke="#1F7CB6" /><path d="M6 -19H104M6 -10H104" stroke="#1F7CB6" strokeWidth="1.2" /><rect x="40" y="-28" width="30" height="28" fill="#F4F6F8" stroke="#C3CCD4" /></g>;
}
// A blue stack bin. What is in it sits behind the front lip: tips, or small boxed parts.
const TIP = ['#D32F2F', '#F5C542', '#1FA05A', '#F4F6F8', '#1B1F24', '#F5C542'];
function Bin({ n, tips }) {
  return (
    <g transform="translate(4 0)">
      <rect y="-70" width="120" height="70" rx="3" fill="#0A4F82" />
      {tips ? Array.from({ length: n }, (_, i) => { const up = i >= 7, x = up ? 25 + (i - 7) * 17 : 15 + i * 15, y = up ? -52 : -40; return <g key={i}><circle cx={x} cy={y} r="7" fill={TIP[i % 6]} stroke="#10202E" strokeWidth=".8" /><circle cx={x} cy={y} r="2.2" fill="#EBCB6B" /></g>; })
        : Array.from({ length: Math.ceil(n / 2) }, (_, i) => { const up = i >= 3, x = up ? 26 + (i - 3) * 35 : 10 + (i % 3) * 34, y = up ? -61 : -48; return <g key={i}><rect x={x} y={y} width="31" height={up ? 13 : 22} rx="1.5" fill={i % 2 ? '#F4F6F8' : '#F5C542'} stroke="#5F6B77" strokeWidth=".8" /><rect x={x} y={y} width="31" height="4.5" fill="#1B1F24" /></g>; })}
      <rect y="-70" width="5" height="40" fill="#1479C4" /><rect x="115" y="-70" width="5" height="40" fill="#1479C4" /><rect y="-70" width="120" height="5" rx="2" fill="#2A8FD8" />
      <rect y="-33" width="120" height="33" rx="3" fill="#1479C4" /><rect y="-36" width="120" height="6" rx="3" fill="#3BA1E6" /><rect x="34" y="-21" width="52" height="13" rx="1.5" fill="#0A4F82" /><rect x="36" y="-19" width="48" height="9" fill="#F4F6F8" />
    </g>
  );
}

const STACK = { carboy: [118, 0, 1], pail: [134, 0, 1], jug: [57, 0, 1], sack: [122, 32, 3], box: [92, 52, 2], roll: [126, 30, 3], gloves: [101, 26, 4], towels: [116, 30, 4] };
// Everything of one supply that is on its shelf right now. level: how many containers, the last one part full.
export function Stock({ kind, level, slots, name, hue }) {
  const color = /soap|detergent/i.test(name) ? LIQ.soap : LIQ.other, band = HUES[hue % HUES.length];
  if (kind === 'bin') return <Bin n={level > 0 ? Math.max(1, Math.round(level / slots * 12)) : 0} tips={/tip|nozzle|fitting|o-?ring/i.test(name)} />;
  if (kind === 'product') return level > 0 ? <Carton hue={band} /> : null;
  const [w, h, col] = STACK[kind];
  return Array.from({ length: Math.ceil(level) }, (_, i) => {
    const lv = Math.min(1, level - i);
    return (
      <g key={i} transform={'translate(' + Math.floor(i / col) * w + ' ' + -(i % col) * h + ')'} data-sr-unit={kind}>
        <m.g initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
          {kind === 'jug' ? <Jug level={lv} color={color} /> : kind === 'carboy' ? <Carboy level={lv} color={color} hue={band} /> : kind === 'pail' ? <Pail hue={band} /> : kind === 'sack' ? <Sack hue={band} />
            : kind === 'box' ? <Box hue={band} /> : kind === 'roll' ? <Coil /> : kind === 'gloves' ? <Gloves /> : <Towels />}
        </m.g>
      </g>
    );
  });
}
// One container on its own, for the phone list.
const MINI = { jug: '-6 -124 67 128', carboy: '-4 -148 118 152', pail: '-6 -146 142 150', sack: '-2 -40 120 48', box: '-4 -58 94 62', roll: '-2 -36 128 42', gloves: '-3 -32 101 38', towels: '-3 -34 116 40', bin: '0 -76 128 80', drum: '-10 18 250 394' };
export function Mini({ kind, name, hue }) {
  return <svg viewBox={MINI[kind]} className="sr-mini" aria-hidden="true">{kind === 'drum' ? <Drum x={0} gal={DRUM} n={1} name={name} /> : <Stock kind={kind} level={kind === 'bin' ? 12 : 1} slots={kind === 'bin' ? 12 : 1} name={name} hue={hue} />}</svg>;
}

export function Beam({ y }) {
  return (
    <g transform={'translate(0 ' + y + ')'}>
      <rect x="36" width="688" height="8" fill="#C9AE8A" /><path d="M36 8H724" stroke="#8E6E3F" /><rect x="18" y="8" width="724" height="28" rx="2" fill="url(#sr-beam)" stroke="#5F6B77" />
      {[28, 732].map(x => [16, 28].map(k => <circle key={x + '-' + k} cx={x} cy={k} r="3" fill="#F1F4F7" stroke="#5F6B77" />))}
    </g>
  );
}
export function Posts({ h }) {
  return (
    <g>
      <ellipse cx="380" cy={h + 5} rx="380" ry="8" fill="#050C16" opacity=".6" />
      {[20, 724].map(x => <g key={x}><rect x={x} y="6" width="16" height={h - 6} fill="url(#sr-post)" /><path d={'M' + (x + 8) + ' 16V' + (h - 8)} stroke="#3A4450" strokeWidth="4" strokeDasharray="7 9" strokeLinecap="round" /><rect x={x - 4} y={h - 2} width="24" height="6" rx="1" fill="#5F6B77" /></g>)}
    </g>
  );
}

// The two shelf utility cart. boxes: [{ id, n }], three on top, three below.
export function Cart({ boxes, label }) {
  const box = (b, k) => (
    <m.g key={b.id} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
      <g transform={'translate(' + (100 + (k % 3) * 74) + ' ' + (k < 3 ? 60 : 230) + ')'}>
        <rect y="-66" width="68" height="66" rx="2" fill="url(#sr-kraft)" stroke="#8E6E3F" strokeWidth="1.2" /><rect x="28" y="-66" width="12" height="12" fill="#E7D7B2" /><rect x="8" y="-48" width="52" height="26" rx="2" fill="#fff" stroke="#C3CCD4" strokeWidth=".8" />
        <text x="34" y="-29" textAnchor="middle" fontSize="17" fontWeight="800" fill="#1B1F24">{'×' + b.n}</text>
      </g>
    </m.g>
  );
  return (
    <svg viewBox="0 -24 420 396" role="img" aria-label={label} className="sr-cart-svg">
      <ellipse cx="210" cy="362" rx="190" ry="8" fill="#050C16" opacity=".14" />
      {[70, 350].map(x => (
        <g key={x} transform={'translate(' + x + ' 0)'}>
          <circle cy="338" r="22" fill="#3A4450" /><circle cy="338" r="13" fill="#8894A1" /><path d="M-14 300H14L7 343H-7Z" fill="#5F6B77" /><circle cy="338" r="4.5" fill="#E3E8EC" stroke="#3A4450" strokeWidth="1.5" />
          <rect x="-18" y="276" width="36" height="26" rx="2" fill="#7C8792" /><rect x="-20" y="70" width="40" height="200" fill="#3A434D" /><rect x="-12" y="70" width="8" height="200" fill="#4D5863" />
        </g>
      ))}
      <path d="M352 90L378 6" fill="none" stroke="#3A434D" strokeWidth="18" strokeLinecap="round" /><circle cx="379" cy="3" r="13" fill="#4D5863" stroke="#3A434D" strokeWidth="3" />
      {boxes.slice(0, 6).map(box)}
      {[56, 226].map(y => <g key={y}><rect x="40" y={y} width="340" height="52" rx="6" fill="#3A434D" /><rect x="40" y={y} width="340" height="9" rx="4" fill="#4D5863" /></g>)}
    </svg>
  );
}

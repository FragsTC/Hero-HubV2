# Components: shared parts on the phone Home

There is no component library: parts are HTML strings built by small JS functions and styled by plain CSS classes.
Home (`#mdash`, js/mob-dash.js + css/mob-dash.css) has its own `md-*` set; the rest of the app uses the MaterialM set
(`.m-card`, `.btn-primary`, `.m-chip`, in css/materialm.css) and the page header (`.pgh`, see layouts.md).
Icons: `hhIcon(name, size)` from js/icons.js (Solar line-duotone, 1.5px stroke, `currentColor`).

| Part | Classes | JS | CSS |
|---|---|---|---|
| Home hero | `.md-hero`, `.md-hero.is-dark` | `heroTechBefore`, `heroClock`, `heroMgr` | mob-dash.css 30-72, 338-339 |
| Notch: search + bell | `.md-notch`, `.md-rb`, `.md-dot` | `notch()` | mob-dash.css 34-40 |
| Left notch (wide phones) | `.md-lnotch`, `.md-av` | `who()` | mob-dash.css 313-319 |
| Greeting row | `.md-who`, `.md-av` | `who()` | mob-dash.css 41-45 |
| Status pill in hero | `.md-spill`, `.is-live` | hero functions | mob-dash.css 46-48 |
| Hero buttons | `.md-hbtn`, `.is-ink`, `.is-blue`, `.md-hbtns` | hero functions | mob-dash.css 54-57 |
| Board progress (manager hero) | `.md-blabel`, `.md-sbar`, `.md-lg`, `.md-bi`, `.md-pr.u/.h/.m` | `heroMgr` | mob-dash.css 64-72 |
| Section header | `.md-sh` (h3 + text link) | `sh(title, link, act)` | mob-dash.css 82-86 |
| Card | `.md-card` (rows), `.md-ck` (checks summary), `.md-empty`, `.md-skel` | section functions | mob-dash.css 116-131, 94, 147 |
| List row | `.md-row`, `.md-ri` (tinted icon square), `.md-ra` (initials avatar), `.md-rt` | section functions | mob-dash.css 118-122 |
| Row buttons | `.md-act` (navy pill "Open"), `.md-rcv` (outlined "Mark received") | section functions | mob-dash.css 123-126 |
| Pills / tags | `.md-pill.r/.y/.g/.b`, `.md-trend .tag` | section functions | mob-dash.css 127-128, 113 |
| Stat tiles | `.md-seg3` > div.md-sky/.md-mint/.md-butter/.is-bad | `quotesCard`, `gearCard` | mob-dash.css 132-136 |
| Bento tiles (techs) | `.md-bento`, `.md-t`, `.md-ic`, `.md-go`, `.md-trend` | `weatherTile`, `rankTile`, `upsellTrend`, `checksTile`, `shoutTile` | mob-dash.css 96-114 |
| Team goal card | `.md-goal`, `.md-bar`, `.md-barl` | `goalCard` | mob-dash.css 138-143 |
| Week strip / timeline (techs) | `.md-week`, `.md-tline`, `.md-blk` | `week`, `timeline` | mob-dash.css 74-94 |
| App-wide card | `.m-card`, `.m-card-head`, `.m-card-title`, `.m-chip` | (markup) | materialm.css 214-229 |
| App-wide buttons | `.btn-primary`, `.btn-secondary`, `.btn-approve`, `.btn-deny` | (markup) | materialm.css 231-245 |

Rules of thumb on Home: cards are flat white (`--md-card`) on `--m-bg`, no border or shadow; corners 24-30px; tints
(sky/mint/butter/peach) carry tiles; navy (`#10202E`) is used for action pills, the selected day and the trend tile.

## 1. Home CSS (css/mob-dash.css lines 1-149): hero, notch, section header, cards, rows, pills, buttons, tiles

`css/mob-dash.css` lines 1-149

```css
/* Hero HQ phone dashboard (js/mob-dash.js). Phones only (under 1024 px): the old phone home sections are hidden while
   #mdash is showing; laptops and desktops keep the desktop dashboard (css/desk.css). Also the dark pill tab bar. */
#mdash { display: none; }
@media (max-width: 1023px) {
  body.mdash-on #mdash { display: block; }
  body.mdash-on #employee-dashboard > :not(#mdash):not(.mdash-keep) { display: none !important; }
  body.mdash-on #employee-dashboard { padding: 0 !important; background: transparent !important; }
}

#mdash {
  --md-blue: #0074BA; --md-ink: #10202E; --md-ink2: #4B5B6B; --md-ink3: #6B7A88; --md-bg: var(--m-bg, #EEF2F6);
  --md-card: #fff; --md-sky: #DCEBF7; --md-mint: #DCF2E8; --md-peach: #FBE4D6; --md-butter: #FAF0CC; --md-line: #E3E8EE;
  --md-bad: #E0533D;
  padding: 12px 14px calc(120px + env(safe-area-inset-bottom, 0px)); color: var(--md-ink);
  font-family: var(--m-font, Inter, system-ui, sans-serif); font-feature-settings: 'tnum' 1, 'cv11' 1;
}
[data-theme="dark"] #mdash, .dark #mdash {
  --md-ink: #E8EEF4; --md-ink2: #B3C0CC; --md-ink3: #93A2B0; --md-card: #1B2737; --md-line: #2A3747;
  --md-sky: #2B5280; --md-mint: #1F5C47; --md-peach: #73402B; --md-butter: #66531C;
}
#mdash * { box-sizing: border-box; }
#mdash .md-eq-slot:empty, #mdash .md-eq-slot:has(> .eq-home[hidden]) { display: none; }
#mdash .md-eq-slot { margin: 14px 0 0; }
#mdash .md-eq-slot .eq-home { display: grid; gap: 10px; }
#mdash .md-eq-slot .eq-hcard .btn-primary { background: var(--m-primary, #0074BA); color: #fff; padding: 10px 16px; border-radius: 99px; font-weight: 700; text-align: center; flex: 0 0 auto; }
#mdash button { font: inherit; color: inherit; border: 0; background: none; padding: 0; cursor: pointer; text-align: left; -webkit-tap-highlight-color: transparent; }
#mdash button:focus-visible { outline: 2px solid var(--md-blue); outline-offset: 2px; }
#mdash .i svg, #mdash svg.i { width: 20px; height: 20px; display: block; }

/* hero with the cut-out corner for search and the bell */
.md-hero { position: relative; background: var(--md-blue); color: #fff; border-radius: 30px; padding: 16px; }
.md-hero.is-dark { background: #10202E; }
[data-theme="dark"] .md-hero.is-dark, .dark .md-hero.is-dark { background: #0B1520; box-shadow: inset 0 0 0 1px #24344A; }
.md-notch { position: absolute; top: 0; right: 0; width: 118px; height: 62px; background: var(--md-bg); border-bottom-left-radius: 26px;
  display: flex; gap: 8px; justify-content: flex-end; padding: 0 0 8px 10px; }
.md-notch::before, .md-notch::after { content: ''; position: absolute; width: 26px; height: 26px;
  background: radial-gradient(circle at 0 100%, transparent 25.5px, var(--md-bg) 26px); }
.md-notch::before { top: 0; left: -26px; } .md-notch::after { bottom: -26px; right: 0; }
#mdash .md-rb { width: 52px; height: 52px; border-radius: 50%; background: var(--md-card); display: grid; place-items: center; color: var(--md-ink); position: relative; flex: none; }
.md-rb .md-dot { position: absolute; top: 13px; right: 14px; width: 9px; height: 9px; border-radius: 50%; background: var(--md-bad); border: 2px solid var(--md-card); }
.md-who { display: flex; align-items: center; gap: 11px; padding-right: 120px; min-height: 46px; }
#mdash .md-av { width: 44px; height: 44px; border-radius: 50%; background: rgba(255,255,255,.2); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 15px; flex: none; overflow: hidden; }
.md-av img { width: 100%; height: 100%; object-fit: cover; }
.md-who b { display: block; font-size: 19px; font-weight: 700; letter-spacing: -.01em; line-height: 1.2; }
.md-who span { font-size: 13px; opacity: .8; }
.md-spill { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 99px; font-weight: 600; font-size: 12.5px; background: rgba(255,255,255,.16); margin-top: 18px; }
.md-spill i { width: 7px; height: 7px; border-radius: 50%; background: #FFD166; }
.md-spill.is-live i { background: #5EE3A1; box-shadow: 0 0 0 3px rgba(94,227,161,.3); }
.md-htitle { font-size: 30px; font-weight: 700; letter-spacing: -.025em; line-height: 1.05; margin: 14px 0 6px; }
.md-htitle.is-calm { font-size: 27px; font-weight: 800; letter-spacing: -.02em; line-height: 1.08; margin: 4px 0 6px; }
.md-hsub { font-size: 14px; opacity: .88; margin: 0; }
.md-segs { display: flex; gap: 5px; margin: 16px 0 8px; } .md-segs b { flex: 1; height: 10px; border-radius: 99px; background: rgba(255,255,255,.22); } .md-segs b.on { background: #fff; }
.md-segl { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; opacity: .9; }
#mdash .md-hbtn { display: flex; width: 100%; align-items: center; justify-content: center; gap: 9px; height: 54px; border-radius: 99px; background: #fff; color: var(--md-blue); font-weight: 700; font-size: 16px; margin-top: 16px; text-align: center; }
#mdash .md-hbtn.is-ink { background: #10202E; color: #fff; }
#mdash .md-hbtn.is-blue { background: var(--md-blue); color: #fff; }
#mdash .md-hbtns { display: flex; gap: 8px; margin-top: 16px; } #mdash .md-hbtns .md-hbtn { margin-top: 0; width: auto; flex: 1 1 0; padding: 0 12px; white-space: nowrap; } #mdash .md-hbtns .md-hbtn:first-child { color: #10202E; flex-grow: 1.15; }
.md-clock { font-size: 62px; font-weight: 650; letter-spacing: -.045em; line-height: 1; margin: 18px 0 4px; } .md-clock span { font-size: 24px; opacity: .6; margin-left: 3px; }
.md-tl { position: relative; height: 22px; margin: 14px 0 6px; border-radius: 7px; background: rgba(255,255,255,.2); overflow: hidden; }
.md-tl b { position: absolute; top: 0; bottom: 0; background: rgba(255,255,255,.85); border-radius: 7px; }
.md-tl .now { position: absolute; top: 0; bottom: 0; width: 3px; background: #FFD166; border-radius: 2px; }
.md-tlx { display: flex; justify-content: space-between; font-size: 11px; opacity: .75; }

/* board progress (managers) */
.md-blabel { margin-top: 22px; font-size: 14px; opacity: .8; }
.md-sbar { display: flex; height: 14px; border-radius: 99px; overflow: hidden; gap: 3px; margin: 14px 0 8px; background: rgba(255,255,255,.08); } .md-sbar b { height: 100%; border-radius: 99px; }
.md-lg { display: flex; gap: 6px 12px; font-size: 12.5px; opacity: .9; flex-wrap: wrap; } .md-lg span { display: flex; align-items: center; gap: 5px; } .md-lg i { width: 8px; height: 8px; border-radius: 50%; }
#mdash .md-bi { display: flex; width: 100%; align-items: center; gap: 11px; padding: 11px 12px; border-radius: 16px; background: rgba(255,255,255,.07); margin-top: 14px; color: #fff; }
.md-bi .ck { width: 22px; height: 22px; border-radius: 50%; border: 2px solid rgba(255,255,255,.45); flex: none; }
.md-bi .t { flex: 1; min-width: 0; } .md-bi b { display: block; font-size: 14.5px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .md-bi span { font-size: 12.5px; opacity: .75; }
.md-pr { font-weight: 700; font-size: 11.5px; padding: 4px 8px; border-radius: 99px; flex: none; }
.md-pr.u { background: #FF6B55; color: #fff; } .md-pr.h { background: #FFC23D; color: #10202E; } .md-pr.m { background: rgba(255,255,255,.15); color: #fff; }

/* week strip */
.md-week { display: flex; gap: 6px; margin: 14px 0 0; }
#mdash .md-week button { flex: 1; min-width: 0; height: 66px; border-radius: 99px; background: var(--md-card); display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: 12px; color: var(--md-ink2); position: relative; text-align: center; }
.md-week b { font-size: 18px; color: var(--md-ink); font-weight: 650; }
#mdash .md-week button.on { background: #10202E; color: rgba(255,255,255,.75); } .md-week .on b { color: #fff; }
[data-theme="dark"] #mdash .md-week button.on, .dark #mdash .md-week button.on { background: var(--md-blue); }
.md-week i { position: absolute; bottom: 7px; width: 5px; height: 5px; border-radius: 50%; background: var(--md-blue); } .md-week .on i { background: #FFD166; }

/* section heads */
.md-sh { display: flex; justify-content: space-between; align-items: baseline; margin: 22px 6px 10px; }
.md-sh h3 { font-size: 19px; font-weight: 700; letter-spacing: -.01em; margin: 0; color: var(--md-ink); }
#mdash .md-sh button { font-size: 14px; color: var(--md-blue); font-weight: 600; }
[data-theme="dark"] #mdash .md-sh button, .dark #mdash .md-sh button { color: #6CB8EC; }

/* timeline */
.md-tline { display: grid; grid-template-columns: 54px 1fr; gap: 8px 10px; }
.md-tline .tm { font-size: 13px; font-weight: 600; color: var(--md-ink2); padding-top: 14px; text-align: right; }
#mdash .md-blk { display: block; width: 100%; border-radius: 20px; padding: 13px 14px; }
.md-blk b { display: block; font-size: 15.5px; font-weight: 650; } .md-blk span { font-size: 13px; color: var(--md-ink2); }
#mdash .md-blk.now { background: var(--md-card); box-shadow: inset 0 0 0 2px var(--md-blue); }
.md-empty { background: var(--md-card); border-radius: 20px; padding: 14px; font-size: 14px; color: var(--md-ink2); }

/* tiles */
.md-bento { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
#mdash .md-t { border-radius: 24px; padding: 14px; min-height: 132px; display: flex; flex-direction: column; position: relative; width: 100%; }
.md-ic { width: 40px; height: 40px; border-radius: 50%; background: var(--md-card); display: grid; place-items: center; color: var(--md-ink); }
.md-t .n { margin-top: auto; font-size: 30px; font-weight: 650; letter-spacing: -.03em; line-height: 1; } .md-t .n small { font-size: 14px; font-weight: 500; color: var(--md-ink2); margin-left: 3px; letter-spacing: 0; }
.md-t .m { font-size: 13px; color: var(--md-ink2); margin-top: 4px; padding-right: 32px; }
.md-t .ttl { font-size: 13px; font-weight: 600; } .md-t .sub { font-size: 12px; color: var(--md-ink2); }
.md-go { position: absolute; right: 12px; bottom: 12px; width: 30px; height: 30px; border-radius: 50%; border: 1.5px solid color-mix(in srgb, var(--md-ink) 25%, transparent); display: grid; place-items: center; }
.md-go svg { width: 15px !important; height: 15px !important; }
.md-ckshape { display: flex; align-items: center; gap: 4px; margin-top: 8px; padding-right: 32px; font-size: 12px; color: var(--md-ink2); }
.md-ckshape i { width: 26px; height: 16px; border-radius: 4px; background: var(--md-card); border: 1.5px solid color-mix(in srgb, var(--md-ink) 25%, transparent); flex: none; }
.md-rankbars { position: absolute; right: 14px; top: 16px; display: flex; align-items: flex-end; gap: 4px; }
.md-rankbars b { width: 9px; border-radius: 4px; background: color-mix(in srgb, var(--md-ink) 22%, transparent); } .md-rankbars b.me { background: var(--md-ink); }
#mdash .md-trend { background: #10202E; color: #fff; overflow: hidden; padding: 14px 0 0; grid-row: span 2; }
[data-theme="dark"] #mdash .md-trend, .dark #mdash .md-trend { background: #0B1520; box-shadow: inset 0 0 0 1px #24344A; }
.md-trend .l { padding: 0 14px; font-size: 15px; font-weight: 600; } .md-trend .s { padding: 0 14px; font-size: 13px; opacity: .7; }
.md-trend .big { padding: 0 14px; font-size: 30px; font-weight: 650; letter-spacing: -.03em; margin-top: 10px; }
.md-trend .tag { display: inline-block; margin: 8px 14px 0; background: #fff; color: #10202E; font-weight: 700; font-size: 12px; padding: 4px 8px; border-radius: 99px; align-self: flex-start; }
.md-trend svg.area { width: 100%; height: 120px; margin-top: auto; display: block; }

/* cards and rows */
.md-card { background: var(--md-card); border-radius: 24px; padding: 4px 14px; }
.md-row { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid var(--md-line); }
.md-row:first-child { border-top: 0; }
.md-ri { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; flex: none; color: #10202E; }
.md-rt { flex: 1; min-width: 0; } .md-rt b { display: block; font-size: 15px; font-weight: 600; } .md-rt span { font-size: 13px; color: var(--md-ink2); }
.md-ra { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: 12px; color: #10202E; flex: none; }
#mdash .md-act { padding: 8px 14px; border-radius: 99px; background: #10202E; color: #fff; font-weight: 600; font-size: 13px; flex: none; white-space: nowrap; }
[data-theme="dark"] #mdash .md-act, .dark #mdash .md-act { background: #E8EEF4; color: #10202E; }
#mdash .md-rcv { padding: 8px 12px; border-radius: 99px; border: 1.5px solid var(--md-ink); font-weight: 600; font-size: 13px; color: var(--md-ink); white-space: nowrap; flex: none; }
#mdash .md-act:disabled, #mdash .md-rcv:disabled { opacity: .5; }
.md-pill { white-space: nowrap; display: inline-block; font-size: 12px; font-weight: 700; padding: 3px 8px; border-radius: 99px; margin-left: 6px; vertical-align: 1px; }
.md-pill.r { background: #FBE0DA; color: #9A2F1E; } .md-pill.y { background: #FBEFD0; color: #7A5600; } .md-pill.g { background: #DCF2E8; color: #11603F; } .md-pill.b { background: #DCEBF7; color: #0A4F80; }
.md-ck { background: var(--md-card); border-radius: 26px; padding: 16px; }
.md-ck .l { font-size: 14px; color: var(--md-ink2); } .md-ck .v { font-size: 32px; font-weight: 650; letter-spacing: -.03em; margin-top: 2px; } .md-ck .v small { font-size: 15px; font-weight: 500; color: var(--md-ink2); letter-spacing: 0; }
.md-ck .md-row { padding: 11px 0; }
.md-seg3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 0 0 8px; }
.md-seg3 div { border-radius: 16px; padding: 10px 12px; } .md-seg3 b { display: block; font-size: 22px; font-weight: 650; letter-spacing: -.02em; } .md-seg3 span { font-size: 12px; color: var(--md-ink2); }
.md-seg3 .is-bad { background: #FBE0DA; } [data-theme="dark"] .md-seg3 .is-bad, .dark .md-seg3 .is-bad { background: #7A3328; }
/* dark tints are mid-tone, so their small grey labels go a step lighter to stay readable */
[data-theme="dark"] #mdash :is(.md-sky, .md-mint, .md-peach, .md-butter, .md-seg3 .is-bad), .dark #mdash :is(.md-sky, .md-mint, .md-peach, .md-butter, .md-seg3 .is-bad) { --md-ink2: #D6DEE6; }

/* team goal */
#mdash .md-goal { display: block; width: 100%; background: var(--md-butter); border-radius: 26px; padding: 16px; position: relative; margin-top: 12px; }
.md-goal .l { font-size: 14px; color: var(--md-ink2); } .md-goal .v { font-size: 30px; font-weight: 650; letter-spacing: -.03em; margin-top: 4px; } .md-goal .v small { font-size: 15px; color: var(--md-ink2); font-weight: 500; letter-spacing: 0; }
.md-bar { height: 10px; border-radius: 99px; background: color-mix(in srgb, var(--md-ink) 12%, transparent); margin: 14px 0 7px; overflow: hidden; } .md-bar b { display: block; height: 100%; border-radius: 99px; background: var(--md-ink); }
.md-barl { display: flex; justify-content: space-between; font-size: 13px; color: var(--md-ink2); }
.md-goal .md-go { top: 14px; bottom: auto; background: var(--md-ink); border: 0; color: var(--md-bg); width: 40px; height: 40px; }

#mdash .md-sky { background: var(--md-sky); } #mdash .md-mint { background: var(--md-mint); } #mdash .md-peach { background: var(--md-peach); } #mdash .md-butter { background: var(--md-butter); }
.md-sky, .md-mint, .md-peach, .md-butter { color: var(--md-ink); }
.md-skel { min-height: 120px; border-radius: 24px; background: color-mix(in srgb, var(--md-ink) 6%, transparent); }
@media (prefers-reduced-motion: no-preference) { #mdash .md-act:active, #mdash .md-rcv:active, #mdash .md-hbtn:active, #mdash .md-t:active { transform: scale(.98); } }

```

Sparkle motif on the Home hero, and the trend tile extras:

`css/mob-dash.css` lines 338-339

```css
/* Window Hero sparkles on the Home hero (the stars are defined in css/page-hero.css as --hq-sparkles). */
html .md-hero:is(*, .is-dark.is-dark) { background-image: var(--hq-sparkles); background-position: right 6px top 64px; background-size: 164px 64px; background-repeat: no-repeat; }
```

`css/pgx-work.css` lines 212-216

```css
/* ===================== Home (js/mob-dash.js): upsell trend tile, as in the approved Home ===================== */
#mdash .md-area { position: relative; margin-top: auto; }
#mdash .md-area svg.area { margin-top: 0; }
#mdash .md-pk { position: absolute; z-index: 1; width: 13px; height: 13px; margin: -6.5px 0 0 -6.5px; border-radius: 50%; background: #3FA2E8; box-shadow: 0 0 0 2.5px #fff; }
#mdash .md-trend > .tag { align-self: center; margin: 10px auto 0; }
```

## 2. Home JS pieces (js/mob-dash.js): notch, greeting, section header, arrow, tech heroes

`notch()` returns the search + bell cut-out; `who()` the avatar + greeting (on wide phones the avatar moves into the
left cut-out `.md-lnotch`); `sh()` a section header with an optional text link; `goArrow()` the round chevron in tiles.
The manager hero `heroMgr()` (lines 203-225) is quoted in pages.md.

`js/mob-dash.js` lines 160-201

```js
  // ---------- pieces ----------
  function notch(){
    var n = 0; try{ n = window.hhNotify && typeof window.hhNotify.unread === 'function' ? window.hhNotify.unread() : 0; }catch(e){}
    return '<div class="md-notch"><button type="button" class="md-rb" data-md="search" aria-label="Search">' + ic('search', 20) + '</button>' +
      '<button type="button" class="md-rb" data-md="bell" aria-label="Notifications' + (n ? ', ' + n + ' unread' : '') + '">' + ic('bell', 20) + (n ? '<i class="md-dot"></i>' : '') + '</button></div>';
  }
  function who(title, sub){
    var u = me(), name = u.username || u.displayName || '';
    var av = '<button type="button" class="md-av" data-md="account" aria-haspopup="menu" aria-expanded="false" aria-label="Account and settings">' + esc(initials(name)) + '</button>';
    if(W) return '<div class="md-lnotch">' + av + '</div><div class="md-who is-w"><div><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></div></div>';
    return '<div class="md-who">' + av + '<div><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></div></div>';
  }
  function greet(){ var h = new Date().getHours(); return (h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening') + ', ' + first(me().username); }
  function sh(title, link, act){ return '<div class="md-sh"><h3>' + esc(title) + '</h3>' + (link ? '<button type="button" data-md="' + act + '">' + esc(link) + '</button>' : '') + '</div>'; }
  function goArrow(){ return '<span class="md-go" aria-hidden="true">' + ic('chevron-right', 15) + '</span>'; }

  function heroTechBefore(sh0){
    var truck = lastTruck(), gear = myGear(), insp = truckInspected(truck);
    var steps = [['Truck inspected', insp], ['Gear checked out', gear.length > 0], ['Start my day', false]];
    var done = steps.filter(function(s){ return s[1]; }).length, next = steps.filter(function(s){ return !s[1]; })[0];
    var pill = sh0.state === 'ended' ? '<span class="md-spill"><i></i>Day ended at ' + esc(hm(sh0.end.ts)) + '</span>' : '<span class="md-spill"><i></i>Not started yet</span>';
    return '<section class="md-hero" aria-label="Morning checklist">' + (W ? '' : notch()) + who(greet(), truck ? truck + ' today' : dateLine()) + pill +
      '<div class="md-htitle">Morning checklist</div><div class="md-segs" role="img" aria-label="' + done + ' of ' + steps.length + ' done">' +
      steps.map(function(s){ return '<b' + (s[1] ? ' class="on"' : '') + '></b>'; }).join('') + '</div>' +
      '<div class="md-segl"><span>' + done + ' of ' + steps.length + ' done</span><span>' + esc(next ? 'Next: ' + next[0] : '') + '</span></div>' +
      '<button type="button" class="md-hbtn" data-md="start">' + ic('sunrise', 20) + 'Start my day</button></section>';
  }
  function dateLine(){ return new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }); }
  function heroClock(sh0){
    var st = sh0.start, t0 = new Date(st.ts), dayS = new Date(t0); dayS.setHours(Math.min(7, t0.getHours()), 0, 0, 0);
    var dayE = new Date(dayS); dayE.setHours(Math.max(17, new Date().getHours() + 1), 0, 0, 0);
    var span = dayE - dayS, l = Math.max(0, (t0 - dayS) / span * 100), w = Math.max(1, (Date.now() - t0) / span * 100), now = Math.min(99.5, l + w);
    var hrs = st.start != null && st.start !== '' ? Number(st.start).toLocaleString('en-US') + ' hours' : '';
    var marks = [dayS, new Date(+dayS + span / 3), new Date(+dayS + span * 2 / 3), dayE].map(function(d){ return d.toLocaleTimeString([], { hour: 'numeric' }); });
    return '<section class="md-hero" aria-label="On the clock">' + (W ? '' : notch()) + who(me().username || '', [st.truck, hrs].filter(Boolean).join(', ') || dateLine()) +
      '<span class="md-spill is-live"><i></i>On the clock since ' + esc(hm(st.ts)) + '</span>' +
      '<div class="md-clock" data-md-clock="' + st.ts + '" aria-live="off">' + clockText(st.ts) + '</div>' +
      '<div class="md-tl" aria-hidden="true"><b style="left:' + l.toFixed(1) + '%;width:' + w.toFixed(1) + '%"></b><span class="now" style="left:' + now.toFixed(1) + '%"></span></div>' +
      '<div class="md-tlx" aria-hidden="true">' + marks.map(function(m){ return '<span>' + esc(m) + '</span>'; }).join('') + '</div>' +
      '<button type="button" class="md-hbtn is-ink" data-md="end">' + ic('sunset', 20) + 'End my day</button></section>';
  }
  function clockText(ts){ var s = Math.max(0, Math.floor((Date.now() - ts) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h + ':' + String(m).padStart(2, '0') + '<span>:' + String(s % 60).padStart(2, '0') + '</span>'; }
```

## 3. Tech tiles (js/mob-dash.js): At a glance bento

Not on the manager Home, but the same tile language (`.md-t` + tint, `.n` figure, `.m` caption, `.md-go` arrow).

`js/mob-dash.js` lines 263-290

```js
  // At a glance tiles.
  function weatherTile(){
    var w = null; try{ w = JSON.parse(localStorage.getItem('wh-ops-weather-cache') || 'null'); }catch(e){}
    var cur = w && w.current, temp = cur && cur.temperature_2m != null ? Math.round(cur.temperature_2m) + '°' : '—';
    var cond = cur && typeof window.wh541WeatherCode === 'function' ? window.wh541WeatherCode(cur.weather_code) : '';
    var iname = cur && typeof window.hh36WeatherIconName === 'function' ? window.hh36WeatherIconName(cur.weather_code) : 'w-cloud';
    var city = w && w.locationLabel ? String(w.locationLabel).split(',')[0] : '';
    return '<div class="md-t md-sky" role="group" aria-label="Weather now"><span class="md-ic">' + ic(iname || 'w-cloud', 20) + '</span><div class="n">' + esc(temp) + '</div><div class="m" style="padding-right:0">' + esc([city, cond.toLowerCase()].filter(Boolean).join(', ') || 'Weather') + '</div></div>';
  }
  function rankInfo(){
    var y = new Date(), from = new Date(y.getFullYear(), y.getMonth(), 1).getTime(), tot = {};
    (S.lb || []).forEach(function(r){
      if(!r || (r.ts || 0) < from) return;
      var k = r.staff_id ? 'id:' + r.staff_id : 'n:' + norm(r.employee), v = Number(r.value || 0), c = r.category;
      var p = c === '5star' || c === 'star5' ? v * 5 : c === 'upsells' ? v * 3 : c === 'revenue' ? Math.floor(v / 100) : 0;
      if(!tot[k]) tot[k] = { k: k, n: r.employee, t: 0 }; tot[k].t += p;
    });
    var rows = Object.keys(tot).map(function(k){ return tot[k]; }).filter(function(r){ return r.t > 0; }).sort(function(a, b){ return b.t - a.t; });
    var i = rows.findIndex(function(r){ return r.k === 'id:' + me().uid || r.k === 'n:' + norm(me().username); });
    return { rows: rows, i: i };
  }
  function rankTile(){
    var r = rankInfo(), sub, n;
    if(r.i < 0){ n = '—'; sub = r.rows.length ? 'Not on the board yet' : 'No points yet this month'; }
    else { n = '#' + (r.i + 1) + '<small>of ' + r.rows.length + '</small>'; sub = r.i === 0 ? 'Leading this month' : (r.rows[r.i - 1].t - r.rows[r.i].t) + ' pts behind ' + first(r.rows[r.i - 1].n); }
    var bars = r.rows.slice(0, 3).map(function(x, j){ return '<b style="height:' + [34, 24, 16][j] + 'px"' + (j === r.i ? ' class="me"' : '') + '></b>'; }).join('');
    return '<button type="button" class="md-t md-butter" data-md="leaderboard"><span class="md-ic">' + ic('trophy', 20) + '</span><span class="md-rankbars" aria-hidden="true">' + bars + '</span><div class="n">' + n + '</div><div class="m">' + esc(sub) + '</div>' + goArrow() + '</button>';
  }
```

`js/mob-dash.js` lines 316-330

```js
  function checksTile(){
    var uid = me().uid, rows = (window.hqChecks && window.hqChecks.rows ? window.hqChecks.rows() : []) || [];
    var out = rows.filter(function(r){ return r.status === 'out' && r.created_by === uid; });
    var sum = out.reduce(function(a, r){ return a + Number(r.amount || 0); }, 0);
    var oldest = out.reduce(function(a, r){ var t = Date.parse(r.created_at) || 0; return !a || (t && t < a) ? t : a; }, 0);
    var age = oldest ? Math.floor((Date.now() - oldest) / 86400000) : 0;
    var sub = !out.length ? 'All handed in' : 'Oldest ' + (age < 1 ? 'today' : plural(age, 'day'));
    return '<button type="button" class="md-t md-butter" data-md="checks"><div class="ttl">Checks to hand in</div><div class="sub">' + esc(sub) + '</div><div class="n">' + money(sum) + '</div>' +
      '<div class="md-ckshape">' + out.slice(0, 4).map(function(){ return '<i aria-hidden="true"></i>'; }).join('') + '<span>' + plural(out.length, 'check') + '</span></div>' + goArrow() + '</button>';
  }
  function shoutTile(){
    var u = me(), from = dayOf(monday(today())).getTime();
    var n = (S.recog || []).filter(function(r){ return r && r.kind !== 'tech_of_month' && (r.ts || 0) >= from && (r.to_id === u.uid || norm(r.to) === norm(u.username)); }).length;
    return '<button type="button" class="md-t md-sky" data-md="shout"><span class="md-ic">' + ic('star', 20) + '</span><div class="n">' + n + '</div><div class="m">' + (n === 1 ? 'Shout out' : 'Shout outs') + ' this week</div>' + goArrow() + '</button>';
  }
```

## 4. App-wide card, icon chip and buttons (css/materialm.css)

`css/materialm.css` lines 213-245

```css
/* =========================================================== shared components */
.card, .form-section, .m-card, .ed-panel, .hh-v23-panel, .admin-panel-card, .asset-card, .log-entry, .company-calendar-card {
  background: var(--m-surface); border-radius: var(--m-radius); box-shadow: var(--m-shadow); color: var(--m-text);
}
.card, .form-section, .m-card { padding: 24px; margin-bottom: 24px; }
@media (max-width: 600px) { .card, .form-section, .m-card { padding: 20px; margin-bottom: 20px; } }
.section-title, .section-label { font-size: 18px; font-weight: 600; color: var(--m-text); margin: 0 0 16px; }
.m-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.m-card-title { font-size: 18px; font-weight: 600; }
.m-card-sub { font-size: 13px; color: var(--m-text-2); }

/* tinted icon chip */
.m-chip { width: 48px; height: 48px; flex: 0 0 auto; border-radius: var(--m-radius-md); display: inline-flex; align-items: center; justify-content: center; background: var(--m-primary-light); color: var(--m-primary-text); }
.m-chip.is-secondary { background: var(--m-secondary-light); color: var(--m-secondary); }
.m-chip.is-success { background: var(--m-success-light); color: var(--m-on-tint-success); }
.m-chip.is-warning { background: var(--m-warning-light); color: var(--m-on-tint-warning); }
.m-chip.is-error { background: var(--m-error-light); color: var(--m-on-tint-error); }

/* buttons: pills */
.btn-primary, .btn-secondary, .btn-ghost, .btn-approve, .btn-deny, .mgr-btn, .ed-refresh, .mcc-refresh, .ow-refresh, .company-add-btn, .timeoff-manager-shortcut {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 40px; padding: 0 20px; border-radius: 30px;
  font-size: 13px; font-weight: 600; line-height: 1.2; transition: background .15s, color .15s, box-shadow .15s; white-space: nowrap;
}
.btn-primary { background: var(--m-primary); color: #fff; }
.btn-primary:hover { background: var(--m-primary-dark); }
.btn-primary:disabled { opacity: .45; cursor: not-allowed; }
.form-section .btn-primary, .tool-body > .btn-primary { width: 100%; min-height: 44px; margin-top: 8px; font-size: 14px; }
.btn-secondary, .btn-ghost, .mgr-btn, .timeoff-manager-shortcut { background: transparent; color: var(--m-primary-text); border: 1px solid var(--m-primary); }
.btn-secondary:hover, .btn-ghost:hover, .mgr-btn:hover, .timeoff-manager-shortcut:hover { background: var(--m-primary); color: #fff; }
.ed-refresh, .mcc-refresh, .ow-refresh, .company-add-btn { background: var(--m-primary-light); color: var(--m-primary-text); }
.ed-refresh:hover, .mcc-refresh:hover, .ow-refresh:hover, .company-add-btn:hover { background: var(--m-primary); color: #fff; }
.btn-approve { background: var(--m-success); color: #fff; }
.btn-deny { background: var(--m-error); color: #fff; }
```


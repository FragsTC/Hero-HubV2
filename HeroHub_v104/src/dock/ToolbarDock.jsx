// Toolbar dock: a floating pill of icon buttons with one tooltip rail above it. Ported from Ruixen UI's toolbar-dock
// (MIT, https://github.com/raycanvas-ai/ruixen.com, registry/ruixenui/toolbar-dock.tsx) to plain CSS (dock.css) and
// LazyMotion `m` components. The motion is the original's: the rail slides (x) and clips itself to the hovered label
// in the same frame, both on springs; the collapse is one width spring on the icon strip.
//
// Changes for Hero HQ: an item can be `current` (the open page, drawn as the white tab like the phone tab bar), and
// the toggle item can carry `menu` (a list of { id, label, icon, onSelect }): then it opens the circular menu
// (CircularMenu.jsx) above the dock instead of collapsing the strip.
import React from 'react';
import { m } from 'motion/react';
import { CircularMenu } from './CircularMenu.jsx';

const SPRING_X = { type: 'spring', stiffness: 650, damping: 44, mass: 0.7 };
const SPRING_CLIP = { type: 'spring', stiffness: 720, damping: 52, mass: 0.7 };
const COLLAPSE_SPRING = { type: 'spring', stiffness: 460, damping: 42, mass: 0.9 };
const EASE = [0.22, 1, 0.36, 1];
const HIDDEN_CLIP = 'inset(0px 100% 0px 0px round 10px)';

// Sum offsetLeft up the offsetParent chain until `ancestor`. Transform-independent.
function offsetLeftWithin(el, ancestor) {
  let x = 0, node = el;
  while (node && node !== ancestor) { x += node.offsetLeft; node = node.offsetParent; }
  return x;
}

export function ToolbarDock({ items = [], className = '', defaultCollapsed = false, onCollapsedChange }) {
  const wrapperRef = React.useRef(null);
  const railRef = React.useRef(null);
  const stripRef = React.useRef(null);
  const segRefs = React.useRef([]);
  const btnRefs = React.useRef([]);

  const visibleRef = React.useRef(false);
  const appearingRef = React.useRef(true);
  const [visible, setVisible] = React.useState(false);
  const [pos, setPos] = React.useState({ x: 0, clip: HIDDEN_CLIP });
  const [collapsed, setCollapsed] = React.useState(defaultCollapsed);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [metrics, setMetrics] = React.useState(null);

  // Measure the icon strip (its content is absolutely placed, so it keeps its full width) and the pill's expanded
  // footprint. The dock can mount while hidden (display: none until the desktop layout is on), so measure again
  // whenever the strip gets a real size, rather than once.
  const boxRef = React.useRef(null), pillRef = React.useRef(null);
  const ids = items.map(i => i.id).join(',');
  React.useLayoutEffect(() => {
    const read = () => {
      const strip = stripRef.current ? stripRef.current.offsetWidth : 0;
      if (!strip) return;
      const rest = (pillRef.current ? pillRef.current.offsetWidth : 0) - (boxRef.current ? boxRef.current.offsetWidth : 0);
      setMetrics(o => (o && o.strip === strip && o.footprint === strip + rest ? o : { strip, footprint: strip + rest }));
    };
    read();
    const ro = new ResizeObserver(read);
    if (stripRef.current) ro.observe(stripRef.current);
    return () => ro.disconnect();
  }, [ids]);

  const reveal = React.useCallback(index => {
    const rail = railRef.current, seg = segRefs.current[index], btn = btnRefs.current[index], wrapper = wrapperRef.current;
    if (!rail || !seg || !btn || !wrapper) return;
    const railWidth = rail.offsetWidth || 1;
    const leftPct = (seg.offsetLeft / railWidth) * 100;
    const rightPct = ((railWidth - seg.offsetLeft - seg.offsetWidth) / railWidth) * 100;
    const segCenter = offsetLeftWithin(seg, wrapper) + seg.offsetWidth / 2;
    const btnCenter = offsetLeftWithin(btn, wrapper) + btn.offsetWidth / 2;
    appearingRef.current = !visibleRef.current;
    visibleRef.current = true;
    setVisible(true);
    setPos({ x: btnCenter - segCenter, clip: `inset(0px ${rightPct}% 0px ${leftPct}% round 10px)` });
  }, []);
  const hideTooltip = React.useCallback(() => { visibleRef.current = false; setVisible(false); }, []);

  const handleItem = item => {
    if (item.toggle && !item.menu) {
      hideTooltip();
      setCollapsed(c => { const n = !c; if (onCollapsedChange) onCollapsedChange(n); return n; });
    } else if (item.onClick) item.onClick();
  };

  const appearing = appearingRef.current;
  const indexed = items.map((item, index) => ({ item, index }));
  const toggles = indexed.filter(e => e.item.toggle);
  const icons = indexed.filter(e => !e.item.toggle);

  const face = item => (
    <span className="tdk-face">
      <span className="tdk-ic">{item.icon}</span>
      {item.badge && <span className="tdk-dot" />}
    </span>
  );
  const renderButton = (item, index) => (
    <button key={item.id} ref={el => { btnRefs.current[index] = el; }} type="button" className={'tdk-btn' + (item.current ? ' is-on' : '')}
      data-dock={item.id} aria-current={item.current ? 'page' : undefined} tabIndex={collapsed ? -1 : undefined}
      aria-keyshortcuts={item.shortcut ? item.shortcut.join('+') : undefined}
      onClick={() => handleItem(item)} onMouseEnter={() => reveal(index)} onFocus={() => reveal(index)}>
      {face(item)}<span className="tdk-sr">{item.label}</span>
    </button>
  );
  const renderToggle = (item, index) => {
    if (!item.menu) return (
      <button key={item.id} ref={el => { btnRefs.current[index] = el; }} type="button" className="tdk-btn" data-dock={item.id}
        aria-expanded={!collapsed} aria-label={collapsed ? 'Expand toolbar' : 'Collapse toolbar'}
        onClick={() => handleItem(item)} onMouseEnter={() => reveal(index)} onFocus={() => reveal(index)}>{face(item)}</button>
    );
    return (
      <span key={item.id} ref={el => { btnRefs.current[index] = el; }} className="tdk-anchor-wrap">
        <CircularMenu.Root open={menuOpen} onOpenChange={o => { setMenuOpen(o); if (o) hideTooltip(); }}>
          <CircularMenu.Anchor className={'tdk-btn' + (menuOpen ? ' is-open' : '')} data-dock={item.id} aria-label={item.label}
            onMouseEnter={() => { if (!menuOpen) reveal(index); }} onFocus={() => { if (!menuOpen) reveal(index); }}>
            {face(item)}
          </CircularMenu.Anchor>
          <CircularMenu.Content placement="top" radius={100} spread={110} aria-label={item.label}>
            {item.menu.map(mi => (
              <CircularMenu.Item key={mi.id} label={mi.label} onSelect={mi.onSelect} data-dock-menu={mi.id}
                className={mi.current ? 'is-on' : ''} aria-current={mi.current ? 'page' : undefined}>
                <span className="tdk-ic">{mi.icon}</span>
              </CircularMenu.Item>
            ))}
          </CircularMenu.Content>
        </CircularMenu.Root>
      </span>
    );
  };

  return (
    <div ref={wrapperRef} className={'tdk ' + className} style={metrics ? { width: metrics.footprint } : undefined}>
      <div className="tdk-railbox">
        <m.div ref={railRef} className="tdk-rail" initial={false}
          animate={{ x: pos.x, clipPath: pos.clip, opacity: visible ? 1 : 0 }}
          transition={{ opacity: { duration: 0.18, ease: EASE }, x: appearing ? { duration: 0 } : SPRING_X, clipPath: appearing ? { duration: 0 } : SPRING_CLIP }}
          aria-hidden="true">
          {items.map((item, i) => (
            <div key={item.id} ref={el => { segRefs.current[i] = el; }} className="tdk-seg">
              <div className="tdk-seg-in">
                {item.label}
                {item.shortcut && <span className="tdk-keys">{item.shortcut.map((k, n) => <kbd key={n}>{k}</kbd>)}</span>}
              </div>
            </div>
          ))}
        </m.div>
      </div>
      <div ref={pillRef} className="tdk-pill" onMouseLeave={hideTooltip}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) hideTooltip(); }}>
        <m.div key={metrics ? "measured" : "auto"} ref={boxRef} className="tdk-strip" initial={false}
          animate={metrics ? { width: collapsed ? 0 : metrics.strip, opacity: collapsed ? 0 : 1 } : undefined}
          style={metrics ? undefined : { width: 'auto' }}
          transition={{ width: COLLAPSE_SPRING, opacity: { duration: 0.18, ease: EASE } }}>
          <div ref={stripRef} className="tdk-strip-in">{icons.map(({ item, index }) => renderButton(item, index))}</div>
        </m.div>
        {toggles.map(({ item, index }) => <div key={item.id} className="tdk-pin">{renderToggle(item, index)}</div>)}
      </div>
    </div>
  );
}
export default ToolbarDock;

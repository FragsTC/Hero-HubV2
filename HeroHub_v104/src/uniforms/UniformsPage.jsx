// The Uniforms page in React. Staff: the allotment, the catalog, the order and My orders (./Shop.jsx). Admins also get
// Manage uniforms underneath (./Admin.jsx). Laid out like Field Reports and Checks: straight on the page, one-line
// summaries, hairline rows, square buttons, no bar graphs, no blur, nothing that moves on its own. Motion only on
// something that just happened: a card or row arriving or leaving, a highlight sliding, a number rolling.
import React, { useEffect, useState } from 'react';
import { Icon } from '../home/ui/index.jsx';
import { Sheet } from '../checks/Sheet.jsx';
import { useMedia } from '../checks/useMedia.js';
import { AdminPanel } from './Admin.jsx';
import { bridge } from './bridge.js';
import { Allotment, CartBar, CartBody, Catalog, MyOrders, PlaceButton, ReviewSheet, heroHtml } from './Shop.jsx';
import { U, isAdmin, useVersion } from './data.js';

function Hero({ html }) {
  if (!html) return null;
  return <div className="uf-hero" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function UniformsPage({ open }) {
  useVersion();
  const phone = useMedia('(max-width: 1023px)');
  const [tab, setTab] = useState('orders');
  const [focusStaff, setFocusStaff] = useState('');
  const [itemSheet, setItemSheet] = useState(null);
  const u = U(), admin = isAdmin();

  // js/uniforms.js loads the data when the screen opens (its goTo hook); this covers the page opening another way.
  useEffect(() => { if (open && u && !u.state.loaded && window.authUser) u.reload(); }, [open]);

  // How the rest of the app (the profile card's Edit link, "Add your first item") reaches this page.
  useEffect(() => {
    bridge.attach({
      editAllotment: id => { setTab('allotments'); setFocusStaff(String(id)); },
      addItem: () => { setTab('catalog'); setItemSheet({ item: null }); }
    });
    return () => bridge.detach();
  }, []);

  const S = u ? u.state : null;
  const lines = u ? u.cart.lines() : [], total = u ? u.cart.total() : 0, count = lines.reduce((n, l) => n + l.qty, 0);
  const snap = u ? u.review() : null;
  const adminPart = admin ? <AdminPanel tab={tab} setTab={setTab} focusStaff={focusStaff} onFocused={() => setFocusStaff('')} itemSheet={itemSheet} setItemSheet={setItemSheet} /> : null;
  const sheets = <>
    {u && <ReviewSheet snap={snap} />}
    {u && phone && <Sheet open={open && !!S.sheetOpen && !snap} title="Your order" onClose={() => u.setSheet(false)} className="uf-layer"
      footer={<div className="rc-acts uf-foot"><PlaceButton lines={lines} /></div>}>
      <CartBody S={S} lines={lines} total={total} />
    </Sheet>}
  </>;
  if (!open || !u) return sheets;

  if (!S.loaded) {
    return <div className="rh uf" data-no-tc data-uf-page="loading"><p className="uf-wait" role="status">Loading uniforms…</p>{sheets}</div>;
  }
  return (
    <div className={'rh uf' + (phone ? ' is-phone' : '')} data-no-tc data-uf-page="ok">
      {phone && <Hero html={heroHtml(S, total)} />}
      <h1 className="uf-h1">Uniforms</h1>
      {S.loadErr && S.items.length > 0 && <div className="uf-loaderr" role="alert"><Icon name="alert-triangle" size={16} /><span>Couldn’t refresh uniforms: {S.loadErr}</span><button type="button" className="uf-link" onClick={() => u.reload()}>Try again</button></div>}
      {!phone && <Allotment S={S} total={total} />}
      {phone && !S.bal && <Allotment S={S} total={total} />}
      <div className="uf-layout">
        <div className="uf-mainc">
          <h2 className="uf-h2">Catalog</h2>
          <Catalog S={S} phone={phone} admin={admin} onAddFirst={() => { setTab('catalog'); setItemSheet({ item: null }); }} />
          <MyOrders S={S} />
        </div>
        {!phone && <aside className="uf-cart" aria-label="Your order" data-uf-cart>
          <div className="uf-cart-head"><h2 className="uf-h2">Your order</h2><span className="uf-mut">{count} {count === 1 ? 'item' : 'items'}</span></div>
          <CartBody S={S} lines={lines} total={total} />
          <PlaceButton lines={lines} />
        </aside>}
      </div>
      {adminPart}
      {phone && <CartBar count={count} total={total} onOpen={() => u.setSheet(true)} />}
      {sheets}
    </div>
  );
}

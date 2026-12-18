// "How to earn points" (#points) in React: every way to score, one card each, the worked example and the fine print.
// The shop TV's QR code opens this screen (#points, js/notify.js after sign-in), and the Leaderboard links here.
// What each way is worth comes from window.hqPointKinds, so it always matches the board.
import { PageHero } from '../chrome/PageHero.jsx';
import React from 'react';
import * as m from 'motion/react-m';
import { Button, Icon } from '../home/ui/index.jsx';
import { FINE, GUIDE_SUB, RULES, example, kind, n } from './data.js';
import { Section, cardIn, stagger } from './parts.jsx';

const TONE = { '--m-success': 'g', '--m-warning': 'y', '--m-info': 'b', '--m-error': 'p', '--m-secondary': 'g' };
const stats = () => { if (typeof window.goTo === 'function') window.goTo('leaderboard'); };

function Way({ rule }) {
  const k = kind(rule[0]), up = rule[0] === 'upsell', per = kind('dollar')[2];
  return (
    <m.li className={'rh-card rp-way is-' + (TONE[k[3]] || 'b')} variants={cardIn} data-rp-way={rule[0]}>
      <div className="rp-way-top"><b className="rp-way-n">{k[1]}</b><span className="rp-way-ic" aria-hidden="true"><Icon name={rule[1]} size={20} /></span></div>
      <div className="rp-way-pts" aria-label={up ? k[2] + ' points plus ' + per + ' for every $100' : k[2] + ' points'}>
        <strong>{n(k[2])}</strong> <small>{up ? 'points, plus ' + per + ' per $100' : 'points'}</small>
      </div>
      <p>{rule[2]}</p>
    </m.li>
  );
}

export function PointsGuide() {
  const ex = example();
  return (
    <div className="rh rp rp-guide" data-rp-page="points">
      <PageHero icon="star" title="How to earn points" sub={GUIDE_SUB} className="rp-hero" />
      <header className="rp-top">
        <div className="rp-top-t"><h1 className="is-shown">How to earn points</h1><p className="rp-sub">{GUIDE_SUB}</p></div>
        <div className="rp-top-acts"><Button icon="trophy" onClick={stats}>See my stats</Button></div>
      </header>
      <m.div variants={stagger} initial="hidden" animate="show">
        <m.ul className="rp-ways" aria-label="Ways to earn points" variants={stagger}>
          {RULES.map(r => <Way key={r[0]} rule={r} />)}
        </m.ul>
        <div className="rp-guide-foot">
          <Section className="rp-ex" title="Example" icon="calculator">
            <div className="rp-ex-pts"><strong>{n(ex.total)}</strong> <small>points</small></div>
            <p>{ex.text}</p>
          </Section>
          <Section className="rp-fine" title="Good to know" icon="info">
            <ul className="rp-fine-l">{FINE.map(f => <li key={f}><Icon name="check" size={16} /><span>{f}</span></li>)}</ul>
          </Section>
        </div>
      </m.div>
    </div>
  );
}

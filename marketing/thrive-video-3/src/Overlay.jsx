// 🔤 Type. Few words, set large, tied to the objects they describe.
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {CUE, HIT, SHOT, clamp, mix, outCubic, outExpo, prog, seg} from './clock.js';
import {H, W} from './engine.js';
import {GO, LAND, LEVEL, moved} from './scenes/balance.js';
import {PIECES, landAt} from './scenes/place.js';

const SERIF = 'Cormorant', SANS = 'Outfit', LIGHT = '#F8F4FF', DIM = 'rgba(240,235,250,.82)', GOLDT = '#FFD48A';
const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const out = (t, b, d = .24) => 1 - prog(t, b - d, b);
const shade = '0 2px 22px rgba(5,2,12,.75)';

// Each line rises out of a mask while its focus sharpens
const Lines = ({t, lines, a, b, size, step = .11, color = LIGHT, weight = 600, lh = 1.06, align = 'left'}) => (
  <div style={{opacity: out(t, b), filter: `blur(${14 * (1 - out(t, b))}px)`, textAlign: align}}>
    {lines.map((l, i) => { const u = outExpo(prog(t, a + i * step, a + i * step + .85));
      return <div key={l} style={{overflow: 'hidden', fontSize: size, padding: '.04em .1em .26em', margin: '-.04em -.1em -.26em'}}><div style={{font: `${weight} ${size}px/${lh} ${SERIF}`, color, letterSpacing: '-.012em', transform: `translateY(${(1 - u) * 128}%)`, filter: `blur(${(1 - u) * 9}px)`, whiteSpace: 'nowrap', textShadow: shade}}>{l}</div></div>; })}
  </div>);
const Fade = ({t, a, b = 99, children, style, dy = 14}) => { const u = outCubic(prog(t, a, a + .45)); return <div style={{opacity: u * out(t, b), filter: `blur(${(1 - u * out(t, b)) * 8}px)`, transform: `translateY(${(1 - u) * dy}px)`, textShadow: shade, ...style}}>{children}</div>; };
const Pos = ({x, y, children, anchor = 'left'}) => <div style={{position: 'absolute', left: x, top: y, transform: anchor === 'center' ? 'translateX(-50%)' : undefined, textAlign: anchor === 'center' ? 'center' : 'left'}}>{children}</div>;
const Figure = ({label, value, size = 44, color = LIGHT, note}) => <><div style={{font: `500 26px/1.25 ${SANS}`, color: DIM, whiteSpace: 'nowrap'}}>{label}</div><div style={{font: `600 ${size}px/1.1 ${SANS}`, color, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap'}}>{value}</div>{note}</>;

const Title = ({t}) => <Pos x={W / 2} y={906} anchor="center"><Lines t={t} a={.55} b={HIT.title - .12} size={58} align="center" lines={['Big decisions. Half the picture.']} /></Pos>;
const Place = ({t, P, anchors}) => { const b = SHOT.missing; return <>
  {PIECES.map((p, i) => { const [x, y] = P(anchors[i]); return <Pos key={p.k} x={x} y={y - 96} anchor="center"><Fade t={t} a={landAt(p) - .12} b={b}><Figure label={p.label} value={p.value} color={p.debt ? '#CDB6FF' : LIGHT} size={42} /></Fade></Pos>; })}
  <Pos x={W / 2} y={770} anchor="center"><Lines t={t} a={CUE.one - .15} b={b} size={104} align="center" lines={['Everything in one place.']} /><Fade t={t} a={CUE.one + .45} b={b} style={{font: `400 34px/1.4 ${SANS}`, color: DIM, marginTop: 14}}>What you own, what you owe, and what’s left: $640,000.</Fade></Pos></>; };
const Missing = ({t}) => { const b = SHOT.source, a = CUE.missing; return <Pos x={W / 2} y={726} anchor="center"><Lines t={t} a={a - .22} b={b} size={104} align="center" lines={['Know what’s still missing.']} /><Fade t={t} a={a + .3} b={b} style={{font: `400 34px/1.4 ${SANS}`, color: LIGHT, marginTop: 14}}>33 of 36 statements received. <span style={{color: GOLDT, fontWeight: 500}}>3 to follow up.</span></Fade></Pos>; };
const Source = ({t, P, anchors}) => { const b = SHOT.balance, a = CUE.behind + .34, [x, y] = P(anchors.num); return <>
  <Pos x={Math.max(108, x + 4)} y={y + 22}><Fade t={t} a={a - .04} b={b} style={{font: `500 28px/1.35 ${SANS}`, color: DIM}}>Deposited, but not reported.<br />Unresolved until explained.</Fade></Pos>
  <Pos x={W / 2} y={810} anchor="center"><Lines t={t} a={a} b={b} size={104} align="center" lines={['See where each finding came from.']} /></Pos></>; };
const Balance = ({t, P, anchors}) => { const b = SHOT.close - .12, n = moved(t), wide = GO + .15, A = P(anchors.a), B = P(anchors.b);
  const run = (from, to) => mix(from, to, clamp((t - LAND) / (LEVEL - LAND + .12)) * (n > 0)), k = t > LEVEL + .1;
  return <>
    {[[A, 'Spouse A', run(250000, 320000)], [B, 'Spouse B', run(390000, 320000)]].map(([[x, y], label, v]) => <Pos key={label} x={x} y={y + 40} anchor="center"><Fade t={t} a={wide} b={b}><Figure label={`${label} keeps`} value={usd(Math.round(v / 1000) * 1000)} size={52} color={k ? GOLDT : LIGHT} /></Fade></Pos>)}
    <Pos x={120} y={350}><Lines t={t} a={CUE.keeps + .1} b={b} size={104} lines={['Know what you', 'keep before', 'you sign.']} /><Fade t={t} a={LEVEL + .15} b={b} style={{font: `400 33px/1.45 ${SANS}`, color: LIGHT, marginTop: 28}}>One scenario to compare:<br />a $70,000 equalization payment.</Fade></Pos></>; };
const I = () => <span style={{position: 'relative'}}>ı<span style={{position: 'absolute', left: '50%', top: '.27em', width: '.135em', height: '.135em', marginLeft: '-.0675em', borderRadius: 9, background: '#A56BFF'}} /></span>;
const Close = ({t}) => { const wm = seg(t, HIT.logo + .75, HIT.logo + 1.5, outCubic); return <>
  <Pos x={W / 2} y={432} anchor="center"><div style={{opacity: wm, filter: `blur(${(1 - wm) * 8}px)`, font: `400 64px/1.1 Montserrat`, color: '#fff', whiteSpace: 'nowrap', textShadow: shade}}>thr<I />ve f<I />nanc<I />al</div></Pos>
  <Pos x={W / 2} y={552} anchor="center"><div style={{display: 'flex', gap: 34, justifyContent: 'center'}}>{[['Organized.', CUE.organized], ['Informed.', CUE.informed], ['Ready.', CUE.ready]].map(([l, a]) => <Lines key={l} t={t} a={a - .06} b={99} size={128} lines={[l]} />)}</div>
    <Fade t={t} a={CUE.informed + .3} style={{font: `400 36px/1.4 ${SANS}`, color: LIGHT, marginTop: 14}}>Financial transparency for divorce</Fade>
    <Fade t={t} a={CUE.ready + .15} style={{marginTop: 40, display: 'inline-block', font: `500 40px/1 ${SANS}`, color: '#fff', background: '#7C3AED', borderRadius: 14, padding: '26px 44px 28px', textShadow: 'none'}}>thrivefinancial.app</Fade></Pos>
  <Pos x={W / 2} y={1016} anchor="center"><Fade t={t} a={CUE.informed} style={{font: `400 24px/1.3 ${SANS}`, color: 'rgba(240,235,250,.8)', whiteSpace: 'nowrap'}}>Illustrative data. Thrive Financial is financial analysis software, not legal advice.</Fade></Pos></>; };

const PARTS = {title: Title, place: Place, missing: Missing, source: Source, balance: Balance, close: Close};
export const Overlay = ({engine, shot, name, t}) => {
  const view = shot.at(t), P = (p) => engine.project(view, p), Part = PARTS[name];
  const low = {place: seg(t, CUE.one - .3, CUE.one + .4), missing: seg(t, CUE.missing - .4, CUE.missing + .2), source: seg(t, CUE.behind + .1, CUE.behind + .8), title: .5 * seg(t, .3, 1) * out(t, HIT.title, .6)}[name] ?? 0;
  return <AbsoluteFill style={{background: low ? `linear-gradient(0deg, rgba(4,1,10,${.82 * low}) 0%, rgba(4,1,10,${.6 * low}) 20%, rgba(4,1,10,0) 42%)` : undefined}}><Part t={t} P={P} anchors={shot.anchors?.(t)} />
    {t > SHOT.place + .5 && t < SHOT.close - .15 && <Pos x={W - 270} y={52}><div style={{font: `400 24px/1 ${SANS}`, color: 'rgba(240,235,250,.74)', width: 180, textAlign: 'right', textShadow: shade}}>Illustrative data</div></Pos>}</AbsoluteFill>;
};

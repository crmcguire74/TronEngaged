// 🔤 Type. Few words, set large, tied to the objects they describe.
import React from 'react';
import {AbsoluteFill} from 'remotion';
import {CUE, SHOT, clamp, mix, outCubic, outExpo, prog, seg, smooth} from './clock.js';
import {H, W} from './engine.js';
import {DROP} from './scenes/scale.js';

const SERIF = 'Cormorant', SANS = 'Outfit', LIGHT = '#F6F1FF', DIM = 'rgba(237,232,248,.74)', GOLDT = '#FFD48A';
const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const out = (t, b, d = .28) => 1 - prog(t, b - d, b);

// Each line rises out of a mask while its focus sharpens
const Lines = ({t, lines, a, b, size, step = .11, color = LIGHT, weight = 600, font = SERIF, lh = 1.06, align = 'left'}) => (
  <div style={{opacity: out(t, b), filter: `blur(${10 * (1 - out(t, b))}px)`, textAlign: align}}>
    {lines.map((l, i) => { const u = outExpo(prog(t, a + i * step, a + i * step + .85));
      return <div key={l} style={{overflow: 'hidden', fontSize: size, padding: '.04em .1em .26em', margin: '-.04em -.1em -.26em'}}><div style={{font: `${weight} ${size}px/${lh} ${font}`, color, letterSpacing: font === SERIF ? '-.012em' : 0, transform: `translateY(${(1 - u) * 128}%)`, filter: `blur(${(1 - u) * 7}px)`, whiteSpace: 'nowrap'}}>{l}</div></div>; })}
  </div>);
const Fade = ({t, a, b = 99, children, style, dy = 14}) => { const u = outCubic(prog(t, a, a + .5)); return <div style={{opacity: u * out(t, b), transform: `translateY(${(1 - u) * dy}px)`, ...style}}>{children}</div>; };
const Pos = ({x, y, children, w, anchor = 'left'}) => <div style={{position: 'absolute', left: x, top: y, width: w, transform: anchor === 'center' ? 'translateX(-50%)' : undefined, textAlign: anchor === 'center' ? 'center' : 'left'}}>{children}</div>;
// A figure that rides on top of an object
const Tag = ({at: [x, y], label, value, t, a, b, size = 62, color = LIGHT, up = 128}) => (
  <Pos x={x} y={y - up} anchor="center"><Fade t={t} a={a} b={b}><div style={{font: `500 27px/1.2 ${SANS}`, color: DIM, whiteSpace: 'nowrap'}}>{label}</div><div style={{font: `600 ${size}px/1.05 ${SANS}`, color, letterSpacing: '.004em', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap'}}>{value}</div></Fade></Pos>);

const Ring = ({t}) => <Pos x={120} y={420}><Lines t={t} a={1.8} b={CUE.half + .5} size={68} lines={['In a divorce,', 'everyone talks', 'about half.']} /></Pos>;
const Papers = ({t}) => <Pos x={120} y={410}><Lines t={t} a={CUE.thrive + .12} b={8.62} size={96} lines={['Thrive reads', 'the paperwork.']} /><Fade t={t} a={CUE.thrive + .55} b={8.62} style={{font: `400 34px/1.45 ${SANS}`, color: LIGHT, marginTop: 26}}>Statements, tax returns and<br />affidavits, analyzed together.</Fade></Pos>;
const Stacks = ({t, P, anchors}) => {
  const r = P(anchors.reported), d = P(anchors.deposits), b = SHOT.trace, n1 = 100000 * outCubic(prog(t, CUE.reported, CUE.hundred + .5));
  const u = outExpo(prog(t, CUE.sixty - .02, CUE.sixty + .8));
  return <>
    <Tag at={r} t={t} a={CUE.hundred + .22} b={b} label="Reported income" value={usd(Math.round(n1 / 1000) * 1000)} />
    <Tag at={d} t={t} a={CUE.sixty + .3} b={b} label="Deposits found" value="$160,000" />
    <Pos x={P(anchors.grow)[0]} y={P(anchors.grow)[1] - 46}><Fade t={t} a={CUE.deposits + .05} b={CUE.sixty - .02} dy={0}><div style={{font: `500 27px/1.2 ${SANS}`, color: DIM}}>Deposits found</div><div style={{font: `600 74px/1.05 ${SANS}`, color: t > CUE.sixtyK ? GOLDT : LIGHT, letterSpacing: '.004em', fontVariantNumeric: 'tabular-nums'}}>{usd(Math.round(anchors.count / 1000) * 1000)}</div></Fade></Pos>
    <Pos x={1205} y={300}><div style={{opacity: u * out(t, b), font: `600 168px/1 ${SANS}`, letterSpacing: '-.012em', color: GOLDT, transform: `translateX(${(1 - u) * 60}px)`, filter: `blur(${(1 - u) * 14}px)`, marginLeft: -8, fontVariantNumeric: 'tabular-nums'}}>$60,000</div>
      <Fade t={t} a={CUE.sixty + .35} b={b} style={{font: `400 34px/1.4 ${SANS}`, color: LIGHT, marginTop: 10}}>deposited, but not reported.<br />Unresolved until explained.</Fade>
      <div style={{marginTop: 62}}><Lines t={t} a={CUE.sixty + .38} b={b} size={82} lines={['The numbers', 'don’t always match.']} /></div>
      <Fade t={t} a={CUE.sixty + .8} b={b} style={{font: `400 24px/1.45 ${SANS}`, color: DIM, marginTop: 30}}>Deposits exclude transfers between own<br />accounts, loans and refunds.</Fade></Pos></>;
};
const Trace = ({t}) => <Pos x={120} y={842}><Lines t={t} a={CUE.nobody + .22} b={SHOT.scale} size={84} lines={['A missing account can still leave a trail.']} /><Fade t={t} a={CUE.drafts} b={SHOT.scale} style={{font: `400 32px/1.4 ${SANS}`, color: DIM, marginTop: 12}}>Thrive drafts the discovery request for you or your attorney to review.</Fade></Pos>;
const Scale = ({t, P, anchors}) => { const b = SHOT.dawn; return <>
  {[['a', 'Spouse A', '$450,000', CUE.split - .1, DROP], ['b', 'Spouse B', '$450,000', CUE.split - .1, DROP], ['a', 'After $200,000 debt', '$250,000', DROP + .62, b], ['b', 'After $60,000 debt', '$390,000', DROP + .62, b]].map(([k, label, value, a0, b0]) => <Tag key={k + value} at={P(anchors[k])} t={t} a={a0} b={b0} label={label} value={value} size={56} />)}
  <Pos x={120} y={330}><Lines t={t} a={CUE.same - .3} b={b} size={92} lines={['An equal split', 'can look different', 'after debt.']} /><Fade t={t} a={DROP + .8} b={b} style={{font: `400 33px/1.45 ${SANS}`, color: LIGHT, marginTop: 30}}>A $140,000 difference to model<br />before anyone signs.</Fade></Pos></>; };
const Dawn = ({t, P, anchors}) => { const [x, y] = P(anchors.base), wm = seg(t, CUE.know + .5, CUE.know + 1.3, outCubic), I = () => <span style={{position: 'relative'}}>ı<span style={{position: 'absolute', left: '50%', top: '.27em', width: '.135em', height: '.135em', marginLeft: '-.0675em', borderRadius: 9, background: '#9C5BFF'}} /></span>; return <>
  <Pos x={x} y={y - 6} anchor="center"><div style={{opacity: wm, font: `400 62px/1.1 Montserrat`, color: '#fff', letterSpacing: '.01em', whiteSpace: 'nowrap', transform: `translateY(${(1 - wm) * 16}px)`}}>thr<I />ve f<I />nanc<I />al</div><Fade t={t} a={CUE.find} style={{font: `400 31px/1.4 ${SANS}`, color: 'rgba(246,241,255,.9)', marginTop: 10, whiteSpace: 'nowrap'}}>Financial transparency for divorce</Fade></Pos>
  <Pos x={965} y={258}>{[['Know what you have.', CUE.know], ['Find what’s missing.', CUE.find], ['Understand what’s at stake.', CUE.understand]].map(([l, a]) => <div key={l} style={{marginBottom: 20}}><Lines t={t} a={a - .08} b={99} size={82} lines={[l]} /></div>)}
    <Fade t={t} a={CUE.understand + .5} style={{marginTop: 48, display: 'inline-block', font: `500 38px/1 ${SANS}`, color: '#fff', background: '#7C3AED', borderRadius: 14, padding: '26px 40px 28px'}}>thrivefinancial.app</Fade></Pos>
  <Pos x={W / 2} y={1016} anchor="center"><Fade t={t} a={CUE.find} style={{font: `400 24px/1.3 ${SANS}`, color: 'rgba(237,232,248,.72)', whiteSpace: 'nowrap'}}>Illustrative data. Thrive Financial is financial analysis software, not legal advice.</Fade></Pos></>; };

export const Overlay = ({engine, shot, name, t}) => {
  const view = shot.at(t), P = (p) => engine.project(view, p), Part = {ring: Ring, papers: Papers, stacks: Stacks, trace: Trace, scale: Scale, dawn: Dawn}[name];
  const scrim = name === 'papers' ? `linear-gradient(90deg, rgba(8,3,18,${.72 * seg(t, 5.7, 6.3) * out(t, 8.7)}) 0%, rgba(8,3,18,0) 58%)` : name === 'trace' ? `linear-gradient(0deg, rgba(3,1,8,${.93 * seg(t, CUE.nobody, CUE.nobody + .5)}) 0%, rgba(3,1,8,0) 36%)` : undefined;
  return <AbsoluteFill style={{background: scrim}}><Part t={t} P={P} anchors={shot.anchors?.(t)} />
    {t > SHOT.stacks + .4 && t < SHOT.dawn && <Pos x={120} y={64}><div style={{font: `400 22px/1 ${SANS}`, color: 'rgba(237,232,248,.62)'}}>Illustrative data</div></Pos>}</AbsoluteFill>;
};

import React, {useCallback, useEffect, useRef, useState} from 'react';
import {AbsoluteFill, Composition, continueRender, delayRender, registerRoot, staticFile, useCurrentFrame, getInputProps} from 'remotion';
import {DURATION, FPS} from './clock.js';
import {H, W, createEngine} from './engine.js';
import {loadFonts} from './materials.js';
import {SHOTS, shotAt} from './shots.js';
import {Overlay} from './Overlay.jsx';

const {spp = 1} = getInputProps();

// 🎬 One canvas for the whole film. Scenes are built the first time a frame needs them.
const Stage = ({onReady}) => {
  const frame = useCurrentFrame(), ref = useRef(null), engine = useRef(null), cache = useRef({});
  const [boot] = useState(() => delayRender('boot', {timeoutInMilliseconds: 600000}));
  const [ready, setReady] = useState(false);
  useEffect(() => { loadFonts(staticFile).then(() => { engine.current = createEngine(ref.current); setReady(true); continueRender(boot); }); }, [boot]);
  const draw = useCallback(async (f) => {
    const t = (f + .5) / FPS, name = shotAt(t);
    cache.current[name] ??= SHOTS[name](engine.current.gl, staticFile);
    const shot = await cache.current[name];
    engine.current.render(shot, t, spp);
    onReady({engine: engine.current, shot, name, t});
  }, [onReady]);
  useEffect(() => { if (!ready) return; const h = delayRender(`frame ${frame}`, {timeoutInMilliseconds: 600000}); draw(frame).then(() => requestAnimationFrame(() => continueRender(h))).catch((e) => { console.error(e.stack); throw e; }); }, [frame, ready, draw]);
  return <canvas ref={ref} width={W} height={H} style={{width: W, height: H}} />;
};

const Film = () => {
  const [view, setView] = useState(null);
  return <AbsoluteFill style={{background: '#030108'}}><Stage onReady={setView} />{view && <Overlay {...view} />}</AbsoluteFill>;
};
registerRoot(() => <Composition id="film" component={Film} width={W} height={H} fps={FPS} durationInFrames={DURATION * FPS} />);

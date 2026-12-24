// 🔤 Solid type: each letter is its own mesh, so each one can move alone
import * as THREE from 'three';
import {TTFLoader} from 'three/examples/jsm/loaders/TTFLoader.js';
import {Font} from 'three/examples/jsm/loaders/FontLoader.js';

export const loadFont3d = async (url, name) => new Font(new TTFLoader().parse(await (await fetch(url(`fonts/${name}.ttf`))).arrayBuffer()));
export const text3d = (font, s, size, depth, {track = 0, bevel = .012, curve = 14} = {}) => {
  const scale = size / font.data.resolution;
  const {letters, x} = [...s].reduce(({letters, x}, ch) => {
    const adv = (font.data.glyphs[ch] ?? font.data.glyphs['?']).ha * scale + track;
    if (ch === ' ') return {letters, x: x + adv};
    const shapes = font.generateShapes(ch, size), g = new THREE.ExtrudeGeometry(shapes, {depth, curveSegments: curve, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * .7, bevelSegments: 4});
    g.translate(0, 0, -depth / 2);
    // ✏️ points along the outline, for lights that trace the letter
    const outline = shapes.flatMap((sh) => [sh, ...sh.holes]).flatMap((c) => c.getSpacedPoints(Math.ceil(c.getLength() / (size * .045))).map((p) => [p.x, p.y]));
    return {letters: [...letters, {g, x, ch, outline}], x: x + adv};
  }, {letters: [], x: 0});
  return {letters, width: x - track};
};

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const srcPath = path.join(root, 'src', 'impasto-gl.js');
const esmPath = path.join(root, 'dist', 'impasto-gl.esm.js');
const umdPath = path.join(root, 'dist', 'impasto-gl.umd.js');

const src = fs.readFileSync(srcPath, 'utf8');

// 1. ESM distribution
fs.writeFileSync(esmPath, src, 'utf8');

// 2. UMD/Browser distribution (exposes window.ImpastoGL, CommonJS, AMD)
const umdBody = src
  .replace(/export const /g, 'const ')
  .replace(/export function /g, 'function ')
  .replace(/export default ImpastoGL;\s*$/, 'return ImpastoGL;');

const umd = `/*!
 * ImpastoGL v1.0.0 — Real-Time 3D Oil Painting Engine for WebGL
 * https://github.com/arieldaniely/impasto-gl
 * MIT License — Copyright (c) 2026 Ariel Daniely
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ImpastoGL = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : this, function () {
  'use strict';
${umdBody}
}));
`;

fs.writeFileSync(umdPath, umd, 'utf8');
console.log('Built dist/impasto-gl.esm.js and dist/impasto-gl.umd.js');

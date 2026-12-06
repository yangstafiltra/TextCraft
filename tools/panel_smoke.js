#!/usr/bin/env node
/*
 * Headless smoke test for the generated ScriptUI panel.
 *
 * It stubs the small part of ScriptUI the panel uses, loads the checked-in
 * panel and exercises the list, search, category filter and parameter fields.
 * It does not build layers; that path is covered by the host build checks.
 *
 * Usage: node tools/panel_smoke.js [panel file]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let lastWindow = null;
let windows = 0;

class Control {
  constructor(type, text) {
    this.type = type;
    this.text = text || '';
    this.children = [];
    this.items = [];
    this._selection = null;
    this.enabled = true;
    this.properties = {};
    this.graphics = {
      font: null,
      newPen: () => ({}), newBrush: () => ({}),
      newPath() {}, rectPath() {}, ellipsePath() {}, moveTo() {}, lineTo() {},
      fillPath() {}, strokePath() {}
    };
    this.preferredSize = [100, 20];
    this.alignment = ['fill', 'top'];
    this.margins = 0;
    this.spacing = 0;
    this.orientation = 'column';
    this.alignChildren = ['fill', 'top'];
    this.size = [100, 20];
    this.bounds = [0, 0, 100, 20];
    this.layout = { layout() {}, resize() {} };
    if ((type === 'dropdownlist' || type === 'listbox') && Array.isArray(text)) {
      this.items = text.map((label, index) => ({ text: label, index }));
    }
  }
  addEventListener(name, fn, capture) {
    const bag = capture ? '_capture' : '_listeners';
    (this[bag] || (this[bag] = {}));
    (this[bag][name] || (this[bag][name] = [])).push(fn);
  }
  dispatch(name, event) {
    event = event || {};
    event.type = event.type || name;
    event.target = this;
    const path = [];
    for (let p = this; p; p = p.parent) path.unshift(p);
    for (const control of path) {
      const cap = control._capture && control._capture[name];
      if (cap) for (const fn of cap) fn.call(control, event);
      if (control === this) {
        const own = control._listeners && control._listeners[name];
        if (own) for (const fn of own) fn.call(control, event);
      }
    }
    for (let i = path.length - 2; i >= 0; i -= 1) {
      const bub = path[i]._listeners && path[i]._listeners[name];
      if (bub) for (const fn of bub) fn.call(path[i], event);
    }
  }
  add(type, bounds, text, props) {
    if (type === 'item') {
      const item = { text: text || bounds || '', index: this.items.length };
      this.items.push(item);
      return item;
    }
    const child = new Control(type, text);
    if (props && typeof props === 'object') {
      if (typeof props.min === 'number') child.min = props.min;
      if (typeof props.max === 'number') child.max = props.max;
    }
    child.parent = this;
    this.children.push(child);
    return child;
  }
  removeAll() { this.items = []; this._selection = null; }
  show() { this.shown = true; }
  close() { this.closed = true; }
  get selection() {
    if (this._selection === null || this._selection === undefined) return null;
    return this.items[this._selection] || null;
  }
  set selection(value) {
    if (value === null || value === undefined) this._selection = null;
    else if (typeof value === 'number') this._selection = value;
    else if (typeof value === 'object' && typeof value.index === 'number') {
      this._selection = value.index;
    }
  }
}

function Window(kind, title) {
  windows += 1;
  const window = new Control('window', title);
  window.kind = kind;
  lastWindow = window;
  return window;
}

const sandbox = {
  Window,
  ScriptUI: { newFont: () => ({}) },
  alert: () => {},
  console,
};

const file = process.argv[2] || path.join('panel', 'TextCraft.jsx');
const source = fs.readFileSync(file, 'utf8');
vm.runInNewContext(source, sandbox, { filename: file });

const root = lastWindow;
if (!root) throw new Error('panel did not create a window');
const all = [];
(function walk(control) {
  all.push(control);
  for (const child of control.children) walk(child);
})(root);

const find = (type, text) => all.find((control) =>
  control.type === type && (text === undefined || control.text === text));
const search = all.find((control) =>
  control.type === 'edittext' && control.helpTip && control.helpTip.includes('Search'));
const category = all.find((control) =>
  control.type === 'dropdownlist' && control.items.some((item) => /All categories/i.test(item.text)));
const theme = all.find((control) =>
  control.type === 'dropdownlist' && control.items.length === 8);
const build = find('button', 'Build');
const content = all.find((control) =>
  control.type === 'edittext' && control.helpTip === undefined);
const list = find('listbox');

if (!list || !search || !category || !theme || !build) throw new Error('missing control');
if (list.items.length !== 141) throw new Error('expected 141 rows, got ' + list.items.length);
if (!build.enabled) throw new Error('Build should be enabled');

// Five named sections, category tabs and one filled primary action.
for (const label of ['LIBRARY', 'SELECTION', 'PREVIEW', 'PARAMETERS', 'ACTIONS']) {
  if (!find('statictext', label)) throw new Error('missing section: ' + label);
}
const buttons = all.filter((control) => control.type === 'button');
if (buttons.length !== 11) throw new Error('expected 11 buttons, got ' + buttons.length);
if (!find('button', 'Insert')) throw new Error('primary Insert button missing');
if (!all.some((control) => control.type === 'statictext' && control.text === '25 FRAMES')) {
  throw new Error('preview frame tag missing');
}
const tabs = all.filter((control) => control.type === 'button'
  && ['全部', '文字动画', '文字3D', '持续'].includes(control.text));
if (tabs.length !== 4) throw new Error('category tabs missing');
tabs[2].onClick();
if (list.items.length !== 30) throw new Error('3D tab mapped to wrong category');
tabs[0].onClick();

// One normal animated preview: 25 frames, advancing on each task tick.
const previewImages = all.filter((control) => control.type === 'image');
if (previewImages.length !== 1) {
  throw new Error('expected a single preview, got ' + previewImages.length);
}
const preview = previewImages[0];
if (preview.preferredSize[0] !== 480) {
  throw new Error('preview too small: ' + preview.preferredSize[0]);
}
if (!preview.image || !preview.image.endsWith('/f_00.png')) {
  throw new Error('preview did not load first frame: ' + preview.image);
}
sandbox.__ccTickPreview();
if (!preview.image.endsWith('/f_01.png')) {
  throw new Error('preview did not advance a frame: ' + preview.image);
}

// Selection must work from the list — this regressed when the grid was added.
const typewriterIdx = list.items.findIndex((item) => item.text.includes('打字机'));
if (typewriterIdx < 0) throw new Error('typewriter preset missing');
list.selection = typewriterIdx;
list.onChange();
if (!list.items[typewriterIdx].text.includes('打字机')) throw new Error('wrong selected row');
if (!preview.image.includes('/frames/typewriter/')) {
  throw new Error('selection did not switch preview: ' + preview.image);
}

search.text = 'typewriter';
search.onChanging();
if (list.items.length !== 1) throw new Error('search failed: ' + list.items.length);
if (!list.items[0].text.includes('打字机')) throw new Error('wrong search row');

search.text = '';
search.onChanging();
if (list.items.length !== 141) throw new Error('clearing search failed');

const textMotion = category.items.findIndex((item) => item.text === 'Text Motion');
category.selection = textMotion;
category.onChange();
if (list.items.length !== 93) throw new Error('category filter failed: ' + list.items.length);
if (!list.items.every((item) => item.text.includes('text-motion'))) {
  throw new Error('wrong category rows');
}
if (!content || !content.enabled) throw new Error('content field should be enabled');
if (!content.text.length) throw new Error('content default is empty');
const rowsTextMotion = list.items.length;

const textLoop = category.items.findIndex((item) => item.text.includes('持续'));
category.selection = textLoop;
category.onChange();
if (list.items.length !== 18) throw new Error('loop count failed: ' + list.items.length);
if (!list.items.every((item) => item.text.includes('text-loop'))) {
  throw new Error('wrong loop rows');
}
const cycleLabel = all.find((control) => control.type === 'statictext' && control.text === '周期');
const infinity = all.find((control) => control.type === 'edittext' && control.text === '∞');
if (!cycleLabel) throw new Error('loop cycle label missing');
if (!infinity || infinity.enabled) throw new Error('loop should disable the exit field');
if (!all.some((control) => control.type === 'statictext' && control.text === '∞ LOOP')) {
  throw new Error('loop preview tag missing');
}
const rowsTextLoop = list.items.length;

category.selection = textMotion;
category.onChange();
const coilIdx = list.items.findIndex((item) => item.text.includes('弹簧盘绕'));
if (coilIdx < 0) throw new Error('option preset missing');
list.selection = coilIdx;
list.onChange();
if (!find('statictext', '圈数') || !find('statictext', '阻尼')) {
  throw new Error('per-effect option sliders missing');
}

// An English typography preset carries a curve; selecting it shows the curve
// picker, and a preset cell writes four control points back.
const underlineIdx = list.items.findIndex((item) => item.text.includes('下划线'));
if (underlineIdx < 0) throw new Error('underline preset missing');
list.selection = underlineIdx;
list.onChange();
if (!find('statictext', '缓动曲线 · EASING')) throw new Error('curve section missing');
const curveSurface = all.find((control) => control.type === 'group'
  && control.helpTip && control.helpTip.includes('蓝色端点'));
if (!curveSurface) throw new Error('curve surface missing');
if (typeof curveSurface.onDraw !== 'function') throw new Error('curve surface not drawn');
curveSurface.size = [260, 436];
const curveName = all.find((control) => control.type === 'statictext'
  && ['线性', '平滑', '柔和', '缓出', '缓入', '双向', '急入', '疾出', '骤停',
    '预备', '过冲', '回弹', '重冲', '轻缓', '前快', '后快', '正弦入', '正弦出',
    '正弦进', '二次进', '五次出', '指数出', '圆形出', '回退', '自定义']
    .indexOf(control.text) >= 0);
if (!curveName) throw new Error('curve name label missing');
// Click the first preset cell (linear) directly on the shared surface.
curveSurface.dispatch('mousedown', { clientX: 20, clientY: 260 + 20 });
if (curveName.text !== '线性') {
  throw new Error('preset click failed: ' + curveName.text);
}
// Drag the first handle from the default smooth curve. The square is 260 with
// pad 42 and span 176; P1 starts at (0.33, 0).
curveSurface.dispatch('mousedown', { clientX: 42, clientY: 42 + 176 });
curveSurface.dispatch('mousemove', {
  clientX: 42 + 0.6 * 176, clientY: 42 + (1 - 0.4) * 176, buttons: 1,
});
curveSurface.dispatch('mouseup', { clientX: 42 + 0.6 * 176, clientY: 42 + (1 - 0.4) * 176 });
if (curveName.text !== '自定义') {
  throw new Error('handle drag failed: ' + curveName.text);
}
// The canvas must be a direct child of the panel root, like the proven curve
// panels; a group nested inside another group can miss the pointer.
if (curveSurface.parent !== root) throw new Error('curve surface is not a root child');
if (!(root._capture && root._capture.mousedown && root._capture.mousedown.length)) {
  throw new Error('curve root fallback missing');
}

// The native dropdown remains a reliable fallback.
const curveBox = all.find((control) => control.type === 'dropdownlist'
  && control.items.length === 24);
if (!curveBox) throw new Error('curve dropdown missing');
curveBox.selection = 11; // 回弹
curveBox.onChange();
if (curveName.text !== '回弹') {
  throw new Error('curve dropdown failed: ' + curveName.text);
}
// Root fallback: the host may target the panel instead of the canvas. The
// event is rebuilt from the layout bounds and the same hit test runs.
curveBox.selection = 1; // 平滑 -> P1 at (0.37, 0)
curveBox.onChange();
curveSurface.size = [176, 292];
curveSurface.__lb = [20, 180, 196, 472];
const pad176 = 28, span176 = 120;
root.dispatch('mousedown', {
  clientX: 20 + pad176 + 0.37 * span176,
  clientY: 180 + pad176 + span176,
});
root.dispatch('mousemove', {
  clientX: 20 + pad176 + 0.6 * span176,
  clientY: 180 + pad176 + (1 - 0.4) * span176, buttons: 1,
});
root.dispatch('mouseup', {});
if (curveName.text !== '自定义') {
  throw new Error('root fallback drag failed: ' + curveName.text);
}

console.log(JSON.stringify({
  windows,
  previewWidth: preview.preferredSize[0],
  rowsAll: 141,
  rowsTextMotion,
  rowsTextLoop,
  categories: category.items.length,
  themes: theme.items.length,
  contentDefault: content.text.slice(0, 40),
  shown: !!root.shown,
}));

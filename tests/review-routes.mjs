import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve, sep} from 'node:path';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const site = new URL('../review-site/', import.meta.url);
const fixtures = process.env.FLOATING_RECONSTRUCTION_ROOT
  ? pathToFileURL(resolve(process.env.FLOATING_RECONSTRUCTION_ROOT) + sep)
  : new URL('../../minecraft-image-reconstruction/', import.meta.url);
const run = 'floating-v1-guarded-refit';
const markup = readFileSync(new URL('index.html', site), 'utf8');
const script = readFileSync(new URL('app.js', site), 'utf8');
const currentManifest = new URL(`benchmark/reviews/mobile-review-runs/${run}/manifest.json`, fixtures);
const manifest = existsSync(currentManifest) ? currentManifest : new URL(`review-site/runs/${run}/manifest.json`, fixtures);
const data = JSON.parse(readFileSync(manifest, 'utf8'));
const definitions = script.slice(0, script.indexOf('\nmain().catch'));

for (const [view, path, embedded] of [
  ['scores', `/runs/${run}/scores`],
  ['review', `/runs/${run}/review`],
  ['review', `/?run=${run}&view=review#${data.cases[0].id}`],
  ['scores', '/', true],
]) {
  test(`${embedded ? 'the embedded fixture at' : 'the route'} ${path} selects the ${view} template`, async () => {
    const rendered = new Error('Route initialized and template selected');
    const app = {replaceChildren(templateId) {
      assert.equal(templateId, `${view}-view`);
      throw rendered;
    }};
    const nav = {hidden: true};
    const document = {
      querySelector(selector) {
        if (selector === '#app') return app;
        if (selector === '#run-nav') return nav;
        if (selector === '#embedded-run') return embedded ? {textContent: JSON.stringify(data)} : null;
        if (selector.endsWith('-link')) return {setAttribute() {}};
        const templateId = selector.slice(1);
        if (markup.includes(`<template id="${templateId}">`)) {
          return {content: {cloneNode: () => templateId}};
        }
        return null;
      },
    };
    const main = runInNewContext(definitions + '\nmain()', {
      document,
      location: new URL(path, 'https://example.test'),
      URLSearchParams,
      fetch: async path => {
        assert.ok(!embedded, 'An embedded run must not request a manifest');
        assert.equal(path, `/runs/${run}/manifest.json`);
        return {ok: true, json: async () => data};
      },
    });
    await assert.rejects(main, error => error === rendered);
    assert.equal(nav.hidden, false);
  });
}

const single = {title: 'Supplied castle screenshot', review: '/single/review', scores: '/single/scores'};
for (const source of [null, single]) {
  test(`the landing shows ${source ? 'the staged single image' : 'local instructions'} and real experiments`, async () => {
    const makeElement = tag => ({
      tag, children: [], attributes: {},
      get childElementCount() { return this.children.length; },
      append(child) { this.children.push(child); },
      setAttribute(name, value) { this.attributes[name] = value; },
    });
    const sections = {'#home-single': makeElement('section'), '#home-experiments': makeElement('div')};
    const nav = {hidden: true};
    const app = makeElement('main');
    app.replaceChildren = template => assert.equal(template, 'home-view');
    app.querySelector = selector => sections[selector];
    const document = {
      querySelector(selector) {
        if (selector === '#app') return app;
        if (selector === '#run-nav') return nav;
        if (selector === '#home-view' && markup.includes('<template id="home-view">')) {
          return {content: {cloneNode: () => 'home-view'}};
        }
        return null;
      },
      createElement: makeElement,
    };
    await runInNewContext(definitions + '\nmain()', {
      document,
      location: new URL('https://example.test/'),
      URLSearchParams,
      fetch: async path => {
        assert.equal(path, '/review-home.json');
        return {ok: true, json: async () => ({single: source, experiments: [{id: run, title: data.title}]})};
      },
    });
    const descendants = node => [node, ...node.children.flatMap(descendants)];
    const singleNodes = descendants(sections['#home-single']);
    const links = nodes => nodes.filter(node => node.tag === 'a').map(node => node.href);
    assert.deepEqual(links(singleNodes), source ? [source.review, source.scores] : []);
    const expectedText = source ? source.title : 'python -m benchmark.build_floating_single_review --help';
    assert.ok(singleNodes.some(node => node.textContent === expectedText));
    const experimentNodes = descendants(sections['#home-experiments']);
    assert.ok(experimentNodes.some(node => node.textContent === data.title));
    assert.deepEqual(links(experimentNodes), [`/runs/${run}/review`, `/runs/${run}/scores`]);
    assert.equal(app.attributes['aria-busy'], 'false');
    assert.equal(nav.hidden, true);
  });
}

test('a depth mask and a selected grid render on the actual Arcade 1 surface', async () => {
  const asset = new URL(
    `benchmark/reviews/mobile-review-assets/${run}/train-arcade1-cool-high-right/surfaces.json`, fixtures,
  );
  const evidence = JSON.parse(readFileSync(asset, 'utf8'));
  const item = data.cases.find(row => row.id === evidence.id);
  const strokes = [];
  const dots = [];
  const context = {clearRect() {}, fill() {}, beginPath() {}, arc(x,y) { dots.push([x,y]); },
    stroke(path) { if (path) strokes.push(path.path); }};
  const elements = new Map();
  const find = id => {
    if (!elements.has(id)) elements.set(id, {
      setAttribute() {}, append() {}, replaceChildren(...options) { this.options = options; }, getContext: () => context,
    });
    return elements.get(id);
  };
  const factory = runInNewContext(definitions + '\nsurfaceReview', {
    document: {querySelector() {}, createElement() { return {append() {}, addEventListener() {}}; }},
    location: new URL('https://example.test/'),
    URLSearchParams,
    Option: class { constructor(text, value) { this.text = text; this.value = value; } },
    Path2D: class { constructor(path) { this.path = path; } rect() {} addPath() {} },
    fetch: async url => {
      assert.equal(url, item.surfaceEvidence);
      return {ok: true, json: async () => evidence};
    },
  });
  const viewer = factory(find, () => {});
  viewer.reset(item);
  await viewer.load('mask-1');
  assert.equal(viewer.selection().surface.id, 'mask-1');
  const active = viewer.selection().surface;
  const picker = find('surface-layer');
  picker.value = picker.options.find(option => option.text === 'Depth region 1').value;
  picker.onchange();
  assert.equal(viewer.selection().layer.part, 'mask-1~p1');
  assert.match(find('surface-receipt').textContent, /partial/);
  const selected = active.layers.find(layer => layer.status.includes('Candidate · selected'));
  picker.value = 2 + Object.keys(active.parts).length + active.layers.indexOf(selected);
  picker.onchange();
  assert.ok(strokes.includes(selected.path));
  assert.match(find('surface-receipt').textContent, /Candidate · selected/);
  find('next-surface').onclick();
  assert.equal(viewer.selection().surface.id, 'mask-2');
  picker.value = picker.options.find(option => option.text === 'Traced placement changes').value;
  picker.onchange();
  assert.equal(dots.length, 28);
  find('next-surface').onclick();
  assert.equal(viewer.selection().layer.kind, 'mask');
  assert.match(find('surface-receipt').textContent, /Traced placement changes is unavailable/);
  find('prev-surface').onclick();
  assert.equal(viewer.selection().layer.kind, 'changes');
  picker.value = picker.options.find(option => option.text === 'Gold block grid').value;
  picker.onchange();
  find('prev-surface').onclick();
  assert.equal(viewer.selection().layer.kind, 'gold');
  find('next-surface').onclick();
  assert.equal(viewer.selection().layer.kind, 'gold');
  viewer.close();
  assert.equal(viewer.selection(), null);
  find('next-surface').onclick();
  assert.equal(viewer.selection().surface.id, evidence.surfaces[0].id);
  find('next-surface-layer').onclick();
  assert.equal(viewer.selection().layer.kind, 'gold');
});

test('an empty human queue retains first-pass findings and saved evidence links', () => {
  const document = {
    querySelector() {},
    createElement(tag) {
      return {tag, children: [], append(child) { this.children.push(child); }};
    },
  };
  const render = runInNewContext(definitions + '\ndecisions', {
    document, location: new URL('https://example.test/?run=' + run), URLSearchParams,
  });
  const parent = document.createElement('section');
  const item = data.cases[0];
  const action = {id: 'compare-coverage', stage: 'Grid', title: 'Trace a dropped wall', status: 'open',
    disposition: 'machine', basis: 'source-only', evidence: '28 baseline cells', hypothesis: 'A wall dropped.',
    test: 'Decode the selected charts.', caseIds: [item.id]};
  render({...data, analysis: {actions: [action]}}, parent, true);
  const all = element => [element, ...element.children.flatMap(all)];
  const nodes = all(parent);
  assert.ok(nodes.some(node => node.textContent === 'No human decision is pending for this comparison.'));
  assert.ok(nodes.some(node => node.textContent === action.test));
  assert.ok(nodes.some(node => node.href?.endsWith('&action=compare-coverage#' + item.id)));
});

test('per-arm export trace distinguishes owned cells, conflicting writes and unavailable evidence', () => {
  const document = {querySelector() {}, createElement() {
    return {children: [], append(child) { this.children.push(child); }, replaceChildren() { this.children = []; },
      addEventListener(event, fn) { this[event] = fn; }};
  }};
  const trace = runInNewContext(definitions + '\nsurfaceTrace', {
    document, location: new URL('https://example.test/'), URLSearchParams,
  });
  const target = document.createElement();
  const cell = {xyz:[0,1,0], block:'minecraft:stone', chart:'left'};
  trace(target, {exports: {Baseline:{cells:[cell],selectedCharts:['left']},
    Candidate:{overlaps:[{...cell,winnerChart:'roof',winnerBlock:'minecraft:wood'}]}},
    decisions:[{arm:'Candidate',kind:'selection',detail:'Selected by agreement.'}]},
    {gaps:[{stage:'Join',reason:'No saved edge receipt.'}]});
  const all = e => [e.textContent, ...e.children.flatMap(all)].filter(Boolean).join(' ');
  assert.match(all(target), /Baseline · 1 owned cells/);
  assert.match(all(target), /left .* lost ownership to roof/);
  assert.match(all(target), /Selected by agreement/);
  assert.match(all(target), /No saved edge receipt/);
});

test('old grid drafts retain the formal answer while each attempted grid keeps separate notes', () => {
  const api = runInNewContext(definitions + '\n({gridKey,separateGridDrafts,assessmentLines,evidenceLink})', {
    document:{querySelector(){}}, location:new URL('https://example.test/?run=' + run), URLSearchParams,
  });
  const parent = 'arcade/mask-2@coverage';
  const draft = {text:'Original grid comment',tags:[],imageView:'attempted-grid',gridAttempt:'Refit',
    chartId:'mask-2~p1',answer:'B',actionId:'coverage',questionType:'preference',preference:'B'};
  const notes = {[parent]:draft};
  api.separateGridDrafts(notes);
  const first = api.gridKey(parent, draft.chartId, draft.gridAttempt);
  assert.equal(notes[parent].answer, 'B');
  assert.equal(notes[first].text, draft.text);
  assert.equal(notes[first].preference, 'B');
  assert.notEqual(first, api.gridKey(parent, draft.chartId, draft.gridAttempt, 1));
  api.separateGridDrafts(notes);
  assert.equal(Object.keys(notes).length, 2);
  const lines = api.assessmentLines({coverage:{answer:'no',note:'Misses the rim.'},
    alignment:{answer:'unclear',note:''},blockSize:{answer:'yes',note:'One visible block.'}});
  assert.equal([...lines].join('\n'), 'Coverage · no · Misses the rim.\nAlignment · unclear\nBlock size · yes · One visible block.');
  assert.ok(api.evidenceLink({id:'coverage',question:{surfaceId:'Baseline / mask-2'}},'arcade')
    .endsWith('#arcade/Baseline%20%2F%20mask-2'));
});

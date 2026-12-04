import { reviewerIsMe } from '../loop.js';
import { html } from '../../vendor/preact-htm.module.js';
import { ROOMS, DESKS, FURNITURE, walls } from '../world.js';
import { human, robot, PLANT, COFFEE } from '../sprites.js';
import { STATUS, ISSUE_TAGS, STAGES, issueStage } from '../seed.js';

const WALLS = walls();
const PLANTS = [{ x: 492, y: 32 }, { x: 776, y: 32 }, { x: 1056, y: 262 }, { x: 34, y: 654 }, { x: 634, y: 654 }];
const px = (n) => `${n}px`;
const box = (r) => ({ left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) });

function Room({ r }) {
  return html`<div class="abs" style=${{ ...box(r), background: `repeating-conic-gradient(${r.a} 0 25%, ${r.b} 0 50%) 0 0 / 32px 32px` }}></div>`;
}

function Person({ p, selected, hasPr, onPick }) {
  const st = STATUS[p.status] || STATUS.away;
  const look = p.kind === 'r' ? robot() : human(p.shirt, p.hair, 0);
  return html`
    <div class=${`actor${p.live ? ' live' : ''}${p.status === 'offline' ? ' offline' : ''}`} style=${{ left: px(p.x), top: px(p.y) }}>
      <div class=${`bubble${p.ask ? ' ask' : p.kind === 'r' ? ' agent' : ''}`}>
        <div class="who"><span class="sq" style=${{ background: st.color }}></span>${p.name}${hasPr && html` <span class="pr-badge">PR</span>`}</div>
        <div>${p.ask ? 'Needs your OK' : p.doing}</div>
      </div>
      ${p.ask && html`<div class="hand" aria-hidden="true"></div>`}
      <button class=${`hit${selected ? ' sel' : ''}`} aria-label=${`${p.name}, ${p.role}`}
        onClick=${(e) => { e.stopPropagation(); onPick(p.id); }}></button>
      <div class="sprite" style=${{ boxShadow: look }}></div>
    </div>`;
}

function Board({ rect, title, items, selectedId, onPick }) {
  return html`
    <div class="board" style=${box(rect)} onClick=${(e) => e.stopPropagation()}>
      <div class="board-title">${title}</div>
      ${items.length === 0 && html`<div class="board-title" style=${{ fontWeight: 400 }}>Nothing open</div>`}
      ${items.map((it) => html`
        <button class=${`note${it.id === selectedId ? ' sel' : ''}`} style=${{ background: it.bg, color: it.ink }}
          aria-label=${`Open ${it.title}`} onClick=${() => onPick(it.id)}>
          <b>${it.label}</b>${it.short}
          ${it.chips?.length > 0 && html`<span class="note-chips">${it.chips.map((c) => html`<i style=${{ background: c.bg, color: c.ink }}>${c.text}</i>`)}</span>`}
        </button>`)}
    </div>`;
}

const STAGE_CHIP = {
  open: { bg: '#E7E5E4', ink: '#1C1917' }, agent: { bg: '#6366F1', ink: '#fff' }, pr: { bg: '#7C3AED', ink: '#fff' },
  review: { bg: '#FDE047', ink: '#1C1917' }, merged: { bg: '#15803D', ink: '#fff' },
};
export const CI_CHIP = {
  pass: { text: 'CI PASSED', bg: '#15803D', ink: '#fff' }, fail: { text: 'CI FAILED', bg: '#B91C1C', ink: '#fff' },
  pending: { text: 'CI RUNNING', bg: '#E7E5E4', ink: '#1C1917' },
};
export const REVIEW_CHIP = (p, mine) => ({
  approved: { text: 'APPROVED', bg: '#15803D', ink: '#fff' },
  changes: { text: 'CHANGES ASKED', bg: '#EA580C', ink: '#fff' },
}[p.review] || { text: mine ? 'REVIEW: YOU' : 'IN REVIEW', bg: '#FDE047', ink: '#1C1917' });

export function OfficeMap({ people, me, issues, prs, selected, onSelect, onFloorClick, mapRef }) {
  const prAuthors = new Set(prs.filter((p) => p.state === 'open' || p.state === 'draft').map((p) => (p.author || '').toLowerCase()));
  const issueNotes = issues.filter((i) => i.status === 'open').slice(0, 3).map((i) => {
    const t = ISSUE_TAGS[i.tag] || ISSUE_TAGS.frontend;
    const stage = issueStage(i, prs, people);
    return { id: i.id, title: i.title, short: i.title.length > 20 ? i.title.slice(0, 18) + '…' : i.title, label: t.label, bg: t.bg, ink: t.ink,
      chips: [{ text: STAGES.find(([k]) => k === stage)[1].toUpperCase(), ...STAGE_CHIP[stage] }] };
  });
  const prNotes = prs.filter((p) => p.state !== 'closed' && p.state !== 'merged').slice(0, 3).map((p) => ({
    id: p.id, title: p.title, short: p.title.length > 20 ? p.title.slice(0, 18) + '…' : p.title,
    label: p.number ? `PR #${p.number}` : 'PR (demo)', bg: p.state === 'draft' ? '#E7E5E4' : '#DCFCE7', ink: '#14532D',
    chips: [CI_CHIP[p.ci], p.review && REVIEW_CHIP(p, reviewerIsMe(p))].filter(Boolean),
  }));
  const sel = (type) => (selected.type === type ? selected.id : null);

  return html`
    <div class="map" ref=${mapRef} onClick=${onFloorClick} aria-label="Office floor. Walk with arrow keys or W A S D, press E to talk.">
      ${ROOMS.map((r) => html`<${Room} r=${r} />`)}
      ${WALLS.map((w) => html`<div class="wall" style=${box(w)}></div>`)}
      ${ROOMS.map((r) => html`<div class="sign" style=${{ left: px(r.x + 14), top: px(r.y + 16), color: r.ink }}>${r.name}</div>`)}

      <div class="abs" style=${{ ...box(FURNITURE.hallTable), background: '#9A5B2E', border: '4px solid #5B3418', boxShadow: '4px 4px 0 rgba(0,0,0,.3)' }}></div>
      <div class="abs" style=${{ ...box(FURNITURE.sofa), background: '#7C3AED', border: '4px solid #4C1D95', boxShadow: 'inset 0 8px 0 #A78BFA' }}></div>
      <div class="abs" style=${{ ...box(FURNITURE.coffeeTable), background: '#A16207', border: '4px solid #713F12' }}></div>

      <${Board} rect=${FURNITURE.issueBoard} title="ISSUES" items=${issueNotes} selectedId=${sel('issue')} onPick=${(id) => onSelect('issue', id)} />
      <${Board} rect=${FURNITURE.prBoard} title="PULL REQUESTS" items=${prNotes} selectedId=${sel('pr')} onPick=${(id) => onSelect('pr', id)} />

      ${DESKS.map((d) => html`<div class="desk" style=${{ left: px(d.x), top: px(d.y) }}></div>`)}
      ${PLANTS.map((p) => html`<div class="sprite" style=${{ left: px(p.x), top: px(p.y), boxShadow: PLANT }}></div>`)}
      <div class="sprite" style=${{ left: '806px', top: '410px', boxShadow: COFFEE }}></div>

      ${people.map((p) => html`<${Person} key=${p.id} p=${p} selected=${sel('person') === p.id}
        hasPr=${prAuthors.has(p.name.toLowerCase()) || prAuthors.has((p.login || '').toLowerCase())} onPick=${(id) => onSelect('person', id)} />`)}

      <div class="actor" style=${{ left: px(me.x), top: px(me.y), pointerEvents: 'none' }}>
        ${me.ask && html`<div class="bubble review-ask">${me.ask}</div>`}
        <div class="me-tag">${me.name}</div>
        <div class="shadow"></div>
        <div class="sprite" style=${{ boxShadow: me.sprite }}></div>
      </div>
    </div>`;
}

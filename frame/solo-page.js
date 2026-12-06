// A sound of pocket-engine alone in a page (engine/player/solo.js): the page names it in data-solo on #band ('harp' is
// the jaw harp, or a harp-kind sound's link name: 'harp-saber', 'harp-pan'), and its title in <body data-title>. Hides
// the start notice when the sound is on and adds the clip button.
import { attachClip } from './clip.js';
import { mount } from '../engine/player/solo.js';

const canvas = document.getElementById('band');
const notice = document.getElementById('start');
canvas.addEventListener('instrument-start', (e) => {
  notice.hidden = true;
  window.clip = attachClip({ canvas, ...e.detail, title: document.body.dataset.title });
}, { once: true });
canvas.addEventListener('instrument-fail', () => {
  notice.querySelector('strong').textContent = 'This browser cannot play it';
});
// the jaw harp as arpadeboca.es plays it by default ("Classic"): C2, fed by the breath out, not damped by the breath in
const sound = canvas.dataset.solo;
mount(canvas, { sound, harp: sound === 'harp' ? { f0: 65.5956, blown: true, brake: false } : null });

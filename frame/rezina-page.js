// A Rezina sound alone in a page (data-solo on #band): hides the start notice when the sound is on and adds
// the clip button. The page names the instrument in <body data-title>.
import { attachClip } from './clip.js';

const canvas = document.getElementById('band');
const notice = document.getElementById('start');
canvas.addEventListener('rezina-start', (e) => {
  notice.hidden = true;
  window.clip = attachClip({ canvas, ...e.detail, title: document.body.dataset.title });
}, { once: true });
canvas.addEventListener('rezina-fail', () => {
  notice.querySelector('strong').textContent = 'This browser cannot play it';
});
import('../engine/rezina/app.js');

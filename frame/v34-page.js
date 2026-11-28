// v34head inside pocket-instruments: the clip button once its sound starts (v34head sends v34-start).
import { attachClip } from './clip.js';

const canvas = document.getElementById('screen');
canvas.addEventListener('v34-start', (e) => {
  window.clip = attachClip({ canvas, ...e.detail, title: 'v34head', place: 'bottom-left' });  // its readout is along the top
}, { once: true });

import { createSession } from './session.js';
import { renderStage } from './stage.js';

const session = createSession('display');
const stage = document.getElementById('audience');
const button = document.getElementById('fullscreen');
const feedback = document.getElementById('fullscreen-feedback');
const root = document.documentElement;
const enterFullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
const exitFullscreen = document.exitFullscreen || document.webkitExitFullscreen;
let hideControlsTimer;

function draw() {
  renderStage(stage, session.getState());
}

function showControls() {
  document.body.classList.remove('controls-idle');
  clearTimeout(hideControlsTimer);
  hideControlsTimer = setTimeout(() => {
    document.body.classList.add('controls-idle');
    feedback.textContent = '';
  }, 3200);
}

function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function updateFullscreenLabel() {
  button.querySelector('span').textContent = isFullscreen() ? 'Exit full screen' : 'Full screen';
  showControls();
}

async function toggleFullscreen() {
  try {
    if (isFullscreen()) await exitFullscreen.call(document);
    else await enterFullscreen.call(root);
    feedback.textContent = '';
  } catch {
    feedback.textContent = 'Use your browser’s full-screen command.';
  }
  showControls();
}

if (enterFullscreen && exitFullscreen && document.fullscreenEnabled !== false) {
  button.hidden = false;
  button.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', updateFullscreenLabel);
  document.addEventListener('webkitfullscreenchange', updateFullscreenLabel);
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() === 'f' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      toggleFullscreen();
    }
  });
}

for (const event of ['pointermove', 'pointerdown', 'keydown', 'focusin']) {
  document.addEventListener(event, showControls, { passive: true });
}
showControls();
session.subscribe(draw);
draw();
window.setInterval(draw, 200);
document.addEventListener('visibilitychange', draw);
window.addEventListener('pageshow', draw);

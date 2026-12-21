// Both screens share the same decoded frame. Nothing streams until a visitor presses play.
const video = document.querySelector('video');
const phone = document.querySelector('.phone');
const still = phone.querySelector('img');
const frame = phone.querySelector('canvas');
const ctx = frame.getContext('2d');
const play = document.querySelector('#preview');
const statusText = document.querySelector('#status');
const channels = document.querySelectorAll('.stations button');
let current = channels[0];
let painting;
let request = 0;

function paint() {
  if (!ctx || video.readyState < 2 || !video.videoHeight) return;
  if (frame.height !== video.videoHeight / 2) frame.height = video.videoHeight / 2;
  ctx.drawImage(video, 0, 0, frame.width, frame.height);
  still.hidden = true;
  frame.hidden = false;
}

function mirror() {
  paint();
  if (video.paused) return;
  if (video.requestVideoFrameCallback) {
    painting = video.requestVideoFrameCallback(mirror);
  } else {
    painting = requestAnimationFrame(mirror);
  }
}

function stopMirroring() {
  if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(painting);
  else cancelAnimationFrame(painting);
}

function setControls(label, status) {
  play.querySelector('span').textContent = label;
  play.querySelector('use').setAttribute('href', video.paused ? '#play' : '#pause');
  statusText.textContent = status;
}

function start() {
  const id = ++request;
  if (video.error || !video.hasAttribute('src')) video.src = 'media/' + current.dataset.film + '.mp4';
  video.play().catch(() => {
    if (request === id && video.error) setControls('Retry demo', 'Clip unavailable. Try another channel.');
  });
}

video.addEventListener('playing', () => {
  stopMirroring();
  mirror();
  setControls('Pause demo', 'Playing ' + current.querySelector('.sr').textContent.trim());
});
video.addEventListener('pause', () => {
  stopMirroring();
  paint();
  setControls(video.ended ? 'Replay demo' : 'Play demo', 'Sample clips without sound');
});
video.addEventListener('ended', () => setControls('Replay demo', 'Sample clips without sound'));
play.onclick = () => {
  if (video.paused) start();
  else video.pause();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) video.pause();
});

for (const channel of channels) {
  channel.onclick = () => {
    if (channel === current) {
      if (video.paused) start();
      else video.pause();
      return;
    }
    current.setAttribute('aria-pressed', 'false');
    current = channel;
    current.setAttribute('aria-pressed', 'true');
    const film = current.dataset.film;
    const title = current.querySelector('.sr').textContent.trim();
    const number = current.querySelector('span').textContent;
    document.querySelector('.caption span').textContent = number;
    document.querySelector('.caption b').textContent = title;
    document.querySelector('.stage').style.setProperty('--bloom',
      {bbb: '#448dbe', sintel: '#bf5a47', tos: '#ada358', ed: '#48bebd'}[film]);
    video.setAttribute('aria-label', 'Silent preview of ' + title);
    stopMirroring();
    frame.hidden = true;
    still.hidden = false;
    video.poster = still.src = current.querySelector('img').src;
    video.src = 'media/' + film + '.mp4';
    start();
  };
}
play.hidden = false;
document.querySelector('#tuner').hidden = false;

const host = document.querySelector('#host');
const command = document.querySelector('.command');
const copy = command.querySelector('button');
const code = command.querySelector('code');
const copyStatus = copy.querySelector('span');
let resetCopy;
copy.onclick = async () => {
  clearTimeout(resetCopy);
  try {
    await navigator.clipboard.writeText(code.textContent);
    copyStatus.textContent = 'Copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(code);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    copyStatus.textContent = 'Selected. Copy manually';
  }
  resetCopy = setTimeout(() => { copyStatus.textContent = 'Copy'; }, 3500);
};

function pickHost() {
  for (const panel of document.querySelectorAll('#recipe > div')) panel.hidden = panel.id !== host.value;
  command.hidden = !['linux', 'mac'].includes(host.value);
}
host.hidden = false;
document.querySelector('label[for=host]').hidden = false;
document.querySelector('#recipe').hidden = false;
host.onchange = pickHost;
pickHost();

const steps = document.querySelectorAll('.ways details');
// On desktop the selected instructions sit next to their control. Fit large text and translated copy.
if ('ResizeObserver' in window) {
  const fit = new ResizeObserver(entries => {
    for (const entry of entries) {
      if (entry.target.parentElement.open) {
        document.querySelector('.ways').style.setProperty('--panel-height', entry.target.offsetHeight + 'px');
      }
    }
  });
  for (const panel of document.querySelectorAll('.ways details > div')) fit.observe(panel);
}

// Opening a choice also gives it a shareable link.
for (const step of steps) {
  step.querySelector('summary').addEventListener('click', () => {
    history.replaceState(null, '', step.open ? '#install' : '#' + step.id);
  });
}

function openPath() {
  const target = location.hash === '#install' ? '#demo' : location.hash;
  for (const step of steps) {
    if (target === '#' + step.id) {
      step.open = true;
      document.querySelector('#install').scrollIntoView();
    }
  }
}
window.addEventListener('hashchange', openPath);
for (const a of document.querySelectorAll('a[href="#server"], a[href="#install"]')) {
  a.onclick = () => { if (location.hash === a.hash) openPath(); };
}
openPath();

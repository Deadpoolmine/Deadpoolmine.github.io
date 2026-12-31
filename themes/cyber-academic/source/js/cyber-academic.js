const mode = document.querySelector('.mode');
function setLight(light) {
  document.documentElement.classList.toggle('light', light);
  mode.setAttribute('aria-pressed', String(light));
  mode.textContent = light ? '☾' : '☀';
}
try { setLight(localStorage.getItem('cyber-mode') === 'light'); } catch { setLight(false); }
mode.onclick = () => {
  const light = !document.documentElement.classList.contains('light');
  setLight(light);
  try { localStorage.setItem('cyber-mode', light ? 'light' : 'dark'); } catch {}
};

const recordButton = document.querySelector('.record');
if (recordButton) {
  const audio = document.querySelector('.nav-actions audio');
  function updateRecord(playing, label) {
    recordButton.classList.toggle('playing', playing);
    recordButton.title = label;
    recordButton.setAttribute('aria-label', label);
  }
  audio.onplaying = () => updateRecord(true, 'Pause Cyberpunk');
  audio.onpause = () => updateRecord(false, 'Play Cyberpunk');
  async function playMusic() {
    try {
      await audio.play();
    } catch (error) {
      if (error.name === 'NotAllowedError') updateRecord(false, 'Play Cyberpunk');
      else if (error.name !== 'AbortError') updateRecord(false, 'Playback failed. Retry Cyberpunk');
    }
  }
  recordButton.onclick = () => audio.paused ? playMusic() : audio.pause();
  recordButton.hidden = false;
  playMusic();
}

const cover = document.querySelector('.cover[data-slides]');
if (cover) {
  const artwork = cover.querySelector('.artwork');
  const slides = [artwork.querySelector('img').src, ...JSON.parse(cover.dataset.slides)];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let index = 0;

  async function advance() {
    index = (index + 1) % slides.length;
    const image = new Image();
    image.alt = '';
    image.src = slides[index];
    try {
      await image.decode();
      artwork.replaceChildren(image);
      if (!reducedMotion.matches) image.animate([{ opacity: .55 }, { opacity: 1 }], 350);
    } catch {
      // Keep the current wallpaper if the next file cannot be decoded.
    }
    setTimeout(advance, 5000);
  }

  if (slides.length > 1) setTimeout(advance, 5000);
}

const viewer = document.querySelector('dialog');
if (viewer && viewer.showModal) {
  const photos = [...document.querySelectorAll('.photos a')];
  const image = viewer.querySelector('img');
  let current;
  function show(index) {
    current = (index + photos.length) % photos.length;
    image.src = photos[current].href;
    image.alt = photos[current].querySelector('img').alt;
    viewer.querySelector('output').textContent = `${current + 1} / ${photos.length}`;
  }
  photos.forEach((link, index) => link.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    show(index);
    viewer.showModal();
  });
  viewer.querySelector('[data-close]').onclick = () => viewer.close();
  viewer.querySelector('[data-prev]').onclick = () => show(current - 1);
  viewer.querySelector('[data-next]').onclick = () => show(current + 1);
  viewer.onkeydown = event => {
    if (event.key === 'ArrowRight') show(current + 1);
    if (event.key === 'ArrowLeft') show(current - 1);
  };
}

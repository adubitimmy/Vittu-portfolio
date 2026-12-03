import artworks from './artworks.json';

const slotCount = 40;
const slots = Array.from({ length: slotCount }, (_, index) => artworks[index] ?? {
  title: 'Artwork to be added',
  description: 'This position is reserved for a future addition to the exhibition.',
});
const page = document.body;
const header = document.querySelector('.walk-header');
const tour = document.querySelector('.walk-tour');
const world = document.querySelector('.walk-world');
const list = document.querySelector('.walk-list-works');
const counter = document.querySelector('.walk-counter');
const title = document.querySelector('.walk-artwork-title');
const details = document.querySelector('.walk-details');
const steps = [...document.querySelectorAll('[data-step]')];
const dialog = document.querySelector('.walk-dialog');
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

const stationLength = 440;
const halfWidth = 244;
const ceiling = -230;
const floor = 152;
let active = -1;
let requestedStop = null;
let renderedSection = -1;
let frame = 0;
let lens = 1;
let pixelsPerStop = 1;

function makeElement(className) {
  const element = document.createElement('div');
  element.className = className;
  return element;
}

function position(element, x, y, z, rotation = '') {
  element.style.transform = `translate3d(${x}px, ${y}px, ${z}px) ${rotation}`.trim();
}

function path(station) {
  const phase = station * 0.53;
  return {
    x: 565 * Math.sin(phase),
    z: -station * stationLength,
    slope: (565 * 0.53 / stationLength) * Math.cos(phase),
  };
}

function crossSection(station) {
  const center = path(station);
  const lateralX = halfWidth / Math.hypot(1, center.slope);
  const lateralZ = lateralX * center.slope;
  return {
    left: { x: center.x - lateralX, z: center.z - lateralZ },
    right: { x: center.x + lateralX, z: center.z + lateralZ },
  };
}

function makePlane(className, corners, height) {
  const surface = makeElement('walk-plane ' + className);
  const xs = corners.map(point => point.x);
  const zs = corners.map(point => point.z);
  const left = Math.min(...xs);
  const front = Math.max(...zs);
  const outline = corners.map(point => `${point.x - left}px ${front - point.z}px`);
  surface.style.width = `${Math.max(...xs) - left}px`;
  surface.style.height = `${front - Math.min(...zs)}px`;
  surface.style.clipPath = `polygon(${outline.join(', ')})`;
  position(surface, left, height, front, 'rotateX(-90deg)');
  return surface;
}

function makeWall(start, end, className = 'walk-wall') {
  const wall = makeElement(className);
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const angle = Math.atan2(-dz, dx);
  wall.style.width = `${Math.hypot(dx, dz) + 0.5}px`;
  wall.style.setProperty('--wall-height', `${floor - ceiling}px`);
  wall.style.setProperty('--wall-shade', 0.035 + Math.abs(Math.cos(angle)) * 0.115);
  position(wall, start.x, ceiling, start.z, `rotateY(${angle}rad)`);
  return wall;
}

function artworkUrl(artwork) {
  return '/' + artwork.image;
}

function makeImage() {
  const image = new Image();
  image.decoding = 'async';
  return image;
}

function showDetails(index) {
  const artwork = slots[index];
  const image = dialog.querySelector('.walk-dialog-image');
  image.alt = artwork.image ? artwork.title : '';
  image.hidden = !artwork.image;
  if (artwork.image) image.src = artworkUrl(artwork);
  else image.removeAttribute('src');

  dialog.querySelector('#walk-dialog-title').textContent = artwork.title;
  dialog.querySelector('.walk-description').textContent = artwork.description ?? '';
  const fields = [...dialog.querySelectorAll('[data-field]')];
  for (const field of fields) {
    const value = artwork[field.dataset.field];
    field.textContent = value ?? '';
    field.parentElement.hidden = !value;
  }
  dialog.querySelector('dl').hidden = fields.every(field => field.parentElement.hidden);
  dialog.showModal();
}

dialog.querySelector('.walk-dialog-image').addEventListener('error', event => {
  event.currentTarget.hidden = true;
});
dialog.querySelector('.walk-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  if (page.classList.contains('walk-immersive')) details.focus({ preventScroll: true });
});

function makePainting(index) {
  const artwork = slots[index];
  const painting = document.createElement('button');
  painting.type = 'button';
  painting.className = 'walk-painting is-empty';
  painting.tabIndex = -1;
  painting.dataset.aspect = artwork.aspectRatio ?? 'portrait';
  painting.dataset.label = artwork.image ? '' : `Position ${index + 1}`;
  painting.setAttribute('aria-label', `Position ${index + 1}: ${artwork.title}`);
  painting.addEventListener('click', () => showDetails(index));
  return painting;
}

function makeSegment(start, end, index) {
  const near = crossSection(start);
  const far = crossSection(end);
  const corners = [near.left, near.right, far.right, far.left];
  const group = makeElement('walk-segment');
  const left = makeWall(near.left, far.left);
  const right = makeWall(far.right, near.right);
  const light = makeElement('walk-light');
  const center = path((start + end) / 2);
  position(light, center.x - 56, ceiling + 0.75, center.z, 'rotateX(-90deg)');
  group.append(makePlane('walk-floor', corners, floor), makePlane('walk-ceiling', corners, ceiling), light, left, right);

  let painting;
  if (index >= 0) {
    painting = makePainting(index);
    (index % 2 ? right : left).append(painting);
  }
  if (index === slotCount - 1) group.append(makeWall(far.left, far.right, 'walk-end-wall'));
  if (index < 0) group.append(makeWall(near.right, near.left, 'walk-end-wall'));
  world.append(group);
  return { group, painting };
}

const entrance = makeSegment(-0.8, 0.45, -1).group;
const segments = slots.map((_, index) => makeSegment(index + 0.45, index + 1.45, index));

function loadPainting(painting, artwork, priority) {
  if (!artwork.image || painting.querySelector('img')) return;
  const image = makeImage();
  image.alt = '';
  image.fetchPriority = priority;
  image.addEventListener('load', () => painting.classList.remove('is-empty'), { once: true });
  image.addEventListener('error', () => {
    image.hidden = true;
    painting.dataset.label = 'Image unavailable';
  }, { once: true });
  painting.prepend(image);
  image.src = artworkUrl(artwork);
}

function populateList() {
  if (list.childElementCount) return;
  slots.forEach((artwork, index) => {
    const article = document.createElement('article');
    const heading = document.createElement('h2');
    heading.textContent = `${index + 1}. ${artwork.title}`;
    if (artwork.image) {
      const image = makeImage();
      image.alt = artwork.title;
      image.loading = 'lazy';
      image.addEventListener('error', () => { image.hidden = true; }, { once: true });
      image.src = artworkUrl(artwork);
      article.append(image);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'walk-action';
    button.textContent = artwork.image ? 'View painting' : 'View position';
    button.setAttribute('aria-label', 'View ' + heading.textContent);
    button.addEventListener('click', () => showDetails(index));
    article.append(heading, button);
    list.append(article);
  });
}

function setActive(index) {
  if (index === active) return;
  active = index;
  counter.textContent = `${index + 1} / ${slotCount}`;
  title.textContent = slots[index].title;
  details.textContent = slots[index].image ? 'View painting' : 'View position';
  details.setAttribute('aria-label', `View position ${index + 1}: ${slots[index].title}`);
  for (const button of steps) {
    const destination = index + Number(button.dataset.step);
    button.setAttribute('aria-disabled', String(!slots[destination]));
  }
}

function readScroll() {
  frame = 0;
  if (!page.classList.contains('walk-immersive')) return;
  const progress = Math.min(slotCount - 1, Math.max(0, -tour.getBoundingClientRect().top / pixelsPerStop));
  const camera = path(progress);
  const ahead = path(progress + 0.55);
  const lookTowardArtwork = -0.14 * Math.cos(progress * Math.PI);
  const yaw = Math.atan2(ahead.x - camera.x, camera.z - ahead.z) + lookTowardArtwork;
  world.style.transform = `translateZ(${lens}px) rotateY(${yaw}rad) translate3d(${-camera.x}px, 0, ${-camera.z}px)`;

  const index = Math.floor(progress);
  if (index !== renderedSection) {
    renderedSection = index;
    entrance.hidden = index > 1;
    segments.forEach(({ group, painting }, station) => {
      const distance = station - index;
      group.hidden = distance < -2 || distance > 7;
      if (distance >= -1 && distance <= 2) {
        loadPainting(painting, slots[station], distance === 0 ? 'high' : 'low');
      }
    });
  }
  setActive(Math.round(progress));
  if (requestedStop !== null && Math.abs(progress - requestedStop) < 0.02) requestedStop = null;
}

function measure() {
  const oldProgress = active < 0 ? 0 : Math.max(0, -tour.getBoundingClientRect().top / pixelsPerStop);
  const canWalk = !motion.matches && CSS.supports('transform-style', 'preserve-3d') && CSS.supports('clip-path', 'polygon(0 0, 1px 0, 0 1px)');
  const wasWalking = page.classList.contains('walk-immersive');
  page.classList.toggle('walk-immersive', canWalk);
  if (!canWalk) {
    populateList();
    if (wasWalking) window.scrollTo(0, 0);
    return;
  }

  const height = document.documentElement.clientHeight;
  const width = tour.clientWidth;
  const oldPixelsPerStop = pixelsPerStop;
  lens = Math.min(width * 0.55, height * 0.68);
  pixelsPerStop = Math.max(230, Math.round(height * 0.48));
  tour.style.setProperty('--walk-height', `${height}px`);
  tour.style.setProperty('--walk-lens', `${lens}px`);
  tour.style.setProperty('--walk-distance', `${pixelsPerStop * (slotCount - 1)}px`);
  tour.style.setProperty('--walk-header-height', `${header.offsetHeight + 8}px`);
  if (wasWalking && oldPixelsPerStop !== pixelsPerStop) {
    window.scrollTo(0, oldProgress * pixelsPerStop);
  } else if (!wasWalking && active >= 0) {
    window.scrollTo(0, 0);
  }
  readScroll();
}

window.addEventListener('scroll', () => {
  if (!frame) frame = requestAnimationFrame(readScroll);
}, { passive: true });
window.addEventListener('resize', measure);
window.addEventListener('wheel', () => { requestedStop = null; }, { passive: true });
window.addEventListener('touchstart', () => { requestedStop = null; }, { passive: true });
motion.addEventListener('change', measure);
new ResizeObserver(measure).observe(header);

details.addEventListener('click', () => showDetails(active));
for (const button of steps) {
  button.addEventListener('click', () => {
    const destination = (requestedStop ?? active) + Number(button.dataset.step);
    if (!slots[destination]) return;
    requestedStop = destination;
    const top = window.scrollY + tour.getBoundingClientRect().top;
    window.scrollTo({ top: top + destination * pixelsPerStop, behavior: 'smooth' });
  });
}

measure();

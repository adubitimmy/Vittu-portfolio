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
const tooltip = document.querySelector('.walk-art-tooltip');
const steps = [...document.querySelectorAll('[data-step]')];
const dialog = document.querySelector('.walk-dialog');
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

const stationLength = 440;
const halfWidth = 244;
const ceiling = -230;
const floor = 152;
const lighting = ['90 157 255', '159 111 248', '90 157 255', '184 239 113'];
const chairPositions = new Map([[6, 'right'], [17, 'left']]);
let active = -1;
let requestedStop = null;
let renderedSection = -1;
let frame = 0;
let lens = 1;
let pixelsPerStop = 1;
let tourTop = 0;
let stageWidth = 0;
let progress = 0;
let targetProgress = 0;
let lastFrame = 0;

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
  wall.style.width = `${Math.hypot(dx, dz)}px`;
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
  hideTooltip();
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
  if (artwork.image) {
    painting.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch' || Math.abs(targetProgress - progress) > 0.015) return;
      if (tooltip.hidden || tooltip.textContent !== artwork.title) {
        tooltip.textContent = artwork.title;
        tooltip.hidden = false;
      }
      const { clientX, clientY } = event;
      const alignRight = clientX > stageWidth / 2;
      tooltip.style.left = `${clientX + (alignRight ? -15 : 15)}px`;
      tooltip.style.top = `${clientY + (clientY > 80 ? -14 : 20)}px`;
      tooltip.style.transform = `translate(${alignRight ? '-100%' : '0'}, ${clientY > 80 ? '-100%' : '0'})`;
    });
    painting.addEventListener('pointerleave', hideTooltip);
  }
  painting.addEventListener('click', () => showDetails(index));
  return painting;
}

function hideTooltip() {
  tooltip.hidden = true;
}

function makeChair(station, side) {
  const center = path(station);
  const edge = crossSection(station)[side];
  const chair = document.createElement('button');
  chair.className = 'walk-chair';
  chair.type = 'button';
  chair.tabIndex = -1;
  chair.setAttribute('aria-label', 'Flip chair');
  chair.setAttribute('aria-pressed', 'false');
  chair.title = 'Flip chair';
  position(
    chair,
    center.x + (edge.x - center.x) * 0.76,
    floor - 112,
    center.z + (edge.z - center.z) * 0.76,
    `rotateY(${Math.atan(center.slope) + (side === 'right' ? -0.8 : 0.8)}rad) translateX(-48px)`
  );

  const model = makeElement('walk-chair-model');
  const parts = [
    ['seat', 20, 61, 25, 'rotateX(-90deg)'],
    ['back', 20, 10, -26],
    ['leg', 25, 64, -22],
    ['leg', 70, 64, -22],
    ['leg', 25, 64, 22],
    ['leg', 70, 64, 22],
  ];
  for (const [part, x, y, z, rotation] of parts) {
    const piece = makeElement(`walk-chair-${part}`);
    position(piece, x, y, z, rotation);
    model.append(piece);
  }
  chair.append(model);
  chair.addEventListener('click', () => {
    const flipped = chair.classList.toggle('is-flipped');
    chair.setAttribute('aria-pressed', String(flipped));
  });
  return chair;
}

function makeSegment(start, end, index) {
  const near = crossSection(start);
  const far = crossSection(end);
  const corners = [near.left, near.right, far.right, far.left];
  const group = makeElement('walk-segment');
  const lightingIndex = Math.floor(Math.max(index, 0) / 4) % lighting.length;
  group.style.setProperty('--light-rgb', lighting[lightingIndex]);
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
  const side = chairPositions.get(index);
  const chair = side ? makeChair((start + end) / 2, side) : null;
  if (chair) group.append(chair);
  if (index === slotCount - 1) group.append(makeWall(far.left, far.right, 'walk-end-wall'));
  if (index < 0) group.append(makeWall(near.right, near.left, 'walk-end-wall'));
  world.append(group);
  return { group, painting, chair };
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

function drawScene() {
  const camera = path(progress);
  const yaw = Math.atan(camera.slope);
  world.style.transform = `translateZ(${lens}px) rotateY(${yaw}rad) translate3d(${-camera.x}px, 0, ${-camera.z}px)`;

  const index = Math.floor(progress);
  if (index !== renderedSection) {
    renderedSection = index;
    entrance.hidden = index > 1;
    segments.forEach(({ group, painting, chair }, station) => {
      const distance = station - index;
      group.hidden = distance < -2 || distance > 7;
      if (chair) chair.tabIndex = distance >= 0 && distance <= 1 ? 0 : -1;
      if (distance >= -1 && distance <= 2) {
        loadPainting(painting, slots[station], distance === 0 ? 'high' : 'low');
      }
    });
  }
  setActive(Math.round(progress));
}

function animate(timestamp) {
  const elapsed = lastFrame ? Math.min(timestamp - lastFrame, 50) : 1000 / 60;
  lastFrame = timestamp;
  const remaining = targetProgress - progress;
  if (Math.abs(remaining) * pixelsPerStop < 0.35) {
    progress = targetProgress;
    frame = 0;
    lastFrame = 0;
  } else {
    progress += remaining * (1 - Math.exp(-elapsed / 62));
    frame = requestAnimationFrame(animate);
  }
  drawScene();
  if (requestedStop !== null && Math.abs(progress - requestedStop) < 0.02) requestedStop = null;
}

function scrollProgress() {
  return Math.min(slotCount - 1, Math.max(0, (window.scrollY - tourTop) / pixelsPerStop));
}

function onScroll() {
  if (!page.classList.contains('walk-immersive')) return;
  targetProgress = scrollProgress();
  hideTooltip();
  if (!frame && targetProgress !== progress) frame = requestAnimationFrame(animate);
}

function measure() {
  const canWalk = !motion.matches && CSS.supports('transform-style', 'preserve-3d') && CSS.supports('clip-path', 'polygon(0 0, 1px 0, 0 1px)');
  const wasWalking = page.classList.contains('walk-immersive');
  page.classList.toggle('walk-immersive', canWalk);
  if (!canWalk) {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
    requestedStop = null;
    populateList();
    if (wasWalking) window.scrollTo(0, 0);
    return;
  }

  const height = document.documentElement.clientHeight;
  const width = tour.clientWidth;
  const oldTargetProgress = targetProgress;
  const widthChanged = stageWidth !== width;
  stageWidth = width;
  lens = Math.min(width * 0.49, height * 0.65);
  if (!wasWalking || widthChanged) pixelsPerStop = Math.max(230, Math.round(height * 0.48));
  tour.style.setProperty('--walk-height', `${height}px`);
  tour.style.setProperty('--walk-lens', `${lens}px`);
  tour.style.setProperty('--walk-distance', `${pixelsPerStop * (slotCount - 1)}px`);
  tour.style.setProperty('--walk-header-height', `${header.offsetHeight + 8}px`);
  tourTop = window.scrollY + tour.getBoundingClientRect().top;
  if (wasWalking && widthChanged) {
    window.scrollTo({ top: tourTop + oldTargetProgress * pixelsPerStop, behavior: 'instant' });
  } else if (!wasWalking && active >= 0) {
    window.scrollTo(0, 0);
  }
  targetProgress = scrollProgress();
  if (!wasWalking) progress = targetProgress;
  drawScene();
  if (!frame && targetProgress !== progress) frame = requestAnimationFrame(animate);
}

window.addEventListener('scroll', onScroll, { passive: true });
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
    window.scrollTo({ top: tourTop + destination * pixelsPerStop, behavior: 'instant' });
  });
}

measure();

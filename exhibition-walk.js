import artworks from './artworks.json';

const featured = ['mercury-garden', 'blue-room', 'ritual-afternoon']
  .map(id => artworks.find(artwork => artwork.id === id))
  .filter(Boolean);

const page = document.body;
const bar = document.querySelector('.walk-heading');
const tour = document.querySelector('.walk-tour');
const world = document.querySelector('.walk-world');
const list = document.querySelector('.walk-list-works');
const counter = document.querySelector('.walk-counter');
const title = document.querySelector('.walk-artwork-title');
const details = document.querySelector('.walk-details');
const steps = [...document.querySelectorAll('[data-step]')];
const dialog = document.querySelector('.walk-dialog');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function makeImage(artwork) {
  const image = new Image();
  image.alt = artwork.title;
  image.decoding = 'async';
  return image;
}

function showDetails(artwork) {
  const image = dialog.querySelector('.walk-dialog-image');
  image.src = '/' + artwork.image;
  image.alt = artwork.title;
  dialog.querySelector('#walk-dialog-title').textContent = artwork.title;
  dialog.querySelector('.walk-description').textContent = artwork.description;
  for (const field of dialog.querySelectorAll('[data-field]')) {
    field.textContent = artwork[field.dataset.field] ?? '';
  }
  dialog.showModal();
}

dialog.querySelector('.walk-close').addEventListener('click', () => dialog.close());

const rooms = featured.map((artwork, index) => {
  const article = document.createElement('article');
  const heading = document.createElement('h2');
  heading.textContent = artwork.title;
  const image = makeImage(artwork);
  image.loading = 'lazy';
  image.src = '/' + artwork.image;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'walk-action';
  button.textContent = 'View painting';
  button.setAttribute('aria-label', 'View ' + artwork.title);
  button.addEventListener('click', () => showDetails(artwork));
  article.append(image, heading, button);
  list.append(article);

  const room = document.createElement('div');
  room.className = index % 2 ? 'walk-room walk-room-left' : 'walk-room';
  const wall = document.createElement('div');
  wall.className = 'walk-wall';
  const wallImage = makeImage(artwork);
  wall.append(wallImage);
  const floor = document.createElement('div');
  floor.className = 'walk-floor';
  const side = document.createElement('div');
  side.className = 'walk-return';
  room.append(side, floor, wall);
  world.append(room);
  return { room, wallImage, artwork };
});

let active = -1;
let frame = 0;
let barHeight = 0;
let stepLength = 1;
let perspective = 1;
let alcoveOffset = 0;

function setActive(index) {
  if (index === active) return;
  active = index;
  counter.textContent = `${index + 1} / ${featured.length}`;
  title.textContent = featured[index].title;
  details.setAttribute('aria-label', 'View ' + featured[index].title);
  for (const button of steps) {
    const destination = index + Number(button.dataset.step);
    button.setAttribute('aria-disabled', String(!featured[destination]));
  }
}

function trackScroll() {
  frame = 0;
  if (!page.classList.contains('walk-immersive')) return;
  const progress = Math.min(rooms.length - 1, Math.max(0,
    (barHeight - tour.getBoundingClientRect().top) / stepLength
  ));
  const first = Math.floor(progress);
  const fraction = progress - first;
  const eased = fraction * fraction * (3 - 2 * fraction);
  const direction = first % 2 ? 1 : -1;
  const cameraX = direction * alcoveOffset * (1 - 2 * eased);
  const depthPerStop = perspective * 0.88;

  rooms.forEach(({ room, wallImage, artwork }, index) => {
    if (!wallImage.getAttribute('src') && progress >= index - 0.85) {
      wallImage.src = '/' + artwork.image;
    }
    const depth = (progress - index) * depthPerStop;
    room.hidden = depth >= perspective * 0.68;
    if (room.hidden) return;

    const offset = (index % 2 ? 1 : -1) * alcoveOffset - cameraX;
    const visibility = Math.min(1, Math.max(0, (0.68 - depth / perspective) / 0.34));
    room.style.setProperty('--room-x', `${offset}px`);
    room.style.setProperty('--room-z', `${depth}px`);
    room.style.setProperty('--room-visibility', visibility);
  });
  setActive(Math.round(progress));
}

function measure() {
  barHeight = bar.offsetHeight;
  const stageHeight = document.documentElement.clientHeight - barHeight;
  const canWalk = rooms.length > 1 && stageHeight >= 440
    && !reducedMotion.matches && CSS.supports('transform-style', 'preserve-3d');
  page.classList.toggle('walk-immersive', canWalk);
  if (!canWalk) return;

  const width = tour.clientWidth;
  stepLength = Math.round(stageHeight * 1.15);
  perspective = Math.max(stageHeight, width * 0.83);
  alcoveOffset = width * 0.165;
  tour.style.setProperty('--walk-bar-height', `${barHeight}px`);
  tour.style.setProperty('--walk-stage-height', `${stageHeight}px`);
  tour.style.setProperty('--walk-scroll-distance', `${stepLength * (rooms.length - 1)}px`);
  tour.style.setProperty('--walk-perspective', `${perspective}px`);
  tour.style.setProperty('--walk-floor-depth', `${perspective * 0.35}px`);
  trackScroll();
}

window.addEventListener('scroll', () => {
  if (!frame) frame = requestAnimationFrame(trackScroll);
}, { passive: true });
window.addEventListener('resize', measure);
reducedMotion.addEventListener('change', measure);
new ResizeObserver(measure).observe(bar);

details.addEventListener('click', () => showDetails(featured[active]));
for (const button of steps) {
  button.addEventListener('click', () => {
    const destination = active + Number(button.dataset.step);
    if (!featured[destination]) return;
    const start = window.scrollY + tour.getBoundingClientRect().top - barHeight;
    window.scrollTo({ top: start + destination * stepLength, behavior: 'smooth' });
  });
}

measure();

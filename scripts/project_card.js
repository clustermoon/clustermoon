import { prefersReducedMotion } from './shared.js';

const cfg = {
    points: 120,       
    squircle: 2,     
    inset: 16,      
    idleAmp: 8,        
    hoverAmp: 12,       
    idleSpeed: 0.7,     
    hoverSpeed: 1.2,   
    easing: 0.08        
};

const waves = [
    { k: 2, a: 0.42, s: 0.7, p: 0.0 },
    { k: 3, a: 0.30, s: -0.9, p: 1.7 },
    { k: 5, a: 0.20, s: 1.3, p: 4.1 },
    { k: 8, a: 0.10, s: -1.7, p: 2.6 }
];

const TAU = Math.PI * 2;
const EXPONENT = 2 / cfg.squircle;
const angles = Array.from({ length: cfg.points }, (_, i) => {
    const theta = (i / cfg.points) * TAU;
    return { cos: Math.cos(theta), sin: Math.sin(theta), theta };
});
const wavePhase = waves.map(w => angles.map(a => w.k * a.theta + w.p));

const cards = [];
const visibleCards = new Set();

function computeBase(card) {
    const rx = card.w / 2 - cfg.inset;
    const ry = card.h / 2 - cfg.inset;
    card.baseX = angles.map(a => Math.sign(a.cos) * Math.abs(a.cos) ** EXPONENT * rx);
    card.baseY = angles.map(a => Math.sign(a.sin) * Math.abs(a.sin) ** EXPONENT * ry);
}

function draw(card, dt) {
    if (!card.w || !card.h) return;

    card.level += (card.target - card.level) * cfg.easing;
    const speed = cfg.idleSpeed + (cfg.hoverSpeed - cfg.idleSpeed) * card.level;
    const amp = cfg.idleAmp + (cfg.hoverAmp - cfg.idleAmp) * card.level;
    card.t += dt * speed;

    const cx = card.w / 2;
    const cy = card.h / 2;
    const polygon = new Array(cfg.points);
    const outline = new Array(cfg.points);

    for (let i = 0; i < cfg.points; i++) {
        let d = 0;
        for (let j = 0; j < waves.length; j++) {
            d += waves[j].a * Math.sin(wavePhase[j][i] + card.t * waves[j].s);
        }
        const x = (cx + card.baseX[i] + angles[i].cos * d * amp).toFixed(1);
        const y = (cy + card.baseY[i] + angles[i].sin * d * amp).toFixed(1);
        polygon[i] = `${x}px ${y}px`;
        outline[i] = `${x},${y}`;
    }

    card.media.style.clipPath = `polygon(${polygon.join(',')})`;
    card.path.setAttribute('d', `M${outline.join('L')}Z`);
}

let rafId = null;
let last = 0;

function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    for (const card of visibleCards) draw(card, dt);
    rafId = requestAnimationFrame(loop);
}

function syncLoop() {
    if (prefersReducedMotion) return; 
    if (visibleCards.size && rafId === null) {
        last = performance.now();
        rafId = requestAnimationFrame(loop);
    } else if (!visibleCards.size && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
}

function initCard(el) {
    const media = el.querySelector('.project-card-media');
    const video = el.querySelector('.project-card-video');
    const path = el.querySelector('.project-card-border path');

    const card = {
        media, path,
        w: 0, h: 0,
        baseX: [], baseY: [],
        t: Math.random() * 100,   
        level: 0,                 
        target: 0
    };

    new ResizeObserver(() => {
        card.w = media.clientWidth;
        card.h = media.clientHeight;
        computeBase(card);
        draw(card, 0);              
    }).observe(media);

    new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) visibleCards.add(card);
        else visibleCards.delete(card);
        syncLoop();
    }).observe(el);

    let pauseTimer = null;
    const activate = () => {
        card.target = 1;
        el.classList.add('is-active');
        clearTimeout(pauseTimer);
        if (video && !prefersReducedMotion) video.play().catch(() => { });
    };
    const deactivate = () => {
        card.target = 0;
        el.classList.remove('is-active');
        if (!video) return;
        pauseTimer = setTimeout(() => { video.pause(); video.currentTime = 0; }, 450);
    };

    el.addEventListener('pointerenter', activate);
    el.addEventListener('pointerleave', deactivate);
    el.addEventListener('focus', activate);
    el.addEventListener('blur', deactivate);

    cards.push(card);
}

document.querySelectorAll('.project-card').forEach(initCard);
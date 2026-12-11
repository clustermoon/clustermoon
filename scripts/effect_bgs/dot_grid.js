import { createFadingLoop, runWhileVisible, prefersReducedMotion, pointer } from '../shared.js';

const cfg = {
    spacing: 31,      
    radius: 180,     
    pull: 0.29,        
    grow: 3,       
    ret: 5,            
    drift: 6,   
    base: 1.2,         
    fade: 600,         
    dotColor: '#3a4150',
    accentColor: '#4f8bff'
};

const css = getComputedStyle(document.documentElement);
cfg.dotColor = css.getPropertyValue('--dot-color').trim() || cfg.dotColor;
cfg.accentColor = css.getPropertyValue('--dot-accent').trim() || cfg.accentColor;

const hexToRgb = hex => {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const dotRGB = hexToRgb(cfg.dotColor);
const accentRGB = hexToRgb(cfg.accentColor);

const spring = 0.02 + cfg.ret * 0.006;
const damping = 0.82;
const cool = 0.01 + cfg.ret * 0.004;
const drift = prefersReducedMotion ? 0 : cfg.drift;

const rebuilders = new Set();
let resizeTimer;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => rebuilders.forEach(rebuild => rebuild()), 120);
});

export function mountDotGrid(section) {
    if (section.querySelector(':scope > .dot-layer')) return; // already mounted

    const style = getComputedStyle(section);
    if (style.position === 'static') section.style.position = 'relative';
    if (style.zIndex === 'auto') section.style.isolation = 'isolate';

    const layer = document.createElement('div');
    layer.className = 'dot-layer';
    layer.setAttribute('aria-hidden', 'true');
    Object.assign(layer.style, {
        position: 'absolute',
        inset: '0',
        zIndex: '-1',
        overflow: 'clip',      
        pointerEvents: 'none'
    });

    const canvas = document.createElement('canvas');
    Object.assign(canvas.style, {
        position: 'sticky',
        top: '0',
        display: 'block',
        width: '100%',
        height: '100vh'
    });
    layer.append(canvas);
    section.prepend(layer);

    const ctx = canvas.getContext('2d');
    let dots = [];
    let W = 0;
    let H = 0;

    function build() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        W = layer.clientWidth;
        H = window.innerHeight;
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        dots = [];
        const sp = cfg.spacing;
        const offX = (W % sp) / 2;
        const offY = (H % sp) / 2;
        for (let y = offY; y <= H; y += sp) {
            for (let x = offX; x <= W; x += sp) {
                dots.push({
                    hx: x, hy: y, x, y,
                    vx: 0, vy: 0,
                    heat: 0, lx: 0, ly: 0,
                    phase: Math.random() * Math.PI * 2
                });
            }
        }
    }

    function tick(timeMs) {
        const time = timeMs * 0.001;
        ctx.clearRect(0, 0, W, H);

        const rect = canvas.getBoundingClientRect();
        const mx = pointer.x - rect.left;
        const my = pointer.y - rect.top;

        for (const d of dots) {
            let tx = d.hx + Math.sin(time * 0.8 + d.phase) * drift;
            let ty = d.hy + Math.cos(time * 0.7 + d.phase * 1.3) * drift;

            let target = 0;
            if (pointer.active) {
                const dx = mx - d.hx;
                const dy = my - d.hy;
                const dist = Math.hypot(dx, dy);
                if (dist < cfg.radius) {
                    target = Math.pow(1 - dist / cfg.radius, 2);
                    d.lx = dx * cfg.pull;
                    d.ly = dy * cfg.pull;
                }
            }
            d.heat += (target - d.heat) * (target > d.heat ? 0.18 : cool);

            tx += d.lx * d.heat;
            ty += d.ly * d.heat;

            d.vx = (d.vx + (tx - d.x) * spring) * damping;
            d.vy = (d.vy + (ty - d.y) * spring) * damping;
            d.x += d.vx;
            d.y += d.vy;

            const r = Math.round(dotRGB[0] + (accentRGB[0] - dotRGB[0]) * d.heat);
            const g = Math.round(dotRGB[1] + (accentRGB[1] - dotRGB[1]) * d.heat);
            const b = Math.round(dotRGB[2] + (accentRGB[2] - dotRGB[2]) * d.heat);
            ctx.fillStyle = `rgba(${r},${g},${b},${0.55 + 0.45 * d.heat})`;
            ctx.beginPath();
            ctx.arc(d.x, d.y, cfg.base + cfg.grow * d.heat, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    const loop = createFadingLoop(canvas, cfg.fade, tick);

    build();
    rebuilders.add(build);

    let lastW = W;
    new ResizeObserver(() => {
        if (layer.clientWidth !== lastW) { lastW = layer.clientWidth; build(); }
    }).observe(section);
    runWhileVisible(section, loop);
}
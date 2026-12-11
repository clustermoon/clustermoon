import { pointer, prefersReducedMotion } from './shared.js';

const cfg = {
    reach: 380,     
    pull: 0.2,       
    leash: 40,        
    stiffness: 0.07,  
    damping: 0.8,   
    tilt: 0.5,       
    maxTilt: 6        
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function tether(el) {
    let x = 0, y = 0, vx = 0, vy = 0;  
    let rafId = null;

    function step() {
        rafId = requestAnimationFrame(step);

        const resting = Math.hypot(x, y, vx, vy) < 0.01;
        if (!pointer.active && resting) return;   

        const rect = el.getBoundingClientRect();
        const anchorX = rect.left + rect.width / 2 - x;
        const anchorY = rect.top + rect.height / 2 - y;

        let targetX = 0;
        let targetY = 0;
        if (pointer.active) {
            const dx = pointer.x - anchorX;
            const dy = pointer.y - anchorY;
            const dist = Math.hypot(dx, dy);
            if (dist > 0 && dist < cfg.reach) {
                const strain = Math.min(cfg.leash, dist * cfg.pull) * Math.sqrt(1 - dist / cfg.reach);
                targetX = (dx / dist) * strain;
                targetY = (dy / dist) * strain;
            }
        }

        vx = (vx + (targetX - x) * cfg.stiffness) * cfg.damping;
        vy = (vy + (targetY - y) * cfg.stiffness) * cfg.damping;
        x += vx;
        y += vy;

        if (!pointer.active && Math.hypot(x, y, vx, vy) < 0.01) {
            x = y = vx = vy = 0;
            el.style.transform = '';
            return;
        }
        const lean = clamp(vx * cfg.tilt, -cfg.maxTilt, cfg.maxTilt);
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${lean.toFixed(2)}deg)`;
    }

    new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && rafId === null) {
            rafId = requestAnimationFrame(step);
        } else if (!entry.isIntersecting && rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    }).observe(el);
}

if (!prefersReducedMotion) document.querySelectorAll('[data-tether]').forEach(tether);
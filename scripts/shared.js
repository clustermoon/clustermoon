export const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createFadingLoop(canvas, fadeMs, tick, { onStart } = {}) {
    let running = false;
    let rafId = null;
    let stopTimer = null;

    canvas.style.opacity = '0';
    canvas.style.transition = `opacity ${fadeMs}ms ease`;

    const frame = time => {
        tick(time);
        rafId = requestAnimationFrame(frame);
    };

    return {
        start() {
            clearTimeout(stopTimer);
            if (!running) {
                running = true;
                onStart?.();
                rafId = requestAnimationFrame(frame);
            }
            canvas.style.opacity = '1';
        },
        stop() {
            canvas.style.opacity = '0';
            clearTimeout(stopTimer);
            stopTimer = setTimeout(() => {
                running = false;
                cancelAnimationFrame(rafId);
            }, fadeMs);
        }
    };
}

export function runWhileVisible(el, loop) {
    new IntersectionObserver(([entry]) => (entry.isIntersecting ? loop.start() : loop.stop()))
        .observe(el);
}
export const pointer = { x: 0, y: 0, active: false, moved: false };

const update = e => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
    pointer.moved = true;
};
const deactivate = () => { pointer.active = false; };

window.addEventListener('pointermove', update);
window.addEventListener('pointerdown', update);
window.addEventListener('pointerup', e => { if (e.pointerType === 'touch') deactivate(); });
window.addEventListener('pointercancel', deactivate);
window.addEventListener('blur', deactivate);
document.documentElement.addEventListener('pointerleave', deactivate);
import { mountDotGrid } from './effect_bgs/dot_grid.js';
import './project_card.js';
import './tether.js';

const mounters = {
    dots: mountDotGrid,
    model: async section => (await import('./effect_bgs/model_bg.js')).mountModelBackground(section)
};

for (const section of document.querySelectorAll('[data-bg]')) {
    const name = section.dataset.bg;
    const mount = mounters[name];

    if (!mount) {
        console.warn(`backgrounds.js: section #${section.id || '(no id)'} asks for data-bg="${name}", ` +
            `but no background by that name is registered.`);
        continue;
    }
    Promise.resolve(mount(section)).catch(err => console.error(`backgrounds.js: "${name}" failed to mount:`, err));
}
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { blobVertex, blobFragment } from './model_shaders.js';
import { loadSystem, updatePlanets, createTrails } from './model_orbits.js';
import { createFadingLoop, runWhileVisible, prefersReducedMotion, pointer } from '../shared.js';

const cfg = {
    modelPath: './models/solar_system.glb',

    overflow: 0.3,      
    frame: 0.6,         
    elevation: 18,       
    offsetX: 0,          
    mouseTilt: 0.12,    

    blobScale: 1.6,
    blobDetail: 32,     
    distortionStrength: 0.12,
    noiseScale: 0.7,
    noiseScrollSpeed: [0.2, 0.3, 0.1],
    pulseSpeed: 1.0,
    pulseMin: 1.0,
    pulseMax: 1.0,
    blobColor: '#000000',

    innerPeriod: 24,   
    startInRow: false,   
    spinMin: 0.15,
    spinMax: 0.45,
    tumbleProps: true,   
    exclude: [],          

    trails: {
        enabled: true,
        dotsPerTrail: 19,
        dotSizePx: 3.3,
        startGapPx: 14,    
        maxSweep: 0.75,    
        objects: {
            'Satellite.000': { color: '#9d98cb', lengthPx: 210, opacity: 0.68 },
            'Satellite.002': { color: '#8aaabe', lengthPx: 180, opacity: 0.60 },
            'Planetoid.000': { color: '#c0a58c', lengthPx: 170, opacity: 0.52 }
        }
    },

    fade: 600          
};

const BASE_FOV = 35;

export function mountModelBackground(container) {
    const fallback = reason => {
        console.warn(`model_bg: 3D disabled (${reason}). Showing the CSS fallback.`);
        container.classList.add('no-webgl');
    };

    if (new URLSearchParams(location.search).has('no3d')) return fallback('?no3d in the address');

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
        return fallback('WebGL is unavailable in this browser');
    }

    const size = () => ({ w: container.clientWidth, h: container.clientHeight });
    const overflowPx = h => Math.round(h * cfg.overflow);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(size().w, size().h, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    const canvas = renderer.domElement;
    canvas.className = 'bg-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, {
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        zIndex: '0',
        pointerEvents: 'none'
    });
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    container.prepend(canvas);

    canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        canvas.style.display = 'none';
        fallback('the graphics context was lost');
    });
    canvas.addEventListener('webglcontextrestored', () => {
        canvas.style.display = '';
        container.classList.remove('no-webgl');
    });

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(BASE_FOV, size().w / size().h, 1, 2000);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.6;

    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-3, 4, 5);
    const rim = new THREE.DirectionalLight(0x8b6fc7, 2.0);  
    rim.position.set(4, 2, -3);
    scene.add(key, rim);

    const system = new THREE.Group();
    scene.add(system);

    const blobMaterial = new THREE.ShaderMaterial({
        vertexShader: blobVertex,
        fragmentShader: blobFragment,
        toneMapped: false,
        uniforms: {
            uTime: { value: 0 },
            uStrength: { value: cfg.distortionStrength },
            uNoiseScale: { value: cfg.noiseScale },
            uScroll: { value: new THREE.Vector3(...cfg.noiseScrollSpeed) },
            uPulseSpeed: { value: cfg.pulseSpeed },
            uPulseMin: { value: cfg.pulseMin },
            uPulseMax: { value: cfg.pulseMax },
            uColor: { value: new THREE.Color(cfg.blobColor) }
        }
    });

    let planets = [];
    let systemRadius = 100;
    let trails = null;
    let loaded = false;

    function frameCamera() {
        const { w, h } = size();
        if (!w || !h) return;
        const canvasH = h + overflowPx(h) * 2;

        const halfFov = THREE.MathUtils.degToRad(BASE_FOV / 2);
        const dist = (systemRadius * cfg.frame) / (Math.tan(halfFov) * Math.max(w / h, 0.9));
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfFov) * canvasH / h));
        camera.aspect = w / canvasH;

        const el = THREE.MathUtils.degToRad(cfg.elevation);
        camera.position.set(0, Math.sin(el) * dist, Math.cos(el) * dist);
        camera.lookAt(0, 0, 0);
        camera.near = dist * 0.05;
        camera.far = dist * 3;
        if (cfg.offsetX) camera.setViewOffset(w, canvasH, -cfg.offsetX * w, 0, w, canvasH);
        else camera.clearViewOffset();
        camera.updateProjectionMatrix();
    }

    function updateTrails() {
        const { w, h } = size();
        if (trails && w && h) trails.update(w, h + overflowPx(h) * 2);
    }

    loadSystem(cfg, system, blobMaterial)
        .then(result => {
            planets = result.planets;
            systemRadius = result.systemRadius;
            frameCamera();
            updatePlanets(planets, 0);
            trails = createTrails({ cfg: cfg.trails, planets, system, camera, pixelRatio: renderer.getPixelRatio() });
            updateTrails();
            loaded = true;
        })
        .catch(err => console.error('Could not load the 3D model:', err));

    const clock = new THREE.Clock();
    const motion = prefersReducedMotion ? 0 : 1;

    function tick() {
        const dt = Math.min(clock.getDelta(), 0.05) * motion;

        if (loaded) {
            blobMaterial.uniforms.uTime.value += dt;
            updatePlanets(planets, dt);

            let mx = 0;
            let my = 0;
            if (pointer.moved) {
                const r = canvas.getBoundingClientRect();
                mx = THREE.MathUtils.clamp(((pointer.x - r.left) / r.width) * 2 - 1, -1, 1);
                my = THREE.MathUtils.clamp(((pointer.y - r.top) / r.height) * 2 - 1, -1, 1);
            }
            system.rotation.x += (my * cfg.mouseTilt - system.rotation.x) * 0.04;
            system.rotation.y += (mx * cfg.mouseTilt - system.rotation.y) * 0.04;
            updateTrails();
        }
        renderer.render(scene, camera);
    }

    const loop = createFadingLoop(canvas, cfg.fade, tick, { onStart: () => clock.getDelta() });

    function resize() {
        const { w, h } = size();
        if (!w || !h) return;
        const o = overflowPx(h);

        Object.assign(canvas.style, { top: `-${o}px`, bottom: `-${o}px`, height: 'auto' });
        const fade = `linear-gradient(to bottom, transparent 0, #000 ${o}px, #000 calc(100% - ${o}px), transparent 100%)`;
        canvas.style.maskImage = fade;
        canvas.style.webkitMaskImage = fade;

        renderer.setSize(w, h + o * 2, false);
        frameCamera();
        updateTrails();
    }

    new ResizeObserver(resize).observe(container);
    runWhileVisible(container, loop);
}
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { trailVertex, trailFragment } from './model_shaders.js';
import { prefersReducedMotion } from '../shared.js';

const TOWARD_CAMERA = new THREE.Vector3(0, 0, 1);
const GOLDEN_ANGLE = 2.39996;
const MIN_SYSTEM_RADIUS = 100;

export function orbitPosition(orbit, angle, out) {
    return out.copy(orbit.u).multiplyScalar(Math.cos(angle) * orbit.radius)
        .addScaledVector(orbit.v, Math.sin(angle) * orbit.radius);
}

export function updatePlanets(planets, dt) {
    for (const p of planets) {
        p.angle += p.speed * dt;
        orbitPosition(p, p.angle, p.obj.position);
        p.obj.rotateOnAxis(p.spinAxis, p.spin * dt);
    }
}

function recenterMeshes(obj, center) {
    const local = obj.worldToLocal(center.clone());
    obj.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.geometry.translate(-local.x, -local.y, -local.z);

        mesh.geometry.computeBoundingBox();
        const s = mesh.geometry.boundingBox.getSize(new THREE.Vector3());
        if (Math.min(s.x, s.y, s.z) < 1e-3) {
            mesh.material.transparent = true;
            mesh.material.depthWrite = false;
        }
    });
}

export async function loadSystem(cfg, system, blobMaterial) {
    const { scene: root } = await new GLTFLoader().loadAsync(cfg.modelPath);
    root.updateMatrixWorld(true);

    const planets = [];
    let minOrbit = Infinity;
    let systemRadius = MIN_SYSTEM_RADIUS;

    for (const obj of [...root.children]) {
        const box = new THREE.Box3().setFromObject(obj);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());

        if (obj.name.startsWith('BlobSun')) {
            const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1, cfg.blobDetail), blobMaterial);
            blob.scale.setScalar((size.x / 2) * cfg.blobScale);
            blob.position.copy(center);
            system.add(blob);
            continue;
        }

        if (cfg.exclude.includes(obj.name)) continue;
        if (size.lengthSq() === 0) continue;

        recenterMeshes(obj, center);
        obj.position.set(0, 0, 0);
        system.add(obj);

        const radius = center.length();
        minOrbit = Math.min(minOrbit, radius);
        systemRadius = Math.max(systemRadius, radius + size.length() / 2);

        const u = center.clone().normalize();
        const v = TOWARD_CAMERA.clone().addScaledVector(u, -u.dot(TOWARD_CAMERA));
        if (v.lengthSq() < 1e-6) v.set(0, 1, 0).addScaledVector(u, -u.y); 
        v.normalize();

        const isPlanet = obj.name.startsWith('Planetoid');
        planets.push({
            obj, radius, u, v,
            angle: cfg.startInRow ? 0 : planets.length * GOLDEN_ANGLE,
            speed: 0,
            spin: THREE.MathUtils.lerp(cfg.spinMin, cfg.spinMax, Math.random()),
            spinAxis: isPlanet || !cfg.tumbleProps
                ? new THREE.Vector3(0, 1, 0)
                : new THREE.Vector3().randomDirection()
        });
    }

    for (const p of planets) {
        p.speed = (Math.PI * 2) / (cfg.innerPeriod * Math.pow(p.radius / minOrbit, 1.5));
    }
    return { planets, systemRadius };
}

const DELTA = 0.025; 
const a = new THREE.Vector3();
const b = new THREE.Vector3();

export function createTrails({ cfg, planets, system, camera, pixelRatio }) {
    if (!cfg.enabled || prefersReducedMotion) return null;

    const entries = [];
    for (const [name, appearance] of Object.entries(cfg.objects)) {
        const orbit = planets.find(p => (p.obj.userData.name ?? p.obj.name) === name);
        if (orbit) entries.push({ orbit, appearance });
        else console.warn(`model_bg: trail object "${name}" not found in GLB`);
    }
    if (!entries.length) return null;

    const dotsPerTrail = Math.max(2, Math.floor(cfg.dotsPerTrail));
    const total = dotsPerTrail * entries.length;
    const positions = new Float32Array(total * 3);
    const alpha = new Float32Array(total);
    const colors = new Float32Array(total * 3);

    entries.forEach((entry, trailIndex) => {
        entry.start = trailIndex * dotsPerTrail;
        const color = new THREE.Color(entry.appearance.color);
        for (let i = 0; i < dotsPerTrail; i++) {
            const j = entry.start + i;
            const t = i / (dotsPerTrail - 1);
            alpha[j] = entry.appearance.opacity * Math.pow(1 - t, 1.35);
            colors.set([color.r, color.g, color.b], j * 3);
        }
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.ShaderMaterial({
        vertexShader: trailVertex,
        fragmentShader: trailFragment,
        transparent: true,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: { uDotSize: { value: cfg.dotSizePx * pixelRatio } }
    });
    const dots = new THREE.Points(geometry, material);
    dots.frustumCulled = false;
    system.add(dots);
    console.info(`model_bg: enabled ${entries.length} orbital trails`);

    return {
        update(width, canvasHeight) {
            system.updateMatrixWorld(true);
            camera.updateMatrixWorld(true);

            for (const { orbit, start, appearance } of entries) {
                orbitPosition(orbit, orbit.angle, a).applyMatrix4(system.matrixWorld).project(camera);
                orbitPosition(orbit, orbit.angle - DELTA, b).applyMatrix4(system.matrixWorld).project(camera);
                const pixelsPerRadian = Math.max(1,
                    Math.hypot((a.x - b.x) * width / 2, (a.y - b.y) * canvasHeight / 2) / DELTA);

                const totalSweep = Math.min(cfg.maxSweep, (cfg.startGapPx + appearance.lengthPx) / pixelsPerRadian);
                const startSweep = Math.min(cfg.startGapPx / pixelsPerRadian, totalSweep * 0.3);

                for (let i = 0; i < dotsPerTrail; i++) {
                    const t = i / (dotsPerTrail - 1);
                    const pastAngle = orbit.angle - (startSweep + t * (totalSweep - startSweep));
                    orbitPosition(orbit, pastAngle, a);
                    positions.set([a.x, a.y, a.z], (start + i) * 3);
                }
            }
            geometry.attributes.position.needsUpdate = true;
        }
    };
}
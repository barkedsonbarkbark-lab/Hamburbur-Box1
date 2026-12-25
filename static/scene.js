let THREE = null;
try {
    THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
} catch (_) {
}

function findRoot(document) {
    if (document?.rootItem?.itemID) return document.rootItem;
    if (document?.item?.itemID) return document.item;
    if (document?.itemID) return document;
    if (Array.isArray(document?.documents)) {
        const selected = document.documents.find(x => x?.id === document.activeDocumentId) || document.documents.find(x => x && typeof x === 'object');
        if (selected?.root?.itemID) return selected.root;
    }
    return null;
}

function childNodes(node) {
    const result = [];
    if (Array.isArray(node?.children)) {
        for (const child of node.children) {
            if (child && typeof child === 'object') result.push(child.item || child);
        }
    }
    if (Array.isArray(node?.stuckChildren)) {
        for (const child of node.stuckChildren) {
            if (child && typeof child === 'object') result.push(child.item || child);
        }
    }
    return result.filter(x => x && typeof x === 'object');
}

export function inspectDocument(document) {
    const root = findRoot(document);
    if (!root) return [];
    const entries = [];
    const visit = (node, parent, depth, path) => {
        if (!node || typeof node !== 'object' || entries.length >= 180) return;
        const id = String(node.itemID || node.id || 'item');
        const entry = { id, depth, parent, path, node };
        entries.push(entry);
        childNodes(node).forEach((child, index) => visit(child, entry, depth + 1, `${path}.${index}`));
    };
    visit(root, null, 0, 'root');
    return entries;
}

export function createPreview(container) {
    if (!THREE) {
        container.dataset.preview = 'unavailable';
        const fallback = document.createElement('div');
        fallback.className = 'scene-empty';
        fallback.textContent = 'The 3D preview needs WebGL and the Three.js CDN. JSON editing and saving still work.';
        container.replaceChildren(fallback);
        return {
            render: () => [],
            reset: () => {},
            resize: () => {},
            destroy: () => {}
        };
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111a14');
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    camera.position.set(6, 5, 9);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.replaceChildren(renderer.domElement);
    const emptyOverlay = document.createElement('div');
    emptyOverlay.className = 'scene-empty';
    emptyOverlay.innerHTML = '<div class="empty-glyph">◇</div><b>Your scene goes here</b><span>Import a supported invention JSON to preview its item hierarchy.</span>';
    container.append(emptyOverlay);

    scene.add(new THREE.HemisphereLight('#e5ffe5', '#24372a', 2.1));
    const key = new THREE.DirectionalLight('#ffffff', 2.2);
    key.position.set(6, 10, 7);
    key.castShadow = true;
    scene.add(key);
    const grid = new THREE.GridHelper(18, 18, '#57735a', '#2b3d30');
    grid.position.y = -1.35;
    scene.add(grid);

    const group = new THREE.Group();
    scene.add(group);
    const material = new THREE.MeshStandardMaterial({ color: '#91d978', roughness: 0.52, metalness: 0.08 });
    const lineMaterial = new THREE.LineBasicMaterial({ color: '#d8efad', transparent: true, opacity: 0.65 });
    let target = new THREE.Vector3(0, 0, 0);
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let rotationY = 0.5;
    let rotationX = -0.15;
    let distance = 10;
    let active = true;

    function setCamera() {
        const x = Math.sin(rotationY) * Math.cos(rotationX) * distance;
        const y = Math.sin(rotationX) * distance;
        const z = Math.cos(rotationY) * Math.cos(rotationX) * distance;
        camera.position.set(target.x + x, target.y + y, target.z + z);
        camera.lookAt(target);
    }

    function resize() {
        if (!active) return;
        const width = Math.max(1, container.clientWidth);
        const height = Math.max(1, container.clientHeight);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }

    function clear() {
        while (group.children.length) {
            const object = group.children[group.children.length - 1];
            group.remove(object);
            if (object.geometry) object.geometry.dispose();
            if (object.material && object.material !== material && object.material !== lineMaterial) object.material.dispose?.();
        }
    }

    function render(document) {
        clear();
        const entries = inspectDocument(document);
        emptyOverlay.hidden = entries.length > 0;
        if (!entries.length) return entries;
        const counts = new Map();
        for (const entry of entries) counts.set(entry.depth, (counts.get(entry.depth) || 0) + 1);
        const cursors = new Map();
        const points = new Map();
        for (const entry of entries) {
            const count = counts.get(entry.depth) || 1;
            const cursor = cursors.get(entry.depth) || 0;
            cursors.set(entry.depth, cursor + 1);
            const x = (cursor - (count - 1) / 2) * 1.25;
            const y = 1.35 - entry.depth * 1.15;
            const z = -entry.depth * 0.2;
            const geometry = entry.depth === 0 ? new THREE.BoxGeometry(1.05, 0.8, 1.05) : new THREE.BoxGeometry(0.7, 0.55, 0.7);
            const meshMaterial = material.clone();
            meshMaterial.color.setHSL(0.28 + Math.min(entry.depth, 6) * 0.012, 0.48, 0.55 - Math.min(entry.depth, 5) * 0.035);
            const mesh = new THREE.Mesh(geometry, meshMaterial);
            mesh.position.set(x, y, z);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
            points.set(entry, new THREE.Vector3(x, y, z));
            if (entry.parent && points.has(entry.parent)) {
                const parentPoint = points.get(entry.parent);
                const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([parentPoint, mesh.position]), lineMaterial);
                group.add(line);
            }
        }
        const box = new THREE.Box3().setFromObject(group);
        box.getCenter(target);
        setCamera();
        return entries;
    }

    function reset() {
        rotationY = 0.5;
        rotationX = -0.15;
        distance = 10;
        setCamera();
    }

    renderer.domElement.addEventListener('pointerdown', event => {
        dragging = true;
        lastX = event.clientX;
        lastY = event.clientY;
        renderer.domElement.setPointerCapture(event.pointerId);
    });
    renderer.domElement.addEventListener('pointermove', event => {
        if (!dragging) return;
        rotationY += (event.clientX - lastX) * 0.008;
        rotationX = Math.max(-1.25, Math.min(1.25, rotationX + (event.clientY - lastY) * 0.006));
        lastX = event.clientX;
        lastY = event.clientY;
        setCamera();
    });
    renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
    renderer.domElement.addEventListener('pointercancel', () => { dragging = false; });
    renderer.domElement.addEventListener('wheel', event => {
        event.preventDefault();
        distance = Math.max(3, Math.min(35, distance + Math.sign(event.deltaY) * 0.8));
        setCamera();
    }, { passive: false });

    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    setCamera();

    function animate() {
        if (!active) return;
        renderer.render(scene, camera);
        requestAnimationFrame(animate);
    }
    animate();
    return {
        render,
        reset,
        resize,
        destroy() {
            active = false;
            observer.disconnect();
            clear();
            renderer.dispose();
            container.replaceChildren();
        }
    };
}

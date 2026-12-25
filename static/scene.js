let THREE;
let OrbitControls;
let TransformControls;
try {
    THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
    ({ OrbitControls } = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/OrbitControls.js'));
    ({ TransformControls } = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/TransformControls.js'));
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
        for (let i = 0; i < node.children.length; i++) {
            const entry = node.children[i];
            if (entry && typeof entry === 'object') result.push({ node: entry.item || entry, path: `children/${i}`, edge: entry.item ? entry : null });
        }
    }
    if (Array.isArray(node?.stuckChildren)) {
        for (let i = 0; i < node.stuckChildren.length; i++) {
            const entry = node.stuckChildren[i];
            if (entry && typeof entry === 'object') result.push({ node: entry.item || entry, path: `stuckChildren/${i}`, edge: entry });
        }
    }
    return result.filter(entry => entry.node && typeof entry.node === 'object');
}

export function inspectDocument(document) {
    const root = findRoot(document);
    if (!root) return [];
    const entries = [];
    const visit = (node, parent, depth, path) => {
        if (!node || typeof node !== 'object' || entries.length >= 250) return;
        const id = String(node.itemID || node.id || 'item');
        const entry = { id, depth, parent, path, node };
        entries.push(entry);
        for (const child of childNodes(node)) visit(child.node, entry, depth + 1, `${path}/${child.path}`);
    };
    visit(root, null, 0, 'root');
    return entries;
}

function colourFor(id, depth) {
    let seed = 0;
    for (let i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) >>> 0;
    return new THREE.Color().setHSL(((seed % 360) / 360), 0.42, Math.max(0.34, 0.58 - depth * 0.025));
}

function geometryFor(id, depth) {
    const key = id.toLowerCase();
    if (/(ball|sphere|orb|egg|moon|head|fruit|fish)/.test(key)) return new THREE.SphereGeometry(depth ? 0.24 : 0.39, 20, 14);
    if (/(sword|blade|knife|spear|arrow|rod|staff|baton|pickaxe|axe)/.test(key)) {
        const group = new THREE.Group();
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.78, 10), new THREE.MeshStandardMaterial({ color: '#b7a58a', roughness: 0.78 }));
        shaft.position.y = -0.12;
        group.add(shaft);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.58, 0.065), new THREE.MeshStandardMaterial({ color: '#a9bec1', metalness: 0.58, roughness: 0.38 }));
        blade.position.y = 0.45;
        group.add(blade);
        return group;
    }
    if (/(wheel|ring|donut|tire)/.test(key)) return new THREE.TorusGeometry(0.32, 0.1, 10, 24);
    if (/(crate|box|backpack|bag|chest|case)/.test(key)) return new THREE.BoxGeometry(0.65, 0.62, 0.48);
    if (/(cylinder|pipe|can|bottle|tube|log)/.test(key)) return new THREE.CylinderGeometry(0.28, 0.28, 0.7, 16);
    if (/(cone|tree|rocket|missile)/.test(key)) return new THREE.ConeGeometry(0.34, 0.85, 16);
    return new THREE.BoxGeometry(depth ? 0.48 : 0.78, depth ? 0.42 : 0.62, depth ? 0.42 : 0.62);
}

function disposeTree(root) {
    root.traverse(object => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
            for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose?.();
        }
    });
}

export function createPreview(container) {
    if (!THREE || !container) {
        if (container) {
            container.dataset.preview = 'unavailable';
            const fallback = document.createElement('div');
            fallback.className = 'scene-empty';
            fallback.textContent = 'The 3D viewport needs WebGL and the Three.js CDN. The item tree and properties still work.';
            container.replaceChildren(fallback);
        }
        return {
            render: () => [],
            select: () => {},
            setOnSelect: () => {},
            setOnChange: () => {},
            setMode: () => {},
            reset: () => {},
            resize: () => {},
            destroy: () => {},
        };
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111713');
    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 300);
    camera.position.set(6, 5, 8);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.replaceChildren(renderer.domElement);

    scene.add(new THREE.HemisphereLight('#e7eee8', '#263229', 2.0));
    const key = new THREE.DirectionalLight('#fff8e9', 2.5);
    key.position.set(7, 11, 6);
    key.castShadow = true;
    scene.add(key);
    const fill = new THREE.DirectionalLight('#a9c5b0', 0.8);
    fill.position.set(-5, 3, -6);
    scene.add(fill);
    const grid = new THREE.GridHelper(30, 30, '#617264', '#2b372e');
    grid.position.y = -0.02;
    scene.add(grid);
    const axes = new THREE.AxesHelper(1.2);
    axes.position.set(0, 0.02, 0);
    scene.add(axes);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.minDistance = 2.2;
    orbit.maxDistance = 40;
    const transform = TransformControls ? new TransformControls(camera, renderer.domElement) : null;
    if (transform) {
        scene.add(transform.getHelper());
        transform.addEventListener('dragging-changed', event => { orbit.enabled = !event.value; });
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const objectByPath = new Map();
    const materialsByPath = new Map();
    let onSelect = () => {};
    let onChange = () => {};
    let currentDocument = null;
    let selectedPath = null;
    let active = true;
    let mode = 'translate';
    let emptyOverlay = null;
    let lastPointer = null;

    function resize() {
        if (!active) return;
        const width = Math.max(1, container.clientWidth);
        const height = Math.max(1, container.clientHeight);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }

    function positionFrom(node, depth, index) {
        const pos = Array.isArray(node.grabPos) ? node.grabPos : Array.isArray(node.position) ? node.position : null;
        if (pos && pos.length >= 3 && pos.slice(0, 3).every(value => Number.isFinite(Number(value)))) {
            if (depth === 0 || pos.some(value => Math.abs(Number(value)) > 0.0001)) return new THREE.Vector3(Number(pos[0]), Number(pos[1]), Number(pos[2]));
        }
        if (depth === 0) return new THREE.Vector3(0, 0, 0);
        const angle = index * 2.399963229728653;
        const radius = 0.5 + Math.floor(index / 8) * 0.2;
        return new THREE.Vector3(Math.cos(angle) * radius, 0.35 + (index % 3) * 0.12, Math.sin(angle) * radius);
    }

    function rotationFrom(node) {
        const rot = Array.isArray(node.grabRot) ? node.grabRot : Array.isArray(node.rotation) ? node.rotation : null;
        if (!rot || rot.length < 4) return new THREE.Quaternion();
        const q = new THREE.Quaternion(Number(rot[0]) || 0, Number(rot[1]) || 0, Number(rot[2]) || 0, Number.isFinite(Number(rot[3])) ? Number(rot[3]) : 1);
        return q.lengthSq() > 0.000001 ? q.normalize() : new THREE.Quaternion();
    }

    function materialFor(id, depth) {
        return new THREE.MeshStandardMaterial({
            color: colourFor(id, depth),
            roughness: 0.58,
            metalness: 0.08,
            emissive: '#000000',
        });
    }

    function addNode(node, path, depth, parent, index) {
        const group = new THREE.Group();
        group.name = String(node.itemID || 'Invention item');
        group.userData.path = path;
        group.userData.node = node;
        group.position.copy(positionFrom(node, depth, index));
        group.quaternion.copy(rotationFrom(node));
        parent.add(group);
        objectByPath.set(path, { group, node, depth });
        const geometry = geometryFor(group.name, depth);
        let mesh;
        if (geometry.isObject3D) {
            mesh = geometry;
            mesh.traverse(object => {
                if (object.isMesh) {
                    object.castShadow = true;
                    object.receiveShadow = true;
                }
            });
        } else {
            mesh = new THREE.Mesh(geometry, materialFor(group.name, depth));
            mesh.castShadow = true;
            mesh.receiveShadow = true;
        }
        mesh.userData.path = path;
        if (mesh.isMesh) materialsByPath.set(path, mesh.material);
        else mesh.traverse(object => { if (object.isMesh && !materialsByPath.has(path)) materialsByPath.set(path, object.material); });
        group.add(mesh);

        const children = childNodes(node);
        children.forEach((child, childIndex) => {
            const childPath = child.path.startsWith('children/') ? `${path}/${child.path}` : `${path}/${child.path}`;
            addNode(child.node, childPath, depth + 1, group, childIndex);
        });
    }

    function clear() {
        if (transform) transform.detach();
        while (rootGroup.children.length) {
            const child = rootGroup.children.pop();
            rootGroup.remove(child);
            disposeTree(child);
        }
        objectByPath.clear();
        materialsByPath.clear();
    }

    function updateSelectionVisual() {
        for (const [path, material] of materialsByPath) {
            const list = Array.isArray(material) ? material : [material];
            for (const mat of list) {
                if (!mat?.emissive) continue;
                mat.emissive.set(path === selectedPath ? '#526c32' : '#000000');
                mat.emissiveIntensity = path === selectedPath ? 0.6 : 0;
            }
        }
        const selected = objectByPath.get(selectedPath);
        if (transform && selected) {
            transform.attach(selected.group);
            transform.setMode(mode);
            transform.setSpace('local');
        } else if (transform) transform.detach();
    }

    function setSelection(path, notify = true) {
        selectedPath = objectByPath.has(path) ? path : null;
        updateSelectionVisual();
        if (notify) onSelect(selectedPath);
    }

    function render(document, wantedSelection = selectedPath) {
        currentDocument = document;
        clear();
        const entries = inspectDocument(document);
        emptyOverlay?.remove();
        emptyOverlay = null;
        if (!entries.length) {
            emptyOverlay = document?.createElement ? null : document;
            const overlay = globalThis.document.createElement('div');
            overlay.className = 'scene-empty';
            overlay.innerHTML = '<div class="scene-empty-mark">□</div><b>Nothing in the scene yet</b><span>Choose an item from the catalogue and set it as the root.</span>';
            container.append(overlay);
            emptyOverlay = overlay;
            selectedPath = null;
            return entries;
        }
        emptyOverlay?.remove();
        addNode(entries[0].node, 'root', 0, rootGroup, 0);
        orbit.target.set(0, 0, 0);
        const box = new THREE.Box3().setFromObject(rootGroup);
        if (!box.isEmpty()) {
            const center = box.getCenter(new THREE.Vector3());
            orbit.target.copy(center);
        }
        if (!objectByPath.has(wantedSelection)) wantedSelection = 'root';
        setSelection(wantedSelection, false);
        orbit.update();
        return entries;
    }

    function select(path) {
        setSelection(path, true);
    }

    function setMode(nextMode) {
        if (!['translate', 'rotate', 'scale'].includes(nextMode)) return;
        mode = nextMode;
        if (transform) transform.setMode(mode);
    }

    function syncSelectedTransform() {
        if (!transform?.object) return;
        const entry = objectByPath.get(selectedPath);
        if (!entry) return;
        entry.node.grabPos = entry.group.position.toArray().map(value => Math.round(value * 1000000) / 1000000);
        entry.node.grabRot = entry.group.quaternion.toArray().map(value => Math.round(value * 1000000) / 1000000);
        onChange(currentDocument, selectedPath, entry.node);
    }

    if (transform) {
        transform.addEventListener('objectChange', syncSelectedTransform);
        transform.addEventListener('mouseUp', syncSelectedTransform);
    }

    renderer.domElement.addEventListener('pointerdown', event => {
        lastPointer = { x: event.clientX, y: event.clientY, path: null };
    });
    renderer.domElement.addEventListener('pointerup', event => {
        if (!lastPointer) return;
        const moved = Math.hypot(event.clientX - lastPointer.x, event.clientY - lastPointer.y);
        lastPointer = null;
        if (moved > 4 || (transform?.dragging)) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(rootGroup.children, true);
        const hit = hits.find(item => item.object.userData.path);
        if (hit) setSelection(hit.object.userData.path);
    });

    renderer.domElement.addEventListener('wheel', () => {}, { passive: true });
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();

    function animate() {
        if (!active) return;
        orbit.update();
        renderer.render(scene, camera);
        requestAnimationFrame(animate);
    }
    animate();

    function reset() {
        orbit.target.set(0, 0, 0);
        camera.position.set(6, 5, 8);
        orbit.update();
    }

    function frameAll() {
        const bounds = new THREE.Box3().setFromObject(rootGroup);
        if (bounds.isEmpty()) return;
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const radius = Math.max(size.x, size.y, size.z, 1);
        orbit.target.copy(center);
        camera.position.copy(center).add(new THREE.Vector3(radius * 1.5, radius * 1.15, radius * 1.7));
        orbit.update();
    }

    return {
        render,
        select,
        setOnSelect(callback) { onSelect = typeof callback === 'function' ? callback : () => {}; },
        setOnChange(callback) { onChange = typeof callback === 'function' ? callback : () => {}; },
        setMode,
        reset,
        frameAll,
        resize,
        syncNode(node) {
            const entry = objectByPath.get(selectedPath);
            if (!entry || !node) return;
            entry.group.position.set(...(node.grabPos || [0, 0, 0]));
            entry.group.quaternion.set(...(node.grabRot || [0, 0, 0, 1]));
            entry.group.updateMatrixWorld(true);
            orbit.update();
        },
        destroy() {
            active = false;
            observer.disconnect();
            transform?.detach();
            orbit.dispose();
            clear();
            renderer.dispose();
            container.replaceChildren();
        },
    };
}

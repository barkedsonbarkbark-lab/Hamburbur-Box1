const $ = id => document.getElementById(id);
const MAX_ITEMS = 100;
const CATEGORIES = ["Bags & Gadgets", "Construction", "Consumables", "Fishing", "Pets", "Toys", "Weapons", "Uncategorized"];

const weaponWords = ["gun", "pistol", "shotgun", "revolver", "sword", "axe", "hammer", "rifle", "crossbow", "grenade", "launcher", "bow", "blade", "knife", "katana", "spear", "shield", "rpg", "railgun", "bomb", "bat", "chainsaw", "wrench", "shovel", "pickaxe", "scissors", "saw", "cannon", "needle", "halberd", "dynamite", "molotov", "flamethrower"];
const foodWords = ["apple", "banana", "pizza", "dough", "cola", "meat", "fish", "salmon", "tuna", "tomato", "corn", "bread", "cheese", "candy", "cinnabun", "popcorn", "pie", "treat", "beans", "juice", "chicken", "turkey", "steak", "mushroom", "snack", "egg", "carrot", "potato", "soda", "cookie"];
const toyWords = ["toy", "plush", "ball", "squishy", "teddy", "snowboard", "hoverboard", "pogo", "balloon", "duck", "puppet", "kite", "soccer", "trampoline", "racket", "ukulele"];
const gadgetWords = ["backpack", "bag", "scanner", "tablet", "camera", "radio", "remote", "flashlight", "compass", "tripod", "mic", "goggles", "scope", "device", "teleporter", "watch", "clock", "map", "binocular", "midipad", "safe", "wallet", "quiver", "pouch"];
const buildWords = ["wall", "floor", "ceiling", "door", "stair", "beam", "brick", "plank", "pipe", "truss", "log", "wood", "stone", "pallet", "arch", "pillar", "chair", "table", "fence", "coffin", "fireplace", "lamp", "couch", "dresser", "window", "roof", "column", "crate", "concrete", "barstool", "stool"];

function categoryFor(id, name) {
    const value = (id + " " + name).toLowerCase();
    const has = words => words.some(word => value.includes(word));
    if (value.includes("pet") || ["snail", "sharkbot", "rexbot", "puppy"].some(word => value.includes(word))) return "Pets";
    if (has(["fish", "bait", "fishing", "rod"])) return "Fishing";
    if (has(weaponWords)) return "Weapons";
    if (has(foodWords)) return "Consumables";
    if (has(gadgetWords)) return "Bags & Gadgets";
    if (has(toyWords)) return "Toys";
    if (has(buildWords)) return "Construction";
    return "Uncategorized";
}

function rootSlot(document) {
    if (!document || typeof document !== "object") return null;
    if (document.rootItem && typeof document.rootItem === "object") return { node: document.rootItem, set: value => { document.rootItem = value; } };
    if (document.item && typeof document.item === "object") return { node: document.item, set: value => { document.item = value; } };
    if (document.itemID) return {
        node: document,
        set: value => {
            for (const key of ["itemID", "jsonData", "stashPos", "children", "stuckChildren", "grabPos", "grabRot", "state", "ammo", "isBlueprint", "scaleModifier", "colorHue", "colorSaturation", "jellyStrength", "customState"]) delete document[key];
            if (value && typeof value === "object") Object.assign(document, value);
        }
    };
    if (Array.isArray(document.documents)) {
        const selected = document.documents.find(item => item && item.id === document.activeDocumentId) || document.documents.find(item => item && typeof item === "object");
        if (selected) {
            if (selected.root && typeof selected.root === "object") return { node: selected.root, set: value => { selected.root = value; } };
            return { node: null, set: value => { selected.root = value; } };
        }
    }
    return { node: null, set: value => { document.rootItem = value; } };
}

function childEntries(node) {
    if (!Array.isArray(node?.stuckChildren)) return [];
    return node.stuckChildren
        .map((edge, index) => edge && edge.item && typeof edge.item === "object"
            ? { node: edge.item, index, edge }
            : null)
        .filter(Boolean);
}

function entriesFor(document) {
    const slot = rootSlot(document);
    if (!slot?.node?.itemID) return [];
    const result = [];
    const walk = (node, path, parentPath, edge, depth) => {
        if (!node || typeof node !== "object" || result.length >= MAX_ITEMS) return;
        result.push({ node, path, parentPath, edge: edge?.edge || null, depth });
        for (const child of childEntries(node)) walk(child.node, `${path}/s/${child.index}`, path, child, depth + 1);
    };
    walk(slot.node, "root", null, null, 0);
    return result;
}

function createItem(itemID) {
    return {
        itemID,
        jsonData: "",
        stashPos: 0,
        children: [],
        stuckChildren: [],
        grabPos: [0, 0, 0],
        grabRot: [0, 0, 0, 1],
        state: 0,
        ammo: 0,
        isBlueprint: false,
        scaleModifier: 0,
        colorHue: 0,
        colorSaturation: 0,
        jellyStrength: 0,
        customState: ""
    };
}

function rotationQuaternion(x, y, z) {
    const half = Math.PI / 360;
    const c1 = Math.cos(x * half), c2 = Math.cos(y * half), c3 = Math.cos(z * half);
    const s1 = Math.sin(x * half), s2 = Math.sin(y * half), s3 = Math.sin(z * half);
    return [
        s1 * c2 * c3 - c1 * s2 * s3,
        c1 * s2 * c3 + s1 * c2 * s3,
        c1 * c2 * s3 - s1 * s2 * c3,
        c1 * c2 * c3 + s1 * s2 * s3
    ];
}

function quaternionEuler(q) {
    const [x, y, z, w] = Array.isArray(q) && q.length === 4 ? q.map(Number) : [0, 0, 0, 1];
    const sinr = 2 * (w * x + y * z);
    const cosr = 1 - 2 * (x * x + y * y);
    const rx = Math.atan2(sinr, cosr);
    const sinp = 2 * (w * y - z * x);
    const ry = Math.abs(sinp) >= 1 ? Math.sign(sinp) * Math.PI / 2 : Math.asin(sinp);
    const siny = 2 * (w * z + x * y);
    const cosy = 1 - 2 * (y * y + z * z);
    const rz = Math.atan2(siny, cosy);
    return [rx, ry, rz].map(value => Math.round(value * 1800 / Math.PI) / 10);
}

function nodeCount(document) {
    const slot = rootSlot(document);
    let count = 0;
    const walk = node => {
        if (!node || typeof node !== "object" || count > MAX_ITEMS) return;
        count++;
        for (const child of childEntries(node)) walk(child.node);
    };
    walk(slot?.node);
    return count;
}

function getAtPath(document, path) {
    const parts = String(path || "").split("/");
    const slot = rootSlot(document);
    if (!slot?.node) return null;
    let node = slot.node;
    let parent = null;
    let edge = null;
    for (let i = 1; i < parts.length; i += 2) {
        if (parts[i] !== "s") return null;
        const index = Number(parts[i + 1]);
        if (!Array.isArray(node.stuckChildren) || !node.stuckChildren[index]?.item) return null;
        parent = node;
        edge = node.stuckChildren[index];
        node = edge.item;
    }
    return { node, parent, edge, slot };
}

export function createForgeEditor({ onChange, preview }) {
    let catalog = [];
    let documentValue = null;
    let selectedPath = "root";
    let selectedCatalog = "";
    let rendering = false;

    const commit = (document, refresh = true) => {
        documentValue = document;
        if (typeof onChange === "function") onChange(document, refresh);
        if (refresh) render(document);
    };

    function selectedEntry() {
        return entriesFor(documentValue).find(entry => entry.path === selectedPath) || null;
    }

    function choose(path, focus = false, syncPreview = true) {
        selectedPath = path;
        renderHierarchy();
        renderProperties();
        if (syncPreview) preview?.select?.(path);
        if (focus) $("forgeCatalogSearch")?.focus();
    }

    function renderHierarchy() {
        const host = $("hierarchyTree");
        const entries = entriesFor(documentValue);
        host.replaceChildren();
        const count = documentValue ? nodeCount(documentValue) : 0;
        $("hierarchyCount").textContent = `${count} part${count === 1 ? "" : "s"}`;
        $("sceneCount").textContent = count ? `${count} item${count === 1 ? "" : "s"} in scene` : "Empty scene";
        if (!entries.length) {
            const empty = document.createElement("div");
            empty.className = "forge-tree-empty";
            empty.textContent = "No parts yet. Pick an item and set it as the root.";
            host.append(empty);
            return;
        }
        for (const entry of entries) {
            const row = document.createElement("button");
            row.type = "button";
            row.className = "forge-tree-row" + (entry.path === selectedPath ? " selected" : "");
            row.style.setProperty("--depth", String(entry.depth));
            row.dataset.path = entry.path;
            const marker = document.createElement("span");
            marker.className = "forge-tree-marker";
            marker.textContent = entry.depth === 0 ? "R" : "•";
            const name = document.createElement("span");
            name.className = "forge-tree-name";
            name.textContent = catalogById.get(entry.node.itemID)?.name || entry.node.itemID || "Unknown item";
            const id = document.createElement("small");
            id.textContent = entry.node.itemID || "";
            row.append(marker, name, id);
            row.addEventListener("click", () => choose(entry.path));
            host.append(row);
        }
    }

    function canStoreContents(itemID) {
        return /backpack|quiver|crossbow|ammo_pouch|grenade_launcher/.test(String(itemID || "").toLowerCase());
    }

    function inventoryDepth(item) {
        if (!item || typeof item !== "object") return 0;
        const children = Array.isArray(item.children) ? item.children : [];
        if (!children.length) return 1;
        return 1 + Math.max(...children.map(child => inventoryDepth(child?.item || child)));
    }

    function storedItemRoot(document) {
        if (!document || typeof document !== "object" || Array.isArray(document)) return null;
        if (document.rootItem?.itemID) return document.rootItem;
        if (document.item?.itemID) return document.item;
        if (document.itemID) return document;
        if (Array.isArray(document.documents)) {
            const selected = document.documents.find(item => item && item.id === document.activeDocumentId)
                || document.documents.find(item => item && typeof item === "object");
            if (selected?.root?.itemID) return selected.root;
        }
        return null;
    }

    function renderContents(entry) {
        const list = $("forgeContentsList");
        const button = $("forgeAddContentButton");
        const fileInput = $("forgeContentFile");
        const note = $("forgeContentsNote");
        if (!list || !button || !note) return;
        list.replaceChildren();
        const node = entry?.node;
        const supported = !!node && canStoreContents(node.itemID);
        button.disabled = !supported;
        if (fileInput) fileInput.disabled = !supported;
        note.textContent = !node ? "Select an item to inspect its stored contents."
            : !supported ? "This item is not a supported storage container in this editor."
            : "Stored items are kept in the game's children array, separate from attached parts.";
        const contents = Array.isArray(node?.children) ? node.children : [];
        if (!contents.length) {
            const empty = document.createElement("div");
            empty.className = "forge-contents-empty";
            empty.textContent = supported ? "Nothing stored inside." : "No contents to show.";
            list.append(empty);
            return;
        }
        contents.forEach((item, index) => {
            const row = document.createElement("div");
            row.className = "forge-content-row";
            const copy = document.createElement("span");
            const name = catalogById.get(item?.itemID)?.name || item?.itemID || "Unknown item";
            copy.textContent = name;
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "forge-content-remove";
            remove.textContent = "Remove";
            remove.addEventListener("click", () => {
                const document = JSON.parse(JSON.stringify(documentValue));
                const target = getAtPath(document, entry.path)?.node;
                if (!target || !Array.isArray(target.children)) return;
                target.children.splice(index, 1);
                commit(document);
            });
            row.append(copy, remove);
            list.append(row);
        });
    }

    async function addStoredContent() {
        const entry = selectedEntry();
        const file = $("forgeContentFile")?.files?.[0];
        if (!entry || !canStoreContents(entry.node.itemID)) return;
        if (!file) return window.alert("Choose an invention JSON file first.");
        if (!file.name.toLowerCase().endsWith(".json") || file.size < 1 || file.size > 5 * 1024 * 1024) {
            window.alert("Choose a JSON file between 1 byte and 5 MiB.");
            return;
        }
        let root;
        try {
            root = storedItemRoot(JSON.parse(await file.text()));
        } catch (error) {
            window.alert(error instanceof SyntaxError ? "That file is not valid JSON." : error.message);
            return;
        }
        if (!root) return window.alert("No supported invention item was found in that file.");
        const contents = Array.isArray(entry.node.children) ? entry.node.children : [];
        if (contents.length >= 30) return window.alert("This editor limits each container to 30 stored items.");
        if (inventoryDepth(root) > 4) return window.alert("Stored item contents cannot be nested more than four levels.");
        const document = JSON.parse(JSON.stringify(documentValue));
        const target = getAtPath(document, entry.path)?.node;
        if (!target) return;
        if (!Array.isArray(target.children)) target.children = [];
        target.children.push(JSON.parse(JSON.stringify(root)));
        $("forgeContentFile").value = "";
        commit(document);
    }

    function renderProperties() {
        const entry = selectedEntry();
        const panel = $("forgeProperties");
        if (!entry) {
            $("forgeSelectedName").textContent = "Nothing selected";
            $("forgeSelectedId").textContent = "Select a part in the scene or hierarchy.";
            panel.querySelectorAll("input").forEach(input => { input.value = ""; input.disabled = true; });
            $("forgeDeleteNodeButton").disabled = true;
            renderContents(null);
            return;
        }
        const node = entry.node;
        const meta = catalogById.get(node.itemID);
        $("forgeSelectedName").textContent = meta?.name || node.itemID;
        $("forgeSelectedId").textContent = node.itemID;
        const pos = Array.isArray(entry.edge?.pos) ? entry.edge.pos : [0, 0, 0];
        const euler = quaternionEuler(entry.edge?.rot);
        const values = {
            forgePositionX: pos[0] ?? 0, forgePositionY: pos[1] ?? 0, forgePositionZ: pos[2] ?? 0,
            forgeRotationX: euler[0], forgeRotationY: euler[1], forgeRotationZ: euler[2],
            forgeScaleModifier: node.scaleModifier ?? 0, forgeColorHue: node.colorHue ?? 0,
            forgeColorSaturation: node.colorSaturation ?? 0, forgeState: node.state ?? 0, forgeAmmo: node.ammo ?? 0
        };
        for (const [id, value] of Object.entries(values)) {
            const input = $(id);
            if (input) {
                const transformField = id.startsWith("forgePosition") || id.startsWith("forgeRotation");
                input.disabled = transformField && !entry.edge;
                input.value = String(value);
            }
        }
        $("forgeDeleteNodeButton").disabled = false;
        $("forgeDeleteNodeButton").textContent = entry.depth === 0 ? "Clear root" : "Delete part";
        renderContents(entry);
    }

    function selectCatalog(itemID) {
        selectedCatalog = itemID;
        $("forgeCatalogList").querySelectorAll("[data-item-id]").forEach(row => row.classList.toggle("selected", row.dataset.itemId === itemID));
        const item = catalogById.get(itemID);
        $("forgeCatalogSelection").textContent = item ? `${item.name} · ${item.id}` : "Choose an item";
        $("forgeSetRootButton").disabled = !item;
        $("forgeAddChildButton").disabled = !item;
    }

    const catalogById = new Map();

    function renderCatalog() {
        const host = $("forgeCatalogList");
        const query = $("forgeCatalogSearch").value.trim().toLowerCase();
        const category = $("forgeCatalogCategory").value;
        const filtered = catalog.filter(item =>
            (!category || item.category === category) &&
            (!query || item.id.toLowerCase().includes(query) || item.name.toLowerCase().includes(query))
        );
        host.replaceChildren();
        const fragment = document.createDocumentFragment();
        for (const item of filtered.slice(0, 240)) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "forge-catalog-item" + (item.id === selectedCatalog ? " selected" : "");
            button.dataset.itemId = item.id;
            const visual = document.createElement("span");
            visual.className = "forge-item-icon";
            const icon = document.createElement("span");
            icon.textContent = item.category === "Weapons" ? "✦" : item.category === "Construction" ? "▧" : item.category === "Fishing" ? "⌁" : item.category === "Pets" ? "◉" : item.category === "Consumables" ? "◆" : item.category === "Toys" ? "◇" : item.category === "Bags & Gadgets" ? "▣" : "□";
            const image = document.createElement("img");
            image.alt = "";
            image.loading = "lazy";
            image.decoding = "async";
            image.src = `https://prime.mikeybox.ai/item_thumbnails/${encodeURIComponent(item.id)}.webp`;
            image.addEventListener("load", () => { icon.hidden = true; });
            image.addEventListener("error", () => { image.hidden = true; });
            visual.append(image, icon);
            const copy = document.createElement("span");
            copy.className = "forge-catalog-copy";
            const name = document.createElement("b");
            name.textContent = item.name;
            const id = document.createElement("small");
            id.textContent = item.id;
            copy.append(name, id);
            button.append(visual, copy);
            button.addEventListener("click", () => selectCatalog(item.id));
            button.addEventListener("dblclick", () => {
                selectCatalog(item.id);
                if (entriesFor(documentValue).length) addChild();
                else addRoot();
            });
            fragment.append(button);
        }
        host.append(fragment);
        $("forgeCatalogCount").textContent = query || category ? `${filtered.length} found` : `${catalog.length} items`;
        $("forgeCatalogMore").hidden = filtered.length <= 240;
        $("forgeCatalogMore").textContent = filtered.length > 240 ? "Type to narrow the list" : "";
        if (!selectedCatalog && catalog.length) selectCatalog(catalog[0].id);
    }

    function addRoot() {
        const item = catalogById.get(selectedCatalog);
        if (!item) return;
        const document = documentValue && typeof documentValue === "object" ? JSON.parse(JSON.stringify(documentValue)) : {};
        const slot = rootSlot(document);
        if (slot?.node && ((slot.node.stuckChildren?.length || 0) > 0 || (slot.node.children?.length || 0) > 0)) {
            window.alert("Clear the current build's attached parts and stored contents before replacing its root.");
            return;
        }
        slot.set(createItem(item.id));
        selectedPath = "root";
        commit(document);
    }

    function addChild() {
        const item = catalogById.get(selectedCatalog);
        if (!item) return;
        const document = documentValue && typeof documentValue === "object" ? JSON.parse(JSON.stringify(documentValue)) : {};
        let entries = entriesFor(document);
        if (!entries.length) return addRoot();
        if (nodeCount(document) >= MAX_ITEMS) {
            window.alert(`This editor currently limits a build to ${MAX_ITEMS} parts.`);
            return;
        }
        const parentEntry = entries.find(entry => entry.path === selectedPath) || entries[0];
        const parent = getAtPath(document, parentEntry.path)?.node;
        if (!parent) return;
        if (!Array.isArray(parent.stuckChildren)) parent.stuckChildren = [];
        const index = parent.stuckChildren.length;
        const node = createItem(item.id);
        parent.stuckChildren.push({
            item: node,
            subParentID: 0,
            pos: [0, 0.35 + (index % 4) * 0.08, 0],
            rot: [0, 0, 0, 1],
            posePos: [0, 0, 0],
            poseRot: [0, 0, 0, 1],
            wasDynamicStuck: false
        });
        selectedPath = `${parentEntry.path}/s/${index}`;
        commit(document);
    }

    function deleteSelected() {
        const entry = selectedEntry();
        if (!entry) return;
        const document = JSON.parse(JSON.stringify(documentValue));
        if (entry.depth === 0) {
            const slot = rootSlot(document);
            if (document.itemID && !document.rootItem && !document.item && !Array.isArray(document.documents)) {
                for (const key of ["itemID", "jsonData", "stashPos", "children", "stuckChildren", "grabPos", "grabRot", "state", "ammo", "isBlueprint", "scaleModifier", "colorHue", "colorSaturation", "jellyStrength", "customState"]) delete document[key];
            } else slot?.set(null);
            if (document.rootItem === null) delete document.rootItem;
            if (document.item === null) delete document.item;
            if (Array.isArray(document.documents)) {
                const selected = document.documents.find(item => item && item.id === document.activeDocumentId) || document.documents.find(item => item && typeof item === "object");
                if (selected?.root === null) delete selected.root;
            }
            selectedPath = "root";
        } else {
            const parent = getAtPath(document, entry.parentPath)?.node;
            if (!parent || !entry.edge) return;
            const index = Array.isArray(parent.stuckChildren) ? parent.stuckChildren.indexOf(entry.edge) : -1;
            if (index >= 0) parent.stuckChildren.splice(index, 1);
            selectedPath = entry.parentPath;
        }
        commit(document);
    }

    function updateProperty(event) {
        const entry = selectedEntry();
        if (!entry || !event.target.dataset.property) return;
        const node = entry.node;
        const get = id => Number($(id).value);
        const num = Number(event.target.value);
        if (!Number.isFinite(num)) return renderProperties();
        const property = event.target.dataset.property;
        if (property === "position" || property === "rotation") {
            if (!entry.edge) return renderProperties();
        } else {
            const key = ({ scale: "scaleModifier", hue: "colorHue", saturation: "colorSaturation", state: "state", ammo: "ammo" })[property];
            if (key) node[key] = Math.round(num);
        }
        const copy = JSON.parse(JSON.stringify(documentValue));
        const target = getAtPath(copy, entry.path);
        if (target) {
            if (property === "position" && target.edge) target.edge.pos = [get("forgePositionX"), get("forgePositionY"), get("forgePositionZ")];
            else if (property === "rotation" && target.edge) target.edge.rot = rotationQuaternion(get("forgeRotationX"), get("forgeRotationY"), get("forgeRotationZ"));
            else {
                const key = ({ scale: "scaleModifier", hue: "colorHue", saturation: "colorSaturation", state: "state", ammo: "ammo" })[property];
                if (key) target.node[key] = Math.round(num);
            }
        }
        commit(copy, true);
    }

    function render(document) {
        rendering = true;
        documentValue = document && typeof document === "object" ? document : {};
        const entries = entriesFor(documentValue);
        if (!entries.some(entry => entry.path === selectedPath)) selectedPath = entries[0]?.path || "root";
        renderCatalog();
        renderHierarchy();
        renderProperties();
        preview?.setOnSelect?.(path => {
            if (path) choose(path, false, false);
        });
        preview?.setOnChange?.((updatedDocument, path, node) => {
            if (!path || !node) return;
            documentValue = updatedDocument;
            const entry = selectedEntry();
            if (entry?.path === path) renderProperties();
            if (typeof onChange === "function") onChange(documentValue, false);
        });
        rendering = false;
    }

    async function loadCatalog() {
        try {
            const response = await fetch("/static/item_catalog.tsv.gz.b64", { cache: "force-cache" });
            if (!response.ok) throw new Error("Catalogue unavailable");
            const encoded = (await response.text()).trim();
            const binary = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
            const stream = new Blob([binary]).stream().pipeThrough(new DecompressionStream("gzip"));
            const text = await new Response(stream).text();
            catalog = text.split(/\r?\n/).map(line => {
                const id = line.trim();
                if (!/^item_[a-z0-9_]+$/.test(id)) return null;
                const name = id.replace(/^item_/, "").split("_").map(part =>
                    part ? part[0].toUpperCase() + part.slice(1) : ""
                ).join(" ");
                return { id, name, category: categoryFor(id, name) };
            }).filter(Boolean);
        } catch (_) {
            catalog = [
                { id: "item_backpack", name: "Backpack", category: "Bags & Gadgets" },
                { id: "item_crate", name: "Crate", category: "Construction" },
                { id: "item_apple", name: "Apple", category: "Consumables" },
                { id: "item_revolver", name: "Revolver", category: "Weapons" },
                { id: "item_fish_salmon", name: "Salmon", category: "Fishing" }
            ];
        }
        catalogById.clear();
        catalog.forEach(item => catalogById.set(item.id, item));
        const select = $("forgeCatalogCategory");
        select.replaceChildren(new Option("All categories", ""));
        CATEGORIES.forEach(category => select.append(new Option(category, category)));
        renderCatalog();
        renderHierarchy();
        renderProperties();
    }

    $("forgeCatalogSearch").addEventListener("input", renderCatalog);
    $("forgeCatalogCategory").addEventListener("change", renderCatalog);
    $("forgeSetRootButton").addEventListener("click", addRoot);
    $("forgeAddChildButton").addEventListener("click", addChild);
    $("forgeDeleteNodeButton").addEventListener("click", deleteSelected);
    $("forgeAddContentButton").addEventListener("click", () => $("forgeContentFile").click());
    $("forgeContentFile").addEventListener("change", addStoredContent);
    $("forgePositionX").addEventListener("change", updateProperty);
    $("forgePositionY").addEventListener("change", updateProperty);
    $("forgePositionZ").addEventListener("change", updateProperty);
    $("forgeRotationX").addEventListener("change", updateProperty);
    $("forgeRotationY").addEventListener("change", updateProperty);
    $("forgeRotationZ").addEventListener("change", updateProperty);
    $("forgeScaleModifier").addEventListener("change", updateProperty);
    $("forgeColorHue").addEventListener("change", updateProperty);
    $("forgeColorSaturation").addEventListener("change", updateProperty);
    $("forgeState").addEventListener("change", updateProperty);
    $("forgeAmmo").addEventListener("change", updateProperty);
    $("forgeModeMove").addEventListener("click", () => preview?.setMode?.("translate"));
    $("forgeModeRotate").addEventListener("click", () => preview?.setMode?.("rotate"));
    $("forgeModeScale").addEventListener("click", () => preview?.setMode?.("scale"));
    $("frameSceneButton").addEventListener("click", () => preview?.frameAll?.());
    $("resetSceneButton").addEventListener("click", () => preview?.reset?.());
    $("forgeCatalogList").addEventListener("keydown", event => {
        if (event.key === "Enter" && event.target.dataset.itemId) {
            selectCatalog(event.target.dataset.itemId);
            addChild();
        }
    });
    void loadCatalog();

    return {
        render,
        refresh() { render(documentValue); },
        select(path) { choose(path); },
        getDocument() { return documentValue; }
    };
}

import { createPreview, inspectDocument } from './scene.js';

const $ = id => document.getElementById(id);
const state = { user: null, authMode: 'login', tab: 'forge', buildId: null, document: null, preview: null, workshopMode: 'discover', chatHistory: [], courierPin: '' };

async function api(url, options = {}) {
    const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(options.headers || {}) } });
    const type = response.headers.get('content-type') || '';
    const payload = type.includes('application/json') ? await response.json() : null;
    if (!response.ok) throw new Error(payload?.error || `Request failed (${response.status})`);
    return payload;
}

function toast(message, error = false) {
    const item = document.createElement('div');
    item.className = `toast${error ? ' error' : ''}`;
    item.textContent = message;
    $('toastHost').append(item);
    setTimeout(() => item.remove(), 4200);
}

function setAuthMode(mode) {
    state.authMode = mode;
    $('loginTab').classList.toggle('active', mode === 'login');
    $('registerTab').classList.toggle('active', mode === 'register');
    $('authSubmit').innerHTML = mode === 'login' ? 'Sign in <span>→</span>' : 'Create account <span>→</span>';
    $('authPassword').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    $('authError').textContent = '';
}

function showApp(user) {
    state.user = user;
    $('authView').hidden = true;
    $('appView').hidden = false;
    $('logoutButton').hidden = false;
    $('welcomeName').textContent = user.username;
    $('accountUsername').textContent = user.username;
    $('accountAvatar').textContent = user.username.slice(0, 1).toUpperCase();
    $('accountCreated').textContent = new Date(user.created_at).toLocaleDateString();
    $('discordStatus').textContent = user.discord_id ? 'LINKED' : 'NOT LINKED';
    $('discordStatus').classList.toggle('tiny-tag', true);
    $('helperMode').textContent = 'LOCAL FALLBACK';
    refreshDiscordStatus();
    switchTab('forge');
    loadWorkshop();
    loadCourier();
}

function showAuth() {
    state.user = null;
    $('authView').hidden = false;
    $('appView').hidden = true;
    $('logoutButton').hidden = true;
}

async function refreshHealth() {
    try {
        await api('/api/health');
        $('serviceStatus').className = 'status-pill online';
        $('serviceStatus').innerHTML = '<i></i> Service online';
    } catch (_) {
        $('serviceStatus').className = 'status-pill offline';
        $('serviceStatus').innerHTML = '<i></i> Service offline';
    }
}

async function refreshDiscordStatus() {
    try {
        const data = await api('/api/discord/status');
        $('discordStatus').textContent = data.linked ? 'LINKED' : (data.configured ? 'READY TO LINK' : 'NOT CONFIGURED');
        $('helperMode').textContent = data.configured ? 'DISCORD READY' : 'LOCAL FALLBACK';
    } catch (_) {}
}

function switchTab(name) {
    state.tab = name;
    for (const tab of document.querySelectorAll('.nav-tab')) tab.classList.toggle('active', tab.dataset.tab === name);
    for (const panel of document.querySelectorAll('.tab-panel')) panel.hidden = panel.id !== `${name}Panel`;
    if (name === 'workshop') loadWorkshop();
    if (name === 'courier') loadCourier();
    if (name === 'account') refreshDiscordStatus();
    if (name === 'forge') setTimeout(() => state.preview?.resize(), 20);
}

function getRoot(document) {
    if (document?.rootItem?.itemID) return document.rootItem;
    if (document?.item?.itemID) return document.item;
    if (document?.itemID) return document;
    if (Array.isArray(document?.documents)) {
        const selected = document.documents.find(x => x?.id === document.activeDocumentId) || document.documents.find(x => x && typeof x === 'object');
        if (selected?.root?.itemID) return selected.root;
    }
    return null;
}

function parseForge() {
    try {
        const document = JSON.parse($('forgeJson').value);
        if (!document || typeof document !== 'object' || Array.isArray(document)) throw new Error('The JSON root must be an object.');
        if (!getRoot(document)) throw new Error('No supported game item root was found.');
        return document;
    } catch (error) {
        throw new Error(error instanceof SyntaxError ? `Invalid JSON: ${error.message}` : error.message);
    }
}

function updatePreview() {
    try {
        const document = parseForge();
        state.document = document;
        const entries = state.preview?.render(document) || inspectDocument(document);
        $('sceneCount').textContent = `${entries.length} item${entries.length === 1 ? '' : 's'} in tree`;
        $('hierarchyCount').textContent = `${entries.length} items`;
        $('forgeValidation').textContent = 'Valid invention structure';
        $('forgeValidation').className = 'validation valid';
        const tree = $('hierarchyTree');
        tree.replaceChildren();
        const stack = [];
        const nodeMap = new Map();
        for (const entry of entries) {
            const row = document.createElement('button');
            row.className = 'tree-node';
            row.style.marginLeft = `${Math.min(entry.depth, 12) * 10}px`;
            const code = document.createElement('span');
            code.className = 'tree-id';
            code.textContent = entry.depth === 0 ? 'ROOT' : 'ITEM';
            const label = document.createElement('span');
            label.textContent = entry.id;
            row.append(code, label);
            tree.append(row);
            nodeMap.set(entry.path, row);
        }
        $('forgeSize').textContent = `${(new TextEncoder().encode($('forgeJson').value).length / 1024).toFixed(1)} KB`;
        return document;
    } catch (error) {
        $('forgeValidation').textContent = error.message;
        $('forgeValidation').className = 'validation invalid';
        $('sceneCount').textContent = 'Invalid file';
        $('hierarchyCount').textContent = '—';
        $('hierarchyTree').textContent = 'The hierarchy could not be read.';
        state.document = null;
        return null;
    }
}

function setForgeDocument(document, title = 'Untitled invention', meta = {}) {
    state.document = document;
    state.buildId = meta.id || null;
    $('forgeJson').value = JSON.stringify(document, null, 2);
    $('forgeTitle').value = title || 'Untitled invention';
    $('forgeDescription').value = meta.description || '';
    $('forgeTags').value = Array.isArray(meta.tags) ? meta.tags.join(', ') : '';
    $('forgeVisibility').value = meta.visibility || 'private';
    switchTab('forge');
    updatePreview();
}

async function loadFile(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast('JSON file is larger than 5 MiB.', true);
    const text = await file.text();
    $('forgeJson').value = text;
    $('forgeTitle').value = file.name.replace(/\.json$/i, '').slice(0, 80) || 'Untitled invention';
    state.buildId = null;
    const document = updatePreview();
    if (document) toast('Invention JSON imported. Save it to your Workshop.');
}

async function saveForge() {
    let document;
    try { document = parseForge(); }
    catch (error) { return toast(error.message, true); }
    const payload = {
        title: $('forgeTitle').value.trim() || 'Untitled invention',
        description: $('forgeDescription').value.trim(),
        tags: $('forgeTags').value,
        visibility: $('forgeVisibility').value,
        document
    };
    try {
        const result = state.buildId
            ? await api(`/api/inventions/${state.buildId}`, { method: 'PUT', body: JSON.stringify(payload) })
            : await api('/api/inventions', { method: 'POST', body: JSON.stringify(payload) });
        state.buildId = result.invention.id;
        toast('Build saved to your Workshop.');
        loadWorkshop();
        loadCourier();
    } catch (error) { toast(error.message, true); }
}

function createBuildCard(build, mine = false) {
    const card = document.createElement('article');
    card.className = 'build-card';
    const art = document.createElement('div'); art.className = 'build-art'; art.textContent = '◇';
    const title = document.createElement('h3'); title.textContent = build.title;
    const desc = document.createElement('p'); desc.textContent = build.description || 'No description provided.';
    const meta = document.createElement('div'); meta.className = 'card-meta';
    meta.textContent = `${build.creator || 'You'} · ${build.visibility} · ↓ ${build.downloads || 0} · ♡ ${build.likes || 0}`;
    const actions = document.createElement('div'); actions.className = 'card-actions';
    const open = document.createElement('button'); open.className = 'button button-secondary'; open.textContent = 'Open'; open.onclick = () => openBuild(build.id);
    const download = document.createElement('button'); download.className = 'button button-secondary'; download.textContent = 'Download'; download.onclick = () => { window.location.href = `/api/inventions/${build.id}/download`; };
    actions.append(open, download);
    if (!mine) {
        const like = document.createElement('button'); like.className = 'button button-secondary'; like.textContent = '♥ Like';
        like.onclick = async () => {
            try { const result = await api(`/api/inventions/${build.id}/like`, { method: 'POST', body: '{}' }); meta.textContent = `${build.creator || 'Creator'} · ${build.visibility} · ↓ ${build.downloads || 0} · ♡ ${result.likes}`; toast('Added to your liked builds.'); }
            catch (error) { toast(error.message, true); }
        };
        const remix = document.createElement('button'); remix.className = 'button button-primary'; remix.textContent = 'Remix';
        remix.onclick = async () => {
            try {
                const result = await api(`/api/inventions/${build.id}/remix`, { method: 'POST', body: '{}' });
                setForgeDocument(result.invention.document, result.invention.title, result.invention);
                toast('Remix created. Your copy is private.');
                loadWorkshop();
            } catch (error) { toast(error.message, true); }
        };
        actions.append(like, remix);
    } else {
        const revisions = document.createElement('button'); revisions.className = 'button button-secondary'; revisions.textContent = 'History';
        revisions.onclick = async () => {
            try {
                const result = await api(`/api/inventions/${build.id}/revisions`);
                const text = result.revisions.length ? result.revisions.map(item => `${new Date(item.created_at).toLocaleString()} — ${item.title} (${item.visibility})`).join('\n') : 'No earlier revisions yet.';
                alert(text);
            } catch (error) { toast(error.message, true); }
        };
        actions.append(revisions);
        const remove = document.createElement('button'); remove.className = 'button button-secondary'; remove.textContent = 'Delete';
        remove.onclick = async () => {
            if (!confirm(`Delete "${build.title}"?`)) return;
            try { await api(`/api/inventions/${build.id}`, { method: 'DELETE' }); toast('Build deleted.'); loadWorkshop(); loadCourier(); }
            catch (error) { toast(error.message, true); }
        };
        actions.append(remove);
    }
    card.append(art, title, desc, meta, actions);
    return card;
}

async function loadWorkshop() {
    if (!state.user) return;
    const query = $('workshopSearch').value.trim();
    $('workshopStatus').textContent = 'Loading builds…';
    try {
        const params = new URLSearchParams({ q: query, limit: '60' });
        if (state.workshopMode === 'mine') params.set('mine', '1');
        const result = await api(`/api/inventions?${params}`);
        $('workshopGrid').replaceChildren();
        for (const build of result.inventions) $('workshopGrid').append(createBuildCard(build, state.workshopMode === 'mine'));
        $('workshopStatus').textContent = `${result.inventions.length} build${result.inventions.length === 1 ? '' : 's'} found.`;
        if (!result.inventions.length) $('workshopGrid').innerHTML = '<div class="empty-state">No builds found. Import a JSON file in Forge or try another search.</div>';
    } catch (error) { $('workshopStatus').textContent = error.message; }
}

async function openBuild(id) {
    try {
        const result = await api(`/api/inventions/${id}`);
        setForgeDocument(result.invention.document, result.invention.title, result.invention);
        toast('Build opened in Forge.');
    } catch (error) { toast(error.message, true); }
}

async function loadCourier() {
    if (!state.user) return;
    try {
        const [builds, orders] = await Promise.all([
            api('/api/inventions?mine=1&limit=60'),
            api('/api/courier/orders')
        ]);
        const select = $('courierInvention');
        const previous = select.value;
        select.replaceChildren();
        const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = 'Choose one of your builds'; select.append(placeholder);
        for (const build of builds.inventions) {
            const option = document.createElement('option'); option.value = build.id; option.textContent = build.title; select.append(option);
        }
        if (previous) select.value = previous;
        $('courierOrders').replaceChildren();
        if (!orders.orders.length) $('courierOrders').innerHTML = '<div class="empty-state">No courier packages yet.</div>';
        for (const order of orders.orders) {
            const row = document.createElement('div'); row.className = 'order-row';
            const info = document.createElement('div');
            const title = document.createElement('b'); title.textContent = order.title;
            const detail = document.createElement('small'); detail.textContent = `To ${order.recipient_name} · ${new Date(order.created_at).toLocaleString()}`;
            info.append(title, detail);
            const status = document.createElement('span'); status.className = `order-status${order.status === 'claimed' ? ' claimed' : ''}`; status.textContent = order.status;
            row.append(info, status); $('courierOrders').append(row);
        }
    } catch (error) { toast(error.message, true); }
}

async function createCourier() {
    const inventionId = $('courierInvention').value;
    const recipient = $('courierRecipient').value.trim();
    if (!inventionId) return toast('Choose one of your builds first.', true);
    if (recipient.length < 2) return toast('Enter the recipient’s full in-game name.', true);
    try {
        const result = await api('/api/courier/orders', { method: 'POST', body: JSON.stringify({ inventionId, recipient }) });
        state.courierPin = result.pin;
        $('courierPin').textContent = result.pin;
        $('courierOrderId').textContent = result.order.id;
        state.courierOrderId = result.order.id;
        $('courierPinCard').hidden = false;
        toast('Courier package created. Share the PIN privately.');
        loadCourier();
    } catch (error) { toast(error.message, true); }
}

async function claimCourier() {
    const orderId = $('claimOrderId').value.trim();
    const pin = $('claimPin').value.trim();
    const gameName = $('claimGameName').value.trim();
    if (!orderId || pin.length !== 4 || !gameName) return toast('Enter the package ID, four-digit PIN and exact in-game name.', true);
    try {
        const result = await api('/api/courier/claim', { method: 'POST', body: JSON.stringify({ orderId, pin, gameName }) });
        setForgeDocument(result.document, result.title, { visibility: 'private' });
        toast('Package claimed in HamburburBox and opened in Forge. This does not confirm an in-game spawn.');
        $('claimPin').value = '';
        loadCourier();
    } catch (error) { toast(error.message, true); }
}

function appendChat(role, text) {
    const row = document.createElement('div'); row.className = `chat-message ${role}`;
    const avatar = document.createElement('span'); avatar.className = 'chat-avatar'; avatar.textContent = role === 'assistant' ? 'HB' : state.user.username.slice(0, 1).toUpperCase();
    const body = document.createElement('div');
    const name = document.createElement('b'); name.textContent = role === 'assistant' ? 'HamburburBox Helper' : state.user.username;
    const paragraph = document.createElement('p'); paragraph.textContent = text;
    body.append(name, paragraph); row.append(avatar, body); $('chatMessages').append(row); $('chatMessages').scrollTop = $('chatMessages').scrollHeight;
}

async function sendChat(event) {
    event.preventDefault();
    const input = $('chatInput');
    const message = input.value.trim();
    if (!message) return;
    appendChat('user', message); input.value = '';
    state.chatHistory.push({ role: 'user', content: message });
    try {
        const result = await api('/api/chat', { method: 'POST', body: JSON.stringify({ message, history: state.chatHistory.slice(-8) }) });
        appendChat('assistant', result.reply);
        state.chatHistory.push({ role: 'assistant', content: result.reply });
        $('helperMode').textContent = result.model;
    } catch (error) { appendChat('assistant', `I hit an error: ${error.message}`); }
}

async function generateDiscordCode() {
    try {
        const result = await api('/api/me/discord-code', { method: 'POST', body: '{}' });
        $('discordCode').textContent = result.code;
        $('discordCodeBox').hidden = false;
        toast('Discord link code generated. It expires in five minutes.');
    } catch (error) { toast(error.message, true); }
}

$('authForm').addEventListener('submit', async event => {
    event.preventDefault();
    $('authError').textContent = '';
    const payload = { username: $('authUsername').value.trim(), password: $('authPassword').value };
    try {
        const result = await api(state.authMode === 'login' ? '/api/login' : '/api/register', { method: 'POST', body: JSON.stringify(payload) });
        $('authPassword').value = '';
        showApp(result.user);
    } catch (error) { $('authError').textContent = error.message; }
});
$('loginTab').onclick = () => setAuthMode('login');
$('registerTab').onclick = () => setAuthMode('register');
$('logoutButton').onclick = async () => { try { await api('/api/logout', { method: 'POST', body: '{}' }); showAuth(); } catch (error) { toast(error.message, true); } };
document.querySelectorAll('.nav-tab').forEach(button => button.onclick = () => switchTab(button.dataset.tab));
document.querySelectorAll('[data-go]').forEach(button => button.onclick = () => switchTab(button.dataset.go));
$('importForgeButton').onclick = () => $('forgeFile').click();
$('forgeFile').onchange = event => loadFile(event.target.files?.[0]);
$('forgeJson').addEventListener('input', () => { clearTimeout(window.forgeTimer); window.forgeTimer = setTimeout(updatePreview, 450); });
$('validateForgeButton').onclick = () => { if (updatePreview()) toast('JSON and item root look valid.'); else toast($('forgeValidation').textContent, true); };
$('formatJsonButton').onclick = () => { try { $('forgeJson').value = JSON.stringify(JSON.parse($('forgeJson').value), null, 2); updatePreview(); } catch (error) { toast(error.message, true); } };
$('saveForgeButton').onclick = saveForge;
$('newForgeButton').onclick = () => { state.buildId = null; $('forgeFile').value = ''; $('forgeJson').value = ''; $('forgeTitle').value = 'Untitled invention'; $('forgeDescription').value = ''; $('forgeTags').value = ''; $('forgeVisibility').value = 'private'; $('forgeValidation').textContent = 'No file loaded'; $('forgeValidation').className = 'validation muted'; $('sceneCount').textContent = 'No item loaded'; $('hierarchyCount').textContent = '0 items'; $('hierarchyTree').textContent = 'Nothing selected'; state.preview?.destroy(); state.preview = createPreview($('sceneViewport')); };
$('frameSceneButton').onclick = () => state.preview?.reset();
$('resetSceneButton').onclick = () => state.preview?.reset();
$('refreshWorkshopButton').onclick = loadWorkshop;
$('discoverTab').onclick = () => { state.workshopMode = 'discover'; $('discoverTab').classList.add('active'); $('myWorkshopTab').classList.remove('active'); loadWorkshop(); };
$('myWorkshopTab').onclick = () => { state.workshopMode = 'mine'; $('myWorkshopTab').classList.add('active'); $('discoverTab').classList.remove('active'); loadWorkshop(); };
let searchTimer;
$('workshopSearch').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadWorkshop, 300); });
$('workshopSearch').addEventListener('keydown', event => { if (event.key === 'Enter') loadWorkshop(); });
$('createCourierButton').onclick = createCourier;
$('claimCourierButton').onclick = claimCourier;
$('refreshCourierButton').onclick = loadCourier;
$('copyCourierPin').onclick = async () => { if (!state.courierPin) return; await navigator.clipboard.writeText(state.courierPin); toast('PIN copied.'); };
$('copyCourierOrderId').onclick = async () => { if (!state.courierOrderId) return; await navigator.clipboard.writeText(state.courierOrderId); toast('Package ID copied.'); };
$('chatForm').addEventListener('submit', sendChat);
$('generateDiscordCode').onclick = generateDiscordCode;

state.preview = createPreview($('sceneViewport'));
refreshHealth();
setInterval(refreshHealth, 12000);
api('/api/me').then(result => { if (result.user) showApp(result.user); else showAuth(); }).catch(() => showAuth());

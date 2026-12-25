import { createPreview, inspectDocument } from './scene.js';
import { createForgeEditor } from './forge.js';

const $ = id => document.getElementById(id);
const state = { user: null, authMode: 'login', tab: 'forge', buildId: null, document: null, preview: null, forgeEditor: null, workshopMode: 'discover', chatHistory: [], courierPin: '' };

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
        const raw = $('forgeJson').value.trim();
        const document = raw ? JSON.parse(raw) : {};
        if (!document || typeof document !== 'object' || Array.isArray(document)) throw new Error('The JSON root must be an object.');
        state.document = document;
        const entries = state.preview?.render(document) || inspectDocument(document);
        state.forgeEditor?.render(document);
        const hasRoot = !!getRoot(document);
        $('forgeValidation').textContent = hasRoot ? 'Valid invention structure' : 'Choose an item to set the root';
        $('forgeValidation').className = hasRoot ? 'validation valid' : 'validation muted';
        $('forgeSize').textContent = `${(new TextEncoder().encode($('forgeJson').value).length / 1024).toFixed(1)} KB`;
        $('sceneCount').textContent = entries.length ? `${entries.length} parts in scene` : 'Empty scene';
        return hasRoot ? document : null;
    } catch (error) {
        $('forgeValidation').textContent = error instanceof SyntaxError ? `Invalid JSON: ${error.message}` : error.message;
        $('forgeValidation').className = 'validation invalid';
        $('sceneCount').textContent = 'Invalid file';
        $('hierarchyCount').textContent = '—';
        $('hierarchyTree').textContent = 'The hierarchy could not be read.';
        state.document = null;
        state.preview?.render({});
        state.forgeEditor?.render({});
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
        const result = await api('/api/courier/deliveries');
        const host = $('courierOrders');
        host.replaceChildren();
        if (!result.deliveries.length) {
            host.innerHTML = '<div class="empty-state">No deliveries sent yet.</div>';
            return;
        }
        for (const delivery of result.deliveries) {
            const row = document.createElement('div');
            row.className = 'order-row';
            const info = document.createElement('div');
            const title = document.createElement('b');
            title.textContent = delivery.file_name;
            const detail = document.createElement('small');
            detail.textContent = `To ${delivery.recipient_name} · room ${delivery.target_room} · return ${delivery.return_room}`;
            const stage = document.createElement('small');
            stage.textContent = delivery.stage || delivery.status;
            info.append(title, detail, stage);
            const status = document.createElement('span');
            status.className = `order-status${delivery.status === 'spawned' || delivery.status === 'completed' ? ' claimed' : ''}`;
            status.textContent = delivery.status;
            row.append(info, status);
            host.append(row);
        }
    } catch (error) { toast(error.message, true); }
}

async function createCourier() {
    const file = $('courierFile').files?.[0];
    const recipient = $('courierRecipient').value.trim();
    const roomCode = $('courierRoom').value.trim();
    if (!file) return toast('Choose an invention .json file first.', true);
    if (!file.name.toLowerCase().endsWith('.json')) return toast('Courier only accepts .json files.', true);
    if (file.size === 0 || file.size > 5 * 1024 * 1024) return toast('The JSON file must be between 1 byte and 5 MiB.', true);
    if (recipient.length < 2) return toast('Enter the recipient’s exact in-game name.', true);
    if (!roomCode) return toast('Enter the target room code.', true);
    if (!$('courierConsent').checked) return toast('Confirm the recipient has agreed to the delivery.', true);

    const data = new FormData();
    data.append('invention', file);
    data.append('recipient', recipient);
    data.append('roomCode', roomCode);
    data.append('returnRoom', 'BURGERBOT');
    data.append('confirmed', '1');
    const button = $('createCourierButton');
    button.disabled = true;
    try {
        const result = await api('/api/courier/deliveries', { method: 'POST', body: data });
        $('courierDeliveryStatus').hidden = false;
        $('courierDeliveryStatus').textContent = `Request ${result.delivery.id} is queued. It is waiting for a connected in-game courier client.`;
        $('courierFile').value = '';
        toast('Delivery request queued.');
        loadCourier();
    } catch (error) { toast(error.message, true); }
    finally { button.disabled = false; }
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
$('downloadForgeButton').onclick = () => {
    try {
        const invention = parseForge();
        const blob = new Blob([JSON.stringify(invention, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = window.document.createElement('a');
        link.href = url;
        link.download = ($('forgeTitle').value.trim() || 'invention').replace(/[^A-Za-z0-9_-]+/g, '_') + '.json';
        link.click();
        URL.revokeObjectURL(url);
    } catch (error) { toast(error.message, true); }
};
$('newForgeButton').onclick = () => { state.buildId = null; $('forgeFile').value = ''; $('forgeJson').value = '{}'; $('forgeTitle').value = 'Untitled invention'; $('forgeDescription').value = ''; $('forgeTags').value = ''; $('forgeVisibility').value = 'private'; updatePreview(); toast('New build started. Choose an item and set the root.'); };
$('frameSceneButton').onclick = () => state.preview?.frameAll?.();
$('resetSceneButton').onclick = () => state.preview?.reset();
$('refreshWorkshopButton').onclick = loadWorkshop;
$('discoverTab').onclick = () => { state.workshopMode = 'discover'; $('discoverTab').classList.add('active'); $('myWorkshopTab').classList.remove('active'); loadWorkshop(); };
$('myWorkshopTab').onclick = () => { state.workshopMode = 'mine'; $('myWorkshopTab').classList.add('active'); $('discoverTab').classList.remove('active'); loadWorkshop(); };
let searchTimer;
$('workshopSearch').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadWorkshop, 300); });
$('workshopSearch').addEventListener('keydown', event => { if (event.key === 'Enter') loadWorkshop(); });
$('createCourierButton').onclick = createCourier;
$('refreshCourierButton').onclick = loadCourier;
$('chatForm').addEventListener('submit', sendChat);
$('generateDiscordCode').onclick = generateDiscordCode;

state.preview = createPreview($('sceneViewport'));
state.forgeEditor = createForgeEditor({
    preview: state.preview,
    onChange: (document, refresh) => {
        $('forgeJson').value = JSON.stringify(document, null, 2);
        state.document = document;
        $('forgeSize').textContent = `${(new TextEncoder().encode($('forgeJson').value).length / 1024).toFixed(1)} KB`;
        if (refresh) updatePreview();
    }
});
state.forgeEditor.render({});
refreshHealth();
setInterval(refreshHealth, 12000);
api('/api/me').then(result => { if (result.user) showApp(result.user); else showAuth(); }).catch(() => showAuth());

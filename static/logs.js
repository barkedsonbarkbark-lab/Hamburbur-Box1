const $ = id => document.getElementById(id);
let source = null;
let paused = false;
let lastId = 0;
let count = 0;
let levelFilter = 'ALL';
const entries = [];

function setStatus(text, state = 'online') {
    $('streamStatus').className = `status-pill ${state}`;
    $('streamStatus').innerHTML = `<i></i> ${text}`;
}

function addEntry(entry) {
    if (!entry || entries.some(x => x.id === entry.id)) return;
    entries.push(entry);
    lastId = Math.max(lastId, Number(entry.id) || 0);
    count++;
    $('logCount').textContent = `${count} events`;
    if (levelFilter === 'ALL' || levelFilter === entry.level) renderEntry(entry);
    if ($('autoScroll').checked) $('logConsole').scrollTop = $('logConsole').scrollHeight;
}

function renderEntry(entry) {
    const row = document.createElement('div');
    row.className = 'log-line';
    row.dataset.level = entry.level;
    const time = document.createElement('span'); time.className = 'log-time'; time.textContent = entry.created_at;
    const level = document.createElement('span'); level.className = `log-level ${entry.level}`; level.textContent = entry.level;
    const source = document.createElement('span'); source.className = 'log-source'; source.textContent = entry.source;
    const message = document.createElement('span'); message.className = 'log-message'; message.textContent = entry.message;
    row.append(time, level, source, message);
    $('logConsole').append(row);
}

function rerender() {
    $('logConsole').replaceChildren();
    const filtered = levelFilter === 'ALL' ? entries : entries.filter(x => x.level === levelFilter);
    if (!filtered.length) {
        const empty = document.createElement('div'); empty.className = 'log-wait'; empty.textContent = 'No events match this filter.'; $('logConsole').append(empty);
    } else filtered.forEach(renderEntry);
}

async function loadInitial() {
    try {
        const response = await fetch('/api/logs?limit=250', { credentials: 'same-origin' });
        if (response.status === 401) { window.location.href = '/'; return; }
        if (!response.ok) throw new Error('Could not load log history');
        const payload = await response.json();
        $('logConsole').replaceChildren();
        (payload.logs || []).forEach(addEntry);
        if (!entries.length) {
            const empty = document.createElement('div'); empty.className = 'log-wait'; empty.textContent = 'No events yet. Start the server or use the app to create events.'; $('logConsole').append(empty);
        }
        connectStream();
    } catch (error) {
        setStatus(error.message, 'offline');
    }
}

function connectStream() {
    if (paused) return;
    if (source) source.close();
    source = new EventSource(`/api/logs/stream?after=${lastId}`);
    source.addEventListener('open', () => setStatus('Live stream connected', 'online'));
    source.addEventListener('log', event => {
        try { addEntry(JSON.parse(event.data)); } catch (_) {}
    });
    source.addEventListener('error', () => setStatus('Reconnecting…', 'offline'));
}

$('pauseLogs').onclick = () => {
    paused = !paused;
    $('pauseLogs').textContent = paused ? 'Resume stream' : 'Pause stream';
    if (paused) {
        source?.close(); source = null; setStatus('Stream paused', 'offline');
    } else connectStream();
};
$('clearLogs').onclick = () => { count = 0; entries.splice(0, entries.length); $('logCount').textContent = '0 events'; $('logConsole').innerHTML = '<div class="log-wait">View cleared. New events will appear here.</div>'; };
$('downloadLogs').onclick = () => {
    const text = entries.map(x => `${x.created_at} [${x.level}] [${x.source}] ${x.message}`).join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'hamburburbox-logs.txt'; anchor.click(); URL.revokeObjectURL(url);
};
document.querySelectorAll('.filter-chip').forEach(button => button.onclick = () => {
    document.querySelectorAll('.filter-chip').forEach(x => x.classList.remove('active'));
    button.classList.add('active'); levelFilter = button.dataset.level; rerender();
});
loadInitial();

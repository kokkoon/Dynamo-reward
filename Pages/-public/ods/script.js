// ============================================================
// ODS - CUSTOMER ORDER DISPLAY / SIGNAGE SYSTEM
// ============================================================

window.odsLocalOrdersCache = [];
window.odsPreviousStatusMap = new Map();   // orderNo -> previous status
window.odsJustReadyExpiryMap = new Map();  // orderNo -> expiry timestamp (ms)
window.odsInitialBootDone = false;

const ODS_READY_HIGHLIGHT_MS = 15000; // Highlight newly ready orders for 15 seconds

const ODS_STATUS_GROUPS = {
    PREPARING: ['new', 'in prep', 'preparing'],
    READY: ['ready'],
    COMPLETED: ['closed', 'collected', 'served', 'cancelled']
};

function normalizeStatus(status) {
    return String(status || '').trim().toLowerCase();
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// ============================================================
// 1. NATIVE BRIDGE RELOAD CONTROLLER
// ============================================================
window.triggerOdsPageReload = function () {
    console.log("🔄 [ODS] Initiating reloadPage bridge sequence...");
    const btn = document.getElementById('btn-ods-reload');
    if (btn) btn.classList.add('reloading');

    if (window.posLauncher && typeof window.posLauncher.reloadPage === 'function') {
        window.posLauncher.reloadPage();
        return;
    }
    if (window.androidKiosk && typeof window.androidKiosk.reloadPage === 'function') {
        window.androidKiosk.reloadPage();
        return;
    }
    window.location.reload(true);
};

// ============================================================
// 2. COLLECTION CHIME AUDIO (Web Audio API)
// ============================================================
let odsAudioCtx = null;

function getOdsAudioContext() {
    if (!odsAudioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) {
            odsAudioCtx = new AudioContext();
        }
    }
    if (odsAudioCtx && odsAudioCtx.state === 'suspended') {
        odsAudioCtx.resume();
    }
    return odsAudioCtx;
}

document.addEventListener('click', function unlockOdsAudio() {
    getOdsAudioContext();
    document.removeEventListener('click', unlockOdsAudio);
}, { once: true });

function playOrderReadyChime() {
    const isMuted = localStorage.getItem('ods_ready_sound') === 'false';
    if (isMuted) return;

    try {
        const ctx = getOdsAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();

        // Pleasant 3-note ascending customer call chime (C5 -> E5 -> G5)
        const notes = [
            { freq: 523.25, start: 0.00, duration: 0.16 }, // C5
            { freq: 659.25, start: 0.16, duration: 0.16 }, // E5
            { freq: 783.99, start: 0.32, duration: 0.32 }  // G5
        ];

        notes.forEach(note => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(note.freq, ctx.currentTime + note.start);

            gain.gain.setValueAtTime(0.001, ctx.currentTime + note.start);
            gain.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + note.start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + note.start + note.duration);

            osc.connect(gain);
            gain.connect(ctx.destination);

            osc.start(ctx.currentTime + note.start);
            osc.stop(ctx.currentTime + note.start + note.duration);
        });

        console.log("🔔 [ODS Sound] Collection chime played.");
    } catch (err) {
        console.warn("Could not play ODS chime:", err);
    }
}

function updateOdsSoundButtonUI() {
    const btn = document.getElementById('btn-toggle-ods-sound');
    const icon = document.getElementById('ods-sound-icon');
    if (!btn || !icon) return;

    const isMuted = localStorage.getItem('ods_ready_sound') === 'false';
    if (isMuted) {
        icon.textContent = 'volume_off';
        btn.classList.add('muted');
        btn.setAttribute('title', 'Ready Chime: OFF (Click to Enable)');
    } else {
        icon.textContent = 'volume_up';
        btn.classList.remove('muted');
        btn.setAttribute('title', 'Ready Chime: ON (Click to Mute)');
    }
}

function initOdsSoundToggle() {
    updateOdsSoundButtonUI();

    $(document).off('click', '#btn-toggle-ods-sound').on('click', '#btn-toggle-ods-sound', function (e) {
        e.preventDefault();
        e.stopPropagation();

        const ctx = getOdsAudioContext();
        if (ctx && ctx.state === 'suspended') ctx.resume();

        const currentMuted = localStorage.getItem('ods_ready_sound') === 'false';
        const newMuted = !currentMuted;
        localStorage.setItem('ods_ready_sound', newMuted ? 'false' : 'true');

        updateOdsSoundButtonUI();
        if (!newMuted) playOrderReadyChime();
    });
}

// ============================================================
// 3. BRANCH TIMEZONE HEADER CLOCK
// ============================================================
function getBranchTimezone() {
    const companyTz = window.form?.data?.paymentDetails?.company?.[0]?.timezone;
    const rootTz = window.form?.data?.paymentDetails?.timezone || window.form?.data?.timezone;
    return (companyTz || rootTz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Singapore').trim();
}

function startOdsHeaderClock() {
    function updateClock() {
        const tz = getBranchTimezone();
        const now = new Date();

        try {
            const timeStr = now.toLocaleTimeString('en-GB', {
                timeZone: tz,
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            });

            const dateStr = now.toLocaleDateString('en-GB', {
                timeZone: tz,
                day: '2-digit',
                month: 'short',
                year: 'numeric'
            });

            const timeEl = document.getElementById('header-time');
            const dateEl = document.querySelector('#header-datetime .date');

            if (timeEl && timeEl.textContent !== timeStr) timeEl.textContent = timeStr;
            if (dateEl && dateEl.textContent !== dateStr) dateEl.textContent = dateStr;
        } catch (err) {
            console.warn('⚠️ Invalid timezone string:', tz, err);
        }
    }

    updateClock();
    if (window._odsHeaderClockTimer) clearInterval(window._odsHeaderClockTimer);
    window._odsHeaderClockTimer = setInterval(updateClock, 1000);
}

// ============================================================
// 4. FETCH & SYNC ORDERS
// ============================================================
function refreshOrderDisplay() {
    console.log("🔄 [ODS] Fetching latest order statuses...");
    const timestamp = Date.now();

    fetch(`${form.data.host}/endpoint/orders?_t=${timestamp}&branch=${form.data.branch}`, {
        method: "GET",
        headers: {
            "Content-Type": "application/json",
            "tenant": "dynamo",
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Pragma": "no-cache"
        },
        cache: "no-store"
    })
    .then(response => {
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        return response.json();
    })
    .then(result => {
        const incomingOrders = result.data || result || [];
        processAndRenderOrders(incomingOrders);
    })
    .catch(error => {
        console.error('❌ [ODS] Refresh Error:', error);
    });
}

function processAndRenderOrders(orders) {
    window.odsLocalOrdersCache = orders || [];
    const now = Date.now();
    let newlyReadyCount = 0;

    window.odsLocalOrdersCache.forEach(order => {
        const orderNoStr = String(order.orderNo);
        const currentNorm = normalizeStatus(order.status);
        const prevNorm = window.odsPreviousStatusMap.get(orderNoStr);

        // Detect transition into "Ready" after initial page boot
        if (window.odsInitialBootDone && ODS_STATUS_GROUPS.READY.includes(currentNorm)) {
            if (prevNorm && !ODS_STATUS_GROUPS.READY.includes(prevNorm)) {
                newlyReadyCount++;
                window.odsJustReadyExpiryMap.set(orderNoStr, now + ODS_READY_HIGHLIGHT_MS);
            } else if (!prevNorm) {
                // Brand new order arrived directly in Ready state
                newlyReadyCount++;
                window.odsJustReadyExpiryMap.set(orderNoStr, now + ODS_READY_HIGHLIGHT_MS);
            }
        }

        // Clean up expired highlight timers
        const expiry = window.odsJustReadyExpiryMap.get(orderNoStr);
        if (expiry && now >= expiry) {
            window.odsJustReadyExpiryMap.delete(orderNoStr);
        }

        window.odsPreviousStatusMap.set(orderNoStr, currentNorm);
    });

    renderODS(window.odsLocalOrdersCache);

    if (!window.odsInitialBootDone) {
        window.odsInitialBootDone = true;
        console.log("🚀 [ODS] Initial boot complete. Tracking", window.odsLocalOrdersCache.length, "orders.");
    } else if (newlyReadyCount > 0) {
        console.log(`🎉 [ODS] ${newlyReadyCount} order(s) moved to READY!`);
        playOrderReadyChime();

        // Schedule a clean re-render right after the highlight window expires
        setTimeout(() => {
            renderODS(window.odsLocalOrdersCache);
        }, ODS_READY_HIGHLIGHT_MS + 200);
    }
}

// ============================================================
// 5. RENDER TWO-COLUMN ORDER SIGNAGE
// ============================================================
window.renderODS = function (orders) {
    const preparingGrid = $('#preparing-orders-grid');
    const readyGrid = $('#ready-orders-grid');

    if (!preparingGrid.length || !readyGrid.length) return;

    const now = Date.now();

    const preparingOrders = (orders || [])
        .filter(o => ODS_STATUS_GROUPS.PREPARING.includes(normalizeStatus(o.status)))
        .sort((a, b) => new Date(a.createdTime) - new Date(b.createdTime));

    const readyOrders = (orders || [])
        .filter(o => ODS_STATUS_GROUPS.READY.includes(normalizeStatus(o.status)))
        // Most recently updated/ready orders appear at the top of the Ready column
        .sort((a, b) => new Date(b.updatedTime || b.createdTime) - new Date(a.updatedTime || a.createdTime));

    $('#preparing-count').text(preparingOrders.length);
    $('#ready-count').text(readyOrders.length);

    preparingGrid.empty();
    readyGrid.empty();

    // Render Preparing Column
    if (preparingOrders.length === 0) {
        preparingGrid.append(`
            <div class="ods-empty-state">
                <span class="material-icons">hourglass_empty</span>
                <p>No orders currently in preparation</p>
            </div>
        `);
    } else {
        preparingOrders.forEach(order => {
            const tableLabel = order.tableNo || order.rable;
            const tableHtml = tableLabel && String(tableLabel).toUpperCase() !== 'N/A'
                ? `<div class="ods-table-pill">Table ${escapeHtml(tableLabel)}</div>`
                : '';

            preparingGrid.append(`
                <div class="ods-order-card status-preparing" data-order-no="${escapeHtml(order.orderNo)}">
                    <div class="ods-order-no">${escapeHtml(order.orderNo)}</div>
                    ${tableHtml}
                </div>
            `);
        });
    }

    // Render Ready Column
    if (readyOrders.length === 0) {
        readyGrid.append(`
            <div class="ods-empty-state">
                <span class="material-icons">takeout_dining</span>
                <p>No orders waiting for collection</p>
            </div>
        `);
    } else {
        readyOrders.forEach(order => {
            const orderNoStr = String(order.orderNo);
            const expiry = window.odsJustReadyExpiryMap.get(orderNoStr);
            const isJustReady = expiry && now < expiry;

            const tableLabel = order.tableNo || order.rable;
            const tableHtml = tableLabel && String(tableLabel).toUpperCase() !== 'N/A'
                ? `<div class="ods-table-pill">Table ${escapeHtml(tableLabel)}</div>`
                : '';

            readyGrid.append(`
                <div class="ods-order-card status-ready ${isJustReady ? 'just-ready' : ''}" data-order-no="${escapeHtml(order.orderNo)}">
                    <div class="ods-order-no">${escapeHtml(order.orderNo)}</div>
                    ${tableHtml}
                </div>
            `);
        });
    }
};

// ============================================================
// 6. BOOT & SOCKET.IO REAL-TIME LISTENER
// ============================================================
$(document).ready(function () {
    initOdsSoundToggle();
    startOdsHeaderClock();

    $(document).off('click', '#btn-ods-reload').on('click', '#btn-ods-reload', function (e) {
        e.preventDefault();
        e.stopPropagation();
        window.triggerOdsPageReload();
    });

    // Socket.IO connection (matches KDS transport & debounce pattern)
    const socket = io(window.location.origin, {
        transports: ["websocket"],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        timeout: 20000
    });

    socket.on("connect", () => console.log("✅ [ODS Socket] Connected:", socket.id));
    socket.on("disconnect", (reason) => console.log("⚠️ [ODS Socket] Disconnected:", reason));
    socket.on("reconnect", () => {
        console.log("🔄 [ODS Socket] Reconnected, syncing board...");
        refreshOrderDisplay();
    });

    let refreshTimeout = null;
    socket.on("order_update", (msg) => {
        console.log("⚡ [ODS Socket] order_update received:", msg);
        if (refreshTimeout) clearTimeout(refreshTimeout);
        refreshTimeout = setTimeout(() => {
            refreshOrderDisplay();
        }, 350);
    });

    // Periodic Background Sync Timer (every 30 seconds)
    const ODS_POLL_INTERVAL_MS = 30000;
    setInterval(function () {
        if (!document.hidden) {
            refreshOrderDisplay();
        }
    }, ODS_POLL_INTERVAL_MS);

    document.addEventListener("visibilitychange", function () {
        if (!document.hidden) {
            refreshOrderDisplay();
        }
    });

    // Initial Load Dispatch
    if (typeof form !== 'undefined' && form.data && form.data.orders && Array.isArray(form.data.orders.data)) {
        processAndRenderOrders(form.data.orders.data);
    } else {
        refreshOrderDisplay();
    }
});
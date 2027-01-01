// ============================================================
// KDS - STATION-BASED STATUS WORKFLOW & AUTO-PRINT WITH AUDIO
// ============================================================

window.kdsLocalOrdersCache = [];
window.kdsKnownOrderNos = new Set();
window.kdsInitialBootDone = false
window.kdsUnacknowledgedSet = new Set();

function updateNewOrderBanner() {
    const banner = $('#kds-new-banner');
    const bannerText = $('#kds-banner-text');
    const count = window.kdsUnacknowledgedSet.size;

    if (count > 0) {
        bannerText.text(`${count} NEW ORDER${count > 1 ? 'S' : ''} RECEIVED`);
        banner.addClass('active');
    } else {
        banner.removeClass('active');
    }
}

// ============================================================
// KDS NATIVE BRIDGE REFRESH CONTROLLER
// ============================================================
window.triggerKdsPageReload = function () {
    console.log("🔄 [KDS Console] Initiating reloadPage bridge sequence...");

    const btn = document.getElementById('btn-kds-reload');
    if (btn) btn.classList.add('reloading');

    // 1. Electron / Universal wrapper
    if (window.posLauncher && typeof window.posLauncher.reloadPage === 'function') {
        console.log("🖥️ [KDS] Triggered via window.posLauncher.reloadPage()");
        window.posLauncher.reloadPage();
        return;
    }

    // 2. Android Kiosk native bridge
    if (window.androidKiosk && typeof window.androidKiosk.reloadPage === 'function') {
        console.log("📱 [KDS] Triggered via window.androidKiosk.reloadPage()");
        window.androidKiosk.reloadPage();
        return;
    }

    // 3. Fallback standard browser hard-reload
    console.log("🌐 [KDS] No native bridge detected. Executing window.location.reload(true)");
    window.location.reload(true);
};

// ============================================================
// HARDWARE ALARM LIGHT CONTROLLER
// ============================================================
window.setKitchenAlarmLight = function (action) {
    const isTurnOn = action === "on";

    if (isTurnOn) {
        console.log("🚨 [Alarm Light] Turning ON red fast flash with buzzer");
        if (window.posLauncher && typeof window.posLauncher.setAlarmLight === "function") {
            window.posLauncher.setAlarmLight("red", "fast", true);
            return;
        }
        if (window.androidKiosk && typeof window.androidKiosk.setAlarmLight === "function") {
            window.androidKiosk.setAlarmLight("red", "fast", true);
            return;
        }
    } else {
        console.log("💡 [Alarm Light] Turning OFF");
        if (window.posLauncher && typeof window.posLauncher.setAlarmLight === "function") {
            window.posLauncher.setAlarmLight("off");
            return;
        }
        if (window.androidKiosk && typeof window.androidKiosk.setAlarmLight === "function") {
            window.androidKiosk.setAlarmLight("off");
            return;
        }
    }
};

// ============================================================
// 1. AUTO-PRINT CONTROLLER (Stored in localStorage)
// ============================================================
function isAutoPrintEnabled() {
    return localStorage.getItem('kds_auto_print_slip') === 'true';
}

function initAutoPrintToggle() {
    const chk = document.getElementById('chk-auto-print-slip');
    if (chk) {
        chk.checked = isAutoPrintEnabled();
        $(chk).off('change').on('change', function() {
            localStorage.setItem('kds_auto_print_slip', this.checked ? 'true' : 'false');
            console.log('🖨️ Auto-print on new order set to:', this.checked);
        });
    }
}

let printQueue = [];
let isPrintingQueue = false;

function queueKitchenSlipPrint(orderNo) {
    printQueue.push(orderNo);
    processNextPrintJob();
}

function processNextPrintJob() {
    if (isPrintingQueue || printQueue.length === 0) return;
    
    isPrintingQueue = true;
    const nextOrderNo = printQueue.shift();
    console.log("⚡ [Auto-Print Queue] Printing slip for Order:", nextOrderNo);
    
    try {
        window.printKitchenSlip(nextOrderNo);
    } catch(err) {
        console.error("Auto print error on order", nextOrderNo, err);
    }

    setTimeout(() => {
        isPrintingQueue = false;
        processNextPrintJob();
    }, 1000);
}

// ============================================================
// 2. SOUND ALERT & AUDIO CONTEXT (Web Audio API)
// ============================================================
let kdsAudioCtx = null;

function getAudioContext() {
    if (!kdsAudioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) {
            kdsAudioCtx = new AudioContext();
        }
    }
    if (kdsAudioCtx && kdsAudioCtx.state === 'suspended') {
        kdsAudioCtx.resume();
    }
    return kdsAudioCtx;
}

// Unlock audio context on the first user tap/click on the screen
document.addEventListener('click', function unlockAudio() {
    getAudioContext();
    document.removeEventListener('click', unlockAudio);
}, { once: true });

function playKitchenAlertSound() {
    const isMuted = localStorage.getItem('kds_alert_sound') === 'false';
    if (isMuted) return;

    try {
        const ctx = getAudioContext();
        if (!ctx) return;

        // Auto-resume if suspended by browser during quiet periods
        if (ctx.state === 'suspended') {
            ctx.resume();
        }

        // Two-tone chime: High pitch followed by higher chime
        const tones = [
            { freq: 880, start: 0, duration: 0.12 },       // A5
            { freq: 1174.66, start: 0.14, duration: 0.22 }  // D6
        ];

        tones.forEach(tone => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();

            osc.type = 'sine';
            osc.frequency.setValueAtTime(tone.freq, ctx.currentTime + tone.start);

            gain.gain.setValueAtTime(0.001, ctx.currentTime + tone.start);
            gain.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + tone.start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + tone.start + tone.duration);

            osc.connect(gain);
            gain.connect(ctx.destination);

            osc.start(ctx.currentTime + tone.start);
            osc.stop(ctx.currentTime + tone.start + tone.duration);
        });

        console.log("🔔 [KDS Sound] Alert chime played.");
    } catch (err) {
        console.warn("Could not play KDS chime:", err);
    }
}

function updateSoundButtonUI() {
    const btn = document.getElementById('btn-toggle-sound');
    const icon = document.getElementById('sound-icon');
    if (!btn || !icon) return;

    const isMuted = localStorage.getItem('kds_alert_sound') === 'false';
    if (isMuted) {
        icon.textContent = 'volume_off';
        btn.classList.add('muted');
        btn.setAttribute('title', 'Sound Alert: OFF (Click to Enable)');
    } else {
        icon.textContent = 'volume_up';
        btn.classList.remove('muted');
        btn.setAttribute('title', 'Sound Alert: ON (Click to Mute)');
    }
}

function initSoundToggle() {
    updateSoundButtonUI();

    $(document).off('click', '#btn-toggle-sound').on('click', '#btn-toggle-sound', function (e) {
        e.preventDefault();
        e.stopPropagation();

        const ctx = getAudioContext();
        if (ctx && ctx.state === 'suspended') {
            ctx.resume();
        }

        const currentMuted = localStorage.getItem('kds_alert_sound') === 'false';
        const newMuted = !currentMuted;
        localStorage.setItem('kds_alert_sound', newMuted ? 'false' : 'true');

        updateSoundButtonUI();
        console.log(`🔊 [KDS Audio] Sound alert is now: ${newMuted ? 'OFF (Muted)' : 'ON'}`);

        if (!newMuted) {
            playKitchenAlertSound();
        }
    });
}

// ============================================================
// 3. STATION CONFIGURATION
// ============================================================
const CURRENT_STATION = (form?.data?.stn || 'all').toLowerCase();

console.log('🎯 KDS Station:', CURRENT_STATION);

function getBranchTimezone() {
    const companyTz = window.form?.data?.paymentDetails?.company?.[0]?.timezone;
    const rootTz = window.form?.data?.paymentDetails?.timezone || window.form?.data?.timezone;
    return (companyTz || rootTz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Singapore').trim();
}

function startKdsHeaderClock() {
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
            const dateEl = document.querySelector('.header-datetime .date');

            if (timeEl && timeEl.textContent !== timeStr) {
                timeEl.textContent = timeStr;
            }
            if (dateEl && dateEl.textContent !== dateStr) {
                dateEl.textContent = dateStr;
            }
        } catch (err) {
            console.warn('⚠️ Invalid timezone string in company settings:', tz, err);
        }
    }

    // Run immediately on boot, then tick every second
    updateClock();
    if (window._kdsHeaderClockTimer) {
        clearInterval(window._kdsHeaderClockTimer);
    }
    window._kdsHeaderClockTimer = setInterval(updateClock, 1000);
}

const STATION_CONFIG = {
    KITCHEN_STATIONS: ['all', 'kitchen', 'grill', 'hot', 'cold', 'side', 'dessert', 'hot_kitchen', 'bar', 'drinks'],
    COUNTER_STATIONS: ['counter', 'cashier', 'front', 'pos'],
    
    isKitchen: function(stn) {
        return this.KITCHEN_STATIONS.includes(stn);
    },
    
    isCounter: function(stn) {
        return this.COUNTER_STATIONS.includes(stn);
    },
    
    getActiveStatuses: function(stn) {
        if (this.isCounter(stn)) {
            return ['New', 'In Prep', 'Preparing', 'Ready'];
        }
        return ['New', 'In Prep', 'Preparing'];
    },
    
    getPastStatuses: function(stn) {
        if (this.isCounter(stn)) {
            return ['Closed', 'Collected', 'Served'];
        }
        return ['Ready', 'Closed', 'Collected', 'Served'];
    }
};

const AGGREGATOR_STATIONS = ['all', 'kitchen', 'counter'];

function isAggregatorStation(stn) {
    return AGGREGATOR_STATIONS.includes((stn || '').toLowerCase());
}

const IS_KITCHEN = STATION_CONFIG.isKitchen(CURRENT_STATION);
const IS_COUNTER = STATION_CONFIG.isCounter(CURRENT_STATION);

function orderBelongsToStation(order, currentStn) {
    if (isAggregatorStation(currentStn)) return true;
    return (order.items || []).some(item => {
        const itemStn = (item.prepStation || "unassigned").toLowerCase();
        const hasMatchingSelection = (item.selections || []).some(s => 
            (s.prepStatus || "unassigned").toLowerCase() === currentStn
        );
        return itemStn === currentStn || hasMatchingSelection;
    });
}

// ============================================================
// 4. BLIND MENU FUNCTIONS
// ============================================================
const blindHandle = document.getElementById('blindHandle');
const blindPanel = document.getElementById('blindPanel');
const blindContainer = document.getElementById('blindMenuContainer');

let isOpen = false;
let isAnimating = false;

if (blindHandle && blindPanel) {
    blindHandle.addEventListener('click', function(e) {
        e.stopPropagation();
        if (isAnimating) return;
        isAnimating = true;
        isOpen = !isOpen;
        this.classList.toggle('open');
        blindPanel.classList.toggle('open');
        this.classList.add('pulling');
        setTimeout(() => {
            this.classList.remove('pulling');
            isAnimating = false;
        }, 400);
    });

    document.addEventListener('click', function(e) {
        if (!e.target.closest('.blind-menu-container') && isOpen) {
            closeBlind();
        }
    });

    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && isOpen) {
            closeBlind();
        }
    });

    function closeBlind() {
        if (isAnimating) return;
        isAnimating = true;
        isOpen = false;
        blindHandle.classList.remove('open');
        blindPanel.classList.remove('open');
        setTimeout(() => {
            isAnimating = false;
        }, 400);
    }
}

// ============================================================
// 5. THERMAL PRINTING - HARDWARE DISPATCH
// ============================================================
function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

window.printKitchenSlip = function(orderNo, opts) {
    opts = opts || {};
    console.log("🖨️ [KDS Print] Triggered for order:", orderNo);

    const order = window.kdsLocalOrdersCache.find(o => String(o.orderNo) === String(orderNo));
    if (!order) {
        console.error("❌ [KDS Print] Order not found in cache for orderNo:", orderNo);
        return;
    }

    window.activePrintOrderPayload = order;

    const currentStn = (form?.data?.stn || 'all').toUpperCase();
    const branchName = form?.data?.branch || form?.data?.paymentDetails?.name || 'KITCHEN';

    // 1. Populate Header Metadata
    $("#print_order_branch").text(branchName);
    $("#print_order_no").text(order.orderNo || "N/A");
    $("#print_order_table").text(order.tableNo || order.rable || "N/A");
    $("#print_order_station").text(currentStn);
    $("#print_order_date").text(
        new Date(order.createdTime || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );

    // 2. Populate Line Items (Tables with tickbox & notes)
    const printItemsList = $("#print_items_container").empty();
    const isAggregator = isAggregatorStation(form?.data?.stn);
    const activeStation = (form?.data?.stn || 'all').toLowerCase();

    if (order.items && Array.isArray(order.items)) {
        order.items.forEach(function (item) {
            const itemStn = (item.prepStation || "unassigned").toLowerCase();
            const hasMatchingSelection = (item.selections || []).some(s => 
                (s.prepStatus || "unassigned").toLowerCase() === activeStation
            );

            if (!isAggregator && itemStn !== activeStation && !hasMatchingSelection) {
                return;
            }

            let selectionsHtml = "";
            if (item.selections && item.selections.length > 0) {
                const visibleSelections = item.selections.filter(s => 
                    isAggregator || (s.prepStatus || "unassigned").toLowerCase() === activeStation
                );

                if (visibleSelections.length > 0) {
                    selectionsHtml = 
                        '<tr class="mod"><td colspan="2" style="font-size:9pt;padding-left:3mm;padding-bottom:2px;font-weight:700;line-height:1.2;">' +
                        visibleSelections.map(function (s) {
                            return '• ' + escapeHtml(s.name);
                        }).join("<br>") +
                        '</td></tr>';
                }
            }

            let notesHtml = "";
            if (item.notes && String(item.notes).trim() !== "") {
                notesHtml = 
                    '<tr class="note"><td colspan="2" style="font-size:9pt;padding-left:3mm;padding-bottom:2px;font-weight:800;color:#000;">' +
                    '*** NOTE: ' + escapeHtml(item.notes.trim()) + ' ***' +
                    '</td></tr>';
            }

            const qty = item.qty || item.quantity || 1;

            printItemsList.append(
                '<table class="gz-lines" style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 3px 0;">' +
                    '<tr>' +
                        '<td style="padding:1px 0;vertical-align:top;word-wrap:break-word;font-size:10pt;font-weight:700;line-height:1.2;">' +
                            qty + 'x ' + escapeHtml(item.name) +
                        '</td>' +
                        '<td style="width:20px;text-align:right;vertical-align:top;padding-top:1px;">' +
                            '<span style="display:inline-block;width:12px;height:12px;border:1.5px solid #000;border-radius:2px;box-sizing:border-box;"></span>' +
                        '</td>' +
                    '</tr>' +
                    selectionsHtml +
                    notesHtml +
                '</table>'
            );
        });
    }

    console.log("📄 [KDS Print] Canvas populated. Launching hardware print...");
    printReceiptViaIframe(opts);
};

function printReceiptViaIframe(opts) {
    opts = opts || {};
    const $canvas = $("#gz_thermal_print_canvas");
    if (!$canvas.length) {
        console.error("Print error: #gz_thermal_print_canvas not found.");
        return null;
    }

    const ticketHtml = $canvas.html();

    let iframe = document.getElementById("kiosk-thermal-print-frame");
    if (iframe) iframe.remove();

    iframe = document.createElement("iframe");
    iframe.id = "kiosk-thermal-print-frame";
    iframe.setAttribute("name", "kiosk-thermal-print-frame");
    iframe.style.cssText = [
        "position:fixed",
        "left:0",
        "top:0",
        "width:80mm",
        "height:1px",
        "border:0",
        "opacity:0",
        "pointer-events:none",
        "z-index:-1"
    ].join(";");
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow.document;
    doc.open();
    doc.write(
        '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Kitchen Slip</title><style>' +
        getThermalIframeCss() +
        "</style></head><body>" +
        '<div id="ticket">' +
        ticketHtml +
        "</div>" +
        "</body></html>"
    );
    doc.close();

    const finish = function () {
        if (typeof opts.onIframeReady === "function") {
            opts.onIframeReady(iframe, doc);
        }

        if (opts.dryRun) return;

        const htmlContent = doc.documentElement.outerHTML;

        const electronPrint =
            window.posLauncher &&
            typeof window.posLauncher.silentPrint === "function"
                ? window.posLauncher.silentPrint
                : null;

        const androidPrint =
            window.androidKiosk &&
            typeof window.androidKiosk.silentPrint === "function"
                ? window.androidKiosk.silentPrint
                : null;

        if (electronPrint) {
            console.log("🖥️ [KDS Print] Sending to Electron silentPrint...");
            electronPrint(htmlContent);
        } else if (androidPrint) {
            console.log("📱 [KDS Print] Sending to Android silentPrint...");
            androidPrint(htmlContent);
        } else {
            console.log("🌐 [KDS Print] Falling back to standard browser print...");
            try {
                const win = iframe.contentWindow;
                win.focus();
                win.print();
            } catch (err) {
                console.error("Browser print failed:", err);
            } finally {
                if (!opts.keepIframe) {
                    setTimeout(function () {
                        if (iframe && iframe.parentNode) iframe.remove();
                    }, 1500);
                }
            }
        }

        if ((electronPrint || androidPrint) && !opts.keepIframe) {
            setTimeout(function () {
                if (iframe && iframe.parentNode) iframe.remove();
            }, 1500);
        }
    };

    if (doc.readyState === "complete") {
        setTimeout(finish, 120);
    } else {
        iframe.onload = function () {
            setTimeout(finish, 120);
        };
    }

    return iframe;
}

function getThermalIframeCss() {
    return `
@page {
  size: 80mm auto;
  margin: 0;
}
* {
  box-sizing: border-box;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}
html, body {
  width: 80mm;
  max-width: 80mm;
  margin: 0;
  padding: 0;
  background: #fff;
  color: #000;
  font-family: Arial, Helvetica, sans-serif;
  text-align: left;
}
#ticket {
  width: 72mm;
  max-width: 72mm;
  margin: 0;
  padding: 2mm 3mm 4mm;
  font-size: 10pt;
  font-weight: 700;
  line-height: 1.35;
  color: #000;
}
#ticket, #ticket * {
  color: #000 !important;
  font-family: Arial, Helvetica, sans-serif !important;
  max-width: 100%;
}
#ticket table {
  width: 100% !important;
  border-collapse: collapse !important;
  table-layout: fixed !important;
  display: table !important;
}
#ticket tr { display: table-row !important; }
#ticket td {
  display: table-cell !important;
  padding: 1px 0;
  vertical-align: top;
  font-size: 10pt;
  font-weight: 700;
  word-wrap: break-word;
}
#ticket .mod td {
  font-size: 9pt;
  padding-left: 3mm;
}
#ticket .note td {
  font-size: 9pt;
  padding-left: 3mm;
  font-weight: 900;
}
#ticket h2, #ticket h3 {
  display: block;
  text-align: center;
  font-size: 14pt;
  font-weight: 900;
  letter-spacing: 1px;
  margin: 0 0 2mm 0;
}
@media print {
  html, body, #ticket {
    width: 80mm !important;
    max-width: 80mm !important;
    margin: 0 !important;
  }
  #ticket { width: 72mm !important; max-width: 72mm !important; }
}
`;
}

// ============================================================
// 6. REFRESH BOARD
// ============================================================
const STATUS_RANK = {
    'new': 1,
    'in prep': 2,
    'preparing': 2,
    'ready': 3,
    'closed': 4,
    'served': 4,
    'collected': 4
};

function getEffectiveStatus(cachedStatus, incomingStatus) {
    if (!cachedStatus) return incomingStatus;
    const cachedRank = STATUS_RANK[String(cachedStatus).toLowerCase()] || 0;
    const incomingRank = STATUS_RANK[String(incomingStatus).toLowerCase()] || 0;

    if (cachedRank > incomingRank) {
        return cachedStatus;
    }
    return incomingStatus;
}

function refreshBoard() {
    console.log("🔄 [KDS] Refreshing orders from server...");

    const timestamp = Date.now();
    console.log("timestamp", timestamp);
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
        const currentStn = (form?.data?.stn || 'all').toLowerCase();
        const autoPrintActive = isAutoPrintEnabled();
        const brandNewOrders = [];

        console.log(`📥 [KDS] Fetched ${incomingOrders.length} orders. BootDone: ${window.kdsInitialBootDone}, AutoPrint: ${autoPrintActive}`);

        // Sync incoming array preserving existing client completion marks
        window.kdsLocalOrdersCache = incomingOrders.map(incoming => {
            const orderNoStr = String(incoming.orderNo);
            const match = window.kdsLocalOrdersCache.find(cached => String(cached.orderNo) === orderNoStr);
            
            // Determine effective status with protection against downgrade
            const effectiveStatus = match ? getEffectiveStatus(match.status, incoming.status) : incoming.status;

            // Detect new orders
            if (window.kdsInitialBootDone && !window.kdsKnownOrderNos.has(orderNoStr)) {
                const isNewStatus = incoming.status === 'New' || incoming.status === 'Preparing' || incoming.status === 'In Prep';
                if (isNewStatus && orderBelongsToStation(incoming, currentStn)) {
                    brandNewOrders.push(incoming);
                }
            }

            const processedItems = (incoming.items || []).map((item, itemIdx) => {
                const cachedItem = match?.items?.[itemIdx];
                const processedSelections = (item.selections || []).map((sel, selIdx) => {
                    const cachedSel = cachedItem?.selections?.[selIdx];
                    return {
                        ...sel,
                        isCompleted: cachedSel ? cachedSel.isCompleted : false
                    };
                });

                return {
                    ...item,
                    isCompleted: cachedItem ? cachedItem.isCompleted : false,
                    selections: processedSelections
                };
            });

            const isOrderDone = (
                effectiveStatus === "Ready" || 
                effectiveStatus === "Closed" || 
                effectiveStatus === "Collected" || 
                effectiveStatus === "Served"
            );

            return {
                ...incoming,
                status: effectiveStatus,
                isCompleted: isOrderDone,
                items: processedItems
            };
        });

        // 1. ADD BRAND NEW ORDERS TO UNACKNOWLEDGED SET FIRST
        if (window.kdsInitialBootDone && brandNewOrders.length > 0) {
            brandNewOrders.forEach(o => window.kdsUnacknowledgedSet.add(String(o.orderNo)));
            updateNewOrderBanner();
        }

        // Register all seen orders into known set
        incomingOrders.forEach(o => window.kdsKnownOrderNos.add(String(o.orderNo)));

        // 2. NOW RENDER KDS (Tickets will properly pick up the .is-unacknowledged class)
        renderKDS(window.kdsLocalOrdersCache, form.data.stn);

        // 3. COMPLETE BOOT OR DISPATCH AUDIO & AUTO-PRINT
        if (!window.kdsInitialBootDone) {
            window.kdsInitialBootDone = true;
            console.log("🚀 [KDS] Initial boot sequence complete. Active tracking armed.");
        } else if (brandNewOrders.length > 0) {
            console.log(`🔔 Found ${brandNewOrders.length} new order(s):`, brandNewOrders.map(o => o.orderNo));
            
            // Play audio alert chime
            playKitchenAlertSound();
            
            // 🚨 TRIGGER HARDWARE ALARM LIGHT + BUZZER
            window.setKitchenAlarmLight("on");

            // Auto-print tickets if enabled
            if (autoPrintActive) {
                brandNewOrders.forEach(o => queueKitchenSlipPrint(o.orderNo));
            }
        }
    })
    .catch(error => {
        console.error('❌ Board Refresh Error:', error);
    });
}

// ============================================================
// 7. RENDER KDS
// ============================================================
window.renderKDS = function(orders, stn) {
    const currentStn = (form?.data?.stn || stn || 'all').toLowerCase();
    const isKitchen = STATION_CONFIG.isKitchen(currentStn);
    const isCounter = STATION_CONFIG.isCounter(currentStn);
    
    if (!window.kdsLocalOrdersCache.length && orders.length) {
        window.kdsLocalOrdersCache = orders.map(o => ({
            ...o,
            isCompleted: o.status === "Ready" || o.status === "Collected" || o.status === "Served" || o.status === "Closed",
            items: (o.items || []).map(item => ({
                ...item,
                isCompleted: item.isCompleted || false,
                selections: (item.selections || []).map(s => ({ ...s, isCompleted: s.isCompleted || false }))
            }))
        }));
        orders.forEach(o => window.kdsKnownOrderNos.add(String(o.orderNo)));
    }

    const activeBoard = $('#active-orders-grid');
    const completeBoard = $('#completed-orders-grid');
    const prepSide = $('#prep-recommendations');
    const stationLabel = $('#current-station-name');
    
    activeBoard.empty();
    completeBoard.empty();
    prepSide.empty();
    
    if(stationLabel.length) stationLabel.text(currentStn.toUpperCase());

    const isAggregator = isAggregatorStation(currentStn);
    const filteredOrders = window.kdsLocalOrdersCache.filter(order => orderBelongsToStation(order, currentStn));

    const activeStatuses = STATION_CONFIG.getActiveStatuses(currentStn);
    const pastStatuses = STATION_CONFIG.getPastStatuses(currentStn);
    
    const activeOrders = filteredOrders
        .filter(order => activeStatuses.includes(order.status))
        .sort((a, b) => new Date(a.createdTime) - new Date(b.createdTime));
    
    const pastOrders = filteredOrders
        .filter(order => pastStatuses.includes(order.status))
        .sort((a, b) => new Date(a.createdTime) - new Date(b.createdTime));

    $('#total-count').text(activeOrders.length);
    $('#archive-count').text(pastOrders.length);

    // Batching Logic
    const itemStats = {}; 
    const priorityMap = {};
    
    activeOrders.forEach((order, orderIndex) => {
        let itemPos = 0;
        const processItem = (name) => {
            if (!itemStats[name]) {
                itemStats[name] = { count: 0, earliestOrder: orderIndex, innerOrder: itemPos };
            }
            itemStats[name].count++;
            itemPos++;
        };

        order.items.forEach(item => {
            const itemStn = (item.prepStation || "unassigned").toLowerCase();
            if (item.prepStation && (isAggregator || itemStn === currentStn) && !item.isCompleted) {
                processItem(item.name);
            }
            item.selections.forEach(s => {
                const selStn = (s.prepStatus || "unassigned").toLowerCase();
                if ((isAggregator || selStn === currentStn) && !s.isCompleted) {
                    const displayName = (!s.selectionId || s.selectionId === "") ? `${item.name} (${s.name})` : s.name;
                    processItem(displayName);
                }
            });
        });
    });

    const sortedBatches = Object.entries(itemStats)
        .sort((a, b) => a[1].earliestOrder - b[1].earliestOrder || a[1].innerOrder - b[1].innerOrder);

    sortedBatches.slice(0, 4).forEach(([name], idx) => priorityMap[name] = idx + 1);

    sortedBatches.forEach(([name, stats], index) => {
        const pLevel = index + 1;
        if (pLevel <= 6 || stats.count > 1) {
            prepSide.append(`
                <div class="prep-item-card priority-${pLevel <= 4 ? pLevel : 'default'}">
                    <span style="font-size: 0.9em; font-weight: 700;">${name}</span>
                    <div class="prep-count">${stats.count}</div>
                </div>
            `);
        }
    });

    // Ticket Rendering
    function buildTicketTemplate(order, isHistoryTrack) {
        let itemsHtml = '';
        let totalInteractableItems = 0;
        let completedInteractableItems = 0;
        const showAllItems = isAggregator;
    
        order.items.forEach((item, itemIdx) => {
            const itemStn = (item.prepStation || "unassigned").toLowerCase();
            const isMainForStn = showAllItems || itemStn === currentStn;
            const stnSels = item.selections.filter(s => 
                showAllItems || (s.prepStatus || "unassigned").toLowerCase() === currentStn
            );
    
            if (isMainForStn || stnSels.length > 0) {
                const mainPLevel = priorityMap[item.name];
                const mainDoneClass = item.isCompleted ? 'done' : '';
                const mainHighlight = (!isHistoryTrack && mainPLevel && !item.isCompleted) 
                    ? `item-highlight-${mainPLevel}` : '';
    
                if (isMainForStn) {
                    totalInteractableItems++;
                    if (item.isCompleted) completedInteractableItems++;
                }
    
                const subItemCount = item.selections ? item.selections.length : 0;
                const completedSubItems = item.selections 
                    ? item.selections.filter(s => s.isCompleted).length : 0;
                const subItemDisplay = subItemCount > 0 
                    ? `<span class="sub-item-count">${completedSubItems}/${subItemCount}</span>` : '';
    
                let subSelectionsHtml = '';
                item.selections.forEach((s, selIdx) => {
                    const isSelVisible = showAllItems || 
                        (s.prepStatus || "unassigned").toLowerCase() === currentStn;
                    if (!isSelVisible) return;
    
                    totalInteractableItems++;
                    if (s.isCompleted) completedInteractableItems++;
    
                    const displayName = (!s.selectionId || s.selectionId === "") 
                        ? `${item.name} (${s.name})` : s.name;
                    const pLevel = priorityMap[displayName];
                    const subHighlight = (!isHistoryTrack && pLevel && !s.isCompleted) 
                        ? `item-highlight-${pLevel}` : '';
                    const subDoneClass = s.isCompleted ? 'done' : '';
    
                    subSelectionsHtml += `<div class="ticket-selection ${subHighlight} ${subDoneClass}" data-item-idx="${itemIdx}" data-sel-idx="${selIdx}">• ${displayName}</div>`;
                });

                const itemNotesHtml = item.notes && String(item.notes).trim() !== ''
                    ? `<div class="ticket-item-note">
                           <span class="material-icons">edit_note</span>
                           <span>NOTE: ${escapeHtml(item.notes.trim())}</span>
                       </div>`
                    : '';
    
                itemsHtml += `
                    <div class="ticket-item-group ${subItemCount > 0 ? 'has-selections' : ''} ${subItemCount > 0 && completedSubItems === subItemCount ? 'all-done' : ''}">
                        ${isMainForStn ? `<div class="ticket-main-name ${mainHighlight} ${mainDoneClass}" data-item-idx="${itemIdx}">${item.name}${subItemDisplay}</div>` : ''}
                        ${subSelectionsHtml}
                        ${itemNotesHtml}
                    </div>`;
            }
        });
    
        const statusLower = (order.status || 'new').toLowerCase().replace(/\s+/g, '-');
        const isInPrep = order.status === 'In Prep' || order.status === 'Preparing';
        const isReady  = order.status === 'Ready';
    
        let actionButtons = '';
        const printBtnHtml = `
            <button class="btn-ticket-action print" data-action="print" title="Print Kitchen Slip">
                <span class="material-icons">print</span>
            </button>
        `;
        
        if (isHistoryTrack) {
            if (isReady && isKitchen) {
                actionButtons = `
                    <div class="ticket-action-group">
                        <button class="btn-ticket-action close" data-action="close">
                            <span class="material-icons">done_all</span>CLOSE
                        </button>
                        <button class="btn-ticket-action undo" data-action="reopen">
                            <span class="material-icons">undo</span>REOPEN
                        </button>
                    </div>`;
            } else if (order.status === 'Closed') {
                actionButtons = `
                    <div class="ticket-action-group">
                        <span class="ticket-closed-label">
                            <span class="material-icons">check_circle</span>CLOSED
                        </span>
                    </div>`;
            } else {
                actionButtons = `
                    <div class="ticket-action-group">
                        <span class="ticket-closed-label">
                            <span class="material-icons">check_circle</span>${(order.status || 'DONE').toUpperCase()}
                        </span>
                    </div>`;
            }
        } else {
            if (isKitchen) {
                actionButtons = isInPrep
                    ? `<div class="ticket-action-group">
                           <button class="btn-ticket-action ready" data-action="ready">
                               <span class="material-icons">check_circle</span>READY
                           </button>
                       </div>`
                    : `<div class="ticket-action-group">
                           <button class="btn-ticket-action in-prep" data-action="in-prep">
                               <span class="material-icons">play_arrow</span>IN PREP
                           </button>
                           <button class="btn-ticket-action ready" data-action="ready">
                               <span class="material-icons">check_circle</span>READY
                           </button>
                       </div>`;
            } else if (isCounter) {
                actionButtons = (isReady)
                    ? `<div class="ticket-action-group">
                           <button class="btn-ticket-action close" data-action="close">
                               <span class="material-icons">done_all</span>CLOSE
                           </button>
                       </div>`
                    : (isInPrep) 
                    ? `<div class="ticket-action-group">
                           <button class="btn-ticket-action ready" data-action="ready">
                               <span class="material-icons">check_circle</span>READY
                           </button>
                       </div>`
                    : `<div class="ticket-action-group">
                           <button class="btn-ticket-action in-prep" data-action="in-prep">
                               <span class="material-icons">play_arrow</span>IN PREP
                           </button>
                           <button class="btn-ticket-action ready" data-action="ready">
                               <span class="material-icons">check_circle</span>READY
                           </button>
                       </div>`;
            } else {
                const isTicketFullyDone = totalInteractableItems === completedInteractableItems;
                const disableAttribute = (!isTicketFullyDone) ? 'disabled="true"' : '';
                actionButtons = `
                    <div class="ticket-action-group">
                        <button class="btn-ticket-action complete" data-action="done" ${disableAttribute}>
                            <span class="material-icons">check_circle</span>DONE
                        </button>
                    </div>`;
            }
        }
    
        let ticketClass = '';
        if (isHistoryTrack) {
            ticketClass = 'archived-ticket';
            if (order.status === 'Closed') ticketClass += ' closed-ticket';
            else if (order.status === 'Ready') ticketClass += ' ready-ticket';
        } else if (window.kdsUnacknowledgedSet && window.kdsUnacknowledgedSet.has(String(order.orderNo))) {
            ticketClass += ' is-unacknowledged';
        }
    
        return `
            <div class="order-ticket ${ticketClass} status-${statusLower}" 
                 data-order-no="${order.orderNo}" 
                 data-id="${order._id}" 
                 data-status="${order.status}">
                <div class="ticket-header">
                    <span>Table: ${order.tableNo || order.rable || 'N/A'}</span>
                    <span class="order-no-tag">${order.orderNo}</span>
                    <span class="order-status-tag ${statusLower}">${order.status}</span>
                </div>
                <div class="ticket-items">${itemsHtml}</div>
                <div class="ticket-footer">
                    <div class="ticket-footer-left">
                        ${printBtnHtml}
                        <span class="ticket-timestamp">${new Date(order.createdTime).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                    </div>
                    ${actionButtons}
                </div>
            </div>
        `;
    }

    activeOrders.forEach(order => activeBoard.append(buildTicketTemplate(order, false)));
    pastOrders.forEach(order => completeBoard.append(buildTicketTemplate(order, true)));
};

// ============================================================
// 8. TOGGLE TICKET STATE
// ============================================================
window.toggleTicketState = function(orderNo, orderId, newStatus) {
    console.log(`📝 ${orderNo} (${orderId}): Mark as "${newStatus}"`);
    
    const orderIndex = window.kdsLocalOrdersCache.findIndex(o => String(o.orderNo) === String(orderNo));
    if (orderIndex !== -1) {
        window.kdsLocalOrdersCache[orderIndex].status = newStatus;
        window.kdsLocalOrdersCache[orderIndex].isCompleted = 
            (newStatus === "Ready" || newStatus === "Closed" || 
             newStatus === "Collected" || newStatus === "Served");
        renderKDS(window.kdsLocalOrdersCache, form.data.stn);
    }

    fetch(`${form.data.host}/endpoint/order`, {
        method: "PUT",
        headers: { 
            "Content-Type": "application/json", 
            "tenant" : "dynamo", 
            "Authorization": `Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg`
        },
        body: JSON.stringify({
            status: newStatus,
            orderId: orderId,
            _id: orderId,
            orderNo: orderNo
        })
    })
    .then(response => {
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        return response.json();
    })
    .then(result => {
        console.log('✅ Order update committed to server:', result);
    })
    .catch(error => {
        console.error('❌ Order update failed on server:', error);
        alert('Failed to update order status on server. Please check connection.');
    });
};

// ============================================================
// 9. SIDEBAR TOGGLE
// ============================================================
let isSidebarOpen = false;
let sidebarStateLoaded = false;

function initSidebarState() {
    const savedState = localStorage.getItem('kdsSidebarOpen');
    if (savedState !== null) {
        isSidebarOpen = savedState === 'true';
    } else {
        const isSmallScreen = window.innerWidth <= 1024 || window.innerHeight <= 768;
        isSidebarOpen = !isSmallScreen;
    }
    applySidebarState();
    sidebarStateLoaded = true;
}

function toggleSidebar() {
    isSidebarOpen = !isSidebarOpen;
    applySidebarState();
    try {
        localStorage.setItem('kdsSidebarOpen', String(isSidebarOpen));
    } catch (e) {}
}

function applySidebarState() {
    const container = document.querySelector('.kds-container');
    const sidebar = document.getElementById('prepSidebar');
    const toggleIcon = document.getElementById('sidebarToggleIcon');
    
    if (!sidebar || !container) return;
    
    const isMobile = window.innerWidth <= 768;
    
    if (isMobile) {
        if (isSidebarOpen) {
            sidebar.classList.remove('closed');
            sidebar.classList.add('mobile-open');
            container.classList.add('sidebar-open');
            showMobileOverlay();
        } else {
            sidebar.classList.add('closed');
            sidebar.classList.remove('mobile-open');
            container.classList.remove('sidebar-open');
            hideMobileOverlay();
        }
        if (toggleIcon) toggleIcon.textContent = isSidebarOpen ? 'chevron_right' : 'chevron_left';
        return;
    }
    
    if (isSidebarOpen) {
        sidebar.classList.remove('closed');
        container.classList.add('sidebar-open');
        if (toggleIcon) toggleIcon.textContent = 'chevron_right';
    } else {
        sidebar.classList.add('closed');
        container.classList.remove('sidebar-open');
        if (toggleIcon) toggleIcon.textContent = 'chevron_left';
    }
}

function showMobileOverlay() {
    let overlay = document.querySelector('.sidebar-overlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'sidebar-overlay';
        overlay.onclick = function() {
            if (isSidebarOpen) toggleSidebar();
        };
        document.body.appendChild(overlay);
    }
    overlay.classList.add('active');
}

function hideMobileOverlay() {
    const overlay = document.querySelector('.sidebar-overlay');
    if (overlay) {
        overlay.classList.remove('active');
    }
}

let resizeTimeout;
function handleResize() {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
        if (sidebarStateLoaded) {
            applySidebarState();
        }
    }, 250);
}

$(document).on('keydown', function(e) {
    if (e.ctrlKey && e.shiftKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        toggleSidebar();
    }
});

// ============================================================
// 10. MAIN DOCUMENT READY
// ============================================================
$(document).ready(function(){
    initSidebarState();
    initAutoPrintToggle();
    initSoundToggle();
    startKdsHeaderClock();
    window.addEventListener('resize', handleResize);
    
    $(document).off('click', '#btn-kds-reload').on('click', '#btn-kds-reload', function (e) {
        e.preventDefault();
        e.stopPropagation();
        window.triggerKdsPageReload();
    });
    
    // Dismiss all when banner is tapped
    $(document).on('click', '#kds-new-banner', function() {
        window.kdsUnacknowledgedSet.clear();
        $('.order-ticket').removeClass('is-unacknowledged');
        updateNewOrderBanner();
        
        // 💡 TURN OFF HARDWARE ALARM LIGHT
        window.setKitchenAlarmLight("off");
    });

    // Dismiss individual card pulse when that card or its buttons are tapped
    $(document).on('click', '.order-ticket', function() {
        const orderNo = String($(this).data('order-no'));
        if (window.kdsUnacknowledgedSet.has(orderNo)) {
            window.kdsUnacknowledgedSet.delete(orderNo);
            $(this).removeClass('is-unacknowledged');
            updateNewOrderBanner();
            
            // 💡 TURN OFF ALARM LIGHT IF NO MORE UNACKNOWLEDGED ORDERS REMAIN
            if (window.kdsUnacknowledgedSet.size === 0) {
                window.setKitchenAlarmLight("off");
            }
        }
    });
    
    $(document).on('click', '#btn-toggle-archive', function() {
        const targetGrid = $('#completed-orders-grid');
        const arrow = $('#archive-arrow');
        if(targetGrid.hasClass('hidden')) {
            targetGrid.removeClass('hidden');
            arrow.text('expand_less');
        } else {
            targetGrid.addClass('hidden');
            arrow.text('expand_more');
        }
    });
    
    $("#headerMenuBtn").on("click", function (e) {
        e.stopPropagation();
        $("#headerDropdown").toggle();
    });

    $(document).on("click", function () {
        $("#headerDropdown").hide();
    });

    $("#headerDropdown").on("click", function (e) {
        e.stopPropagation();
    });

    $("#businessMenuLink").on("click", function (e) {
        e.preventDefault();
        const origin = window.location.origin;
        let url;
        if (origin.includes(".dev")) {
            url = `${form.data.host}/page/business/menu-v2`;
        } else {
            url = "/page/business/menu-v2";
        }
        window.location.href = url;
    });

    $(document).on('click', '#floating-jump-ribbon', function() {
        const container = $('#kds-scroll-viewport');
        const anchor = $('#first-active-anchor');
        if(container.length && anchor.length) {
            container.animate({
                scrollTop: anchor.position().top + container.scrollTop() - 20
            }, 400);
        }
    });

    // Item interactions
    $(document).on('click', '.ticket-main-name', function(e) {
        const ticketCard = $(this).closest('.order-ticket');
        const orderNo = ticketCard.data('order-no');
        const itemIdx = $(this).data('item-idx');
        
        const order = window.kdsLocalOrdersCache.find(o => String(o.orderNo) === String(orderNo));
        if (order && order.items[itemIdx]) {
            const item = order.items[itemIdx];
            const newCompletedState = !item.isCompleted;
            item.isCompleted = newCompletedState;
            
            if (item.selections && item.selections.length > 0) {
                item.selections.forEach(sel => {
                    sel.isCompleted = newCompletedState;
                });
            }
            
            renderKDS(window.kdsLocalOrdersCache, form.data.stn);
        }
    });
    
    $(document).on('click', '.ticket-selection', function(e) {
        const ticketCard = $(this).closest('.order-ticket');
        const orderNo = ticketCard.data('order-no');
        const itemIdx = $(this).data('item-idx');
        const selIdx = $(this).data('sel-idx');
        
        const order = window.kdsLocalOrdersCache.find(o => String(o.orderNo) === String(orderNo));
        if (order && order.items[itemIdx] && order.items[itemIdx].selections[selIdx]) {
            const item = order.items[itemIdx];
            const selection = item.selections[selIdx];
            
            selection.isCompleted = !selection.isCompleted;
            
            const allSelectionsDone = item.selections.every(sel => sel.isCompleted === true);
            if (allSelectionsDone && item.selections.length > 0) {
                item.isCompleted = true;
            } else {
                item.isCompleted = false;
            }
            
            renderKDS(window.kdsLocalOrdersCache, form.data.stn);
        }
    });
    
    // Ticket action buttons
    $(document).on('click', '.btn-ticket-action', function(e) {
        e.preventDefault();
        e.stopPropagation();
        
        const ticketCard = $(this).closest('.order-ticket');
        const orderNo = ticketCard.data('order-no');
        const orderId = ticketCard.data('id');
        const action = $(this).data('action');
        
        console.log("🖱️ [KDS Click] Action:", action, "OrderNo:", orderNo);
        
        if (!orderNo) return;
        
        switch(action) {
            case 'print':
                window.printKitchenSlip(orderNo);
                break;
            case 'in-prep':
                window.toggleTicketState(orderNo, orderId, 'In Prep');
                break;
            case 'ready':
                window.toggleTicketState(orderNo, orderId, 'Ready');
                break;
            case 'close':
                window.toggleTicketState(orderNo, orderId, 'Closed');
                break;
            case 'reopen':
                window.toggleTicketState(orderNo, orderId, 'New');
                break;
            case 'done':
                window.toggleTicketState(orderNo, orderId, 'Ready');
                break;
            default:
                console.warn('Unknown action:', action);
        }
    });
    
    $(document).on('dblclick', '.order-ticket', function(e) {
        const orderNo = $(this).data('order-no');
        const order = window.kdsLocalOrdersCache.find(o => String(o.orderNo) === String(orderNo));
        
        if (order) {
            const allItemsDone = order.items.every(item => item.isCompleted === true);
            const newState = !allItemsDone;
            
            order.items.forEach(item => {
                item.isCompleted = newState;
                if (item.selections) {
                    item.selections.forEach(sel => {
                        sel.isCompleted = newState;
                    });
                }
            });
            
            renderKDS(window.kdsLocalOrdersCache, form.data.stn);
        }
    });
    
    $(document).on('click', '.order-no-tag', function(e) {
        e.stopPropagation();
        const ticketCard = $(this).closest('.order-ticket');
        const orderNo = ticketCard.data('order-no');
        const order = window.kdsLocalOrdersCache.find(o => String(o.orderNo) === String(orderNo));
        
        if (order) {
            const allItemsDone = order.items.every(item => item.isCompleted === true);
            const newState = !allItemsDone;
            
            order.items.forEach(item => {
                item.isCompleted = newState;
                if (item.selections) {
                    item.selections.forEach(sel => {
                        sel.isCompleted = newState;
                    });
                }
            });
            
            renderKDS(window.kdsLocalOrdersCache, form.data.stn);
        }
    });

    // Socket listeners (with 350ms debounce)
    const socket = io(window.location.origin, {
        transports: ["websocket"],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        timeout: 20000
    });

    socket.on("connect", () => console.log("Connected", socket.id));
    socket.on("disconnect", (reason) => console.log("Disconnected:", reason));
    socket.on("connect_error", (err) => console.log("Connect Error:", err.message));
    socket.on("reconnect", (attempt) => console.log("Reconnected", attempt));
    socket.io.on("reconnect_attempt", () => console.log("Trying reconnect..."));
    socket.io.on("reconnect_error", (err) => console.log("Reconnect Error", err));
    socket.io.on("reconnect_failed", () => console.log("Reconnect Failed"));
    
    let refreshTimeout = null;
    socket.on("order_update", (msg) => {
        console.log("⚡ [Socket] order_update:", msg);
        if (refreshTimeout) clearTimeout(refreshTimeout);
        refreshTimeout = setTimeout(() => {
            refreshBoard();
        }, 350);
    });

    // Periodic Background Sync Timer (every 30 seconds)
    const KDS_POLL_INTERVAL_MS = 30000;
    setInterval(function () {
        if (!document.hidden) {
            console.log("⏱️ [KDS Timer] Running periodic background sync check...");
            refreshBoard();
        }
    }, KDS_POLL_INTERVAL_MS);

    document.addEventListener("visibilitychange", function () {
        if (!document.hidden) {
            console.log("👁️ [KDS Visibility] Page regained focus. Syncing orders...");
            refreshBoard();
        }
    });
    
    // Initial Load Dispatch
    if (typeof form !== 'undefined' && form.data && form.data.orders) {
        renderKDS(form.data.orders.data, form.data.stn);
        (form.data.orders.data || []).forEach(o => window.kdsKnownOrderNos.add(String(o.orderNo)));
        window.kdsInitialBootDone = true;
        console.log("🚀 [KDS] Initial boot armed with", form.data.orders.data.length, "orders.");
    } else {
        refreshBoard();
    }
});

// Fallback init
if (document.readyState === 'complete') {
    initSidebarState();
    initAutoPrintToggle();
    initSoundToggle();
    startKdsHeaderClock();
} else {
    document.addEventListener('DOMContentLoaded', function() {
        initSidebarState();
        initAutoPrintToggle();
        initSoundToggle();
        startKdsHeaderClock();
    });
}
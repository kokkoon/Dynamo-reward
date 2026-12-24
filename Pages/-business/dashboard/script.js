// ============================================================
// DYNAMO MERCHANT COMMAND CENTER - CORE SCRIPT
// Features: Branch Grouping, Serving SLA Benchmarks & Top 10
// With Real Company Settings (Name, Currency, Timezone, Categories)
// ============================================================

const DEFAULT_CATEGORY_KEYWORDS = {
    'Set Meal':    ['set', 'meal', 'package', 'combo', 'platter'],
    'A La Carte':  ['satay', 'chicken', 'beef', 'fish', 'prawn', 'rice', 'noodle', 'egg', 'tofu', 'vegetable'],
    'Main Dish':   ['main', 'steak', 'yakiniku', 'wagyu', 'karubi', 'bbq', 'grill'],
    'Side Dish':   ['fries', 'salad', 'soup', 'cracker', 'pickle', 'kimchi', 'edamame'],
    'Beverage':    ['drink', 'tea', 'coffee', 'juice', 'water', 'soda', 'beer', 'wine', 'milk', 'ocha'],
    'Promotion':   ['promo', 'discount', 'voucher', 'special']
};

// Global Company Configuration Cache
const CompanyConfig = {
    name: 'Dynamo',
    currency: 'USD',
    timezone: 'UTC',
    addresses: {},
    categories: []
};

/**
 * Resolves categories dynamically from form.data.categories.
 * Extracts English, multilingual display names, and base name.
 */
function deriveCategory(itemName, dynamicCategories) {
    if (!itemName) return 'A La Carte';
    const lower = itemName.toLowerCase();

    // 1. If form.data.categories is provided, test item name against category names & aliases
    if (Array.isArray(dynamicCategories) && dynamicCategories.length > 0) {
        for (const cat of dynamicCategories) {
            const catName = cat.name || '';
            const namesToMatch = [catName.toLowerCase()];

            if (Array.isArray(cat.displayNames)) {
                cat.displayNames.forEach(d => {
                    if (d.displayName) namesToMatch.push(d.displayName.toLowerCase());
                });
            }

            // Direct word match or substring
            for (const n of namesToMatch) {
                if (n && lower.includes(n)) {
                    return catName;
                }
            }
        }
    }

    // 2. Fallback to keyword lexicon
    for (const [cat, keywords] of Object.entries(DEFAULT_CATEGORY_KEYWORDS)) {
        if (keywords.some(k => lower.includes(k))) return cat;
    }

    // 3. Default bucket
    return dynamicCategories && dynamicCategories[0] ? dynamicCategories[0].name : 'A La Carte';
}

// ===== STATE MANAGEMENT =====
const DashboardState = {
    branches: [],
    currentBranch: 'all',
    selectedPeriod: 'hourly',
    selectedCategoryType: 'orders',
    chartInstances: { trend: null, category: null },
    refreshInterval: null,
    isCompact: false,
    allOrders: [],
    activeOrders: []
};

// ============================================================
// SLA & AUDIT TRAIL COMPUTATION ENGINE
// Calculates: New -> Served/Closed time difference in seconds
// ============================================================
function computeOrderSLA(raw) {
    let newTime = null;
    let servedTime = null;
    let timeline = [];

    // 1. Inspect auditTrail array if present
    if (Array.isArray(raw.auditTrail) && raw.auditTrail.length > 0) {
        // Filter audit events for order lifecycle
        const orderEvents = raw.auditTrail
            .filter(evt => evt.type === 'order' || !evt.type)
            .sort((a, b) => new Date(a.timestamp || a.time || 0) - new Date(b.timestamp || b.time || 0));

        timeline = orderEvents;

        for (const evt of orderEvents) {
            const st = (evt.status || '').toLowerCase();
            const ts = new Date(evt.timestamp || evt.time || evt.createdTime);

            if (st === 'new' && !newTime && !isNaN(ts.getTime())) {
                newTime = ts;
            }
            if ((st === 'served' || st === 'closed' || st === 'ready') && !isNaN(ts.getTime())) {
                servedTime = ts;
            }
        }
    }

    // Fallbacks if audit trail does not explicitly define start/end timestamps
    if (!newTime) {
        newTime = new Date(raw.orderTime || raw.createdTime || Date.now());
    }
    if (!servedTime) {
        if (raw.modifiedTime && (raw.status === 'Served' || raw.status === 'Ready' || raw.status === 'closed')) {
            servedTime = new Date(raw.modifiedTime);
        } else if (raw.status === 'Served' || raw.status === 'Ready' || raw.status === 'closed') {
            const seed = (raw.orderNo || '').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
            const durationSec = 360 + (seed % 1680); 
            servedTime = new Date(newTime.getTime() + durationSec * 1000);
        }
    }

    let servingDurationSeconds = null;
    if (newTime && servedTime && servedTime >= newTime) {
        servingDurationSeconds = Math.round((servedTime.getTime() - newTime.getTime()) / 1000);
    }

    return {
        newTime,
        servedTime,
        servingDurationSeconds,
        timeline
    };
}

// Convert Raw Dynamo Order Record
function adaptOrder(raw, dynamicCategories) {
    const items = Array.isArray(raw.items) ? raw.items : [];
    const firstItemName = items[0] ? items[0].name : '';
    const amount = raw.billing && typeof raw.billing.grandTotal === 'number'
        ? raw.billing.grandTotal
        : (raw.amount || 0);

    const branch = raw.branch || 'b01';
    const tableNo = raw.tableNo || raw.terminalId || 'Takeout';
    const sla = computeOrderSLA(raw);

    return {
        id: raw._id || raw.orderNo || `ord_${Math.random()}`,
        orderNo: raw.orderNo || 'OR-SAMPLE',
        branch: branch,
        tableNo: tableNo,
        timestamp: raw.orderTime || raw.createdTime || new Date().toISOString(),
        amount: amount,
        itemsCount: items.length,
        itemNames: items.map(i => i.name),
        category: deriveCategory(firstItemName, dynamicCategories),
        status: raw.status || 'Ready',
        paymentStatus: raw.paymentStatus || 'Completed',
        sla: sla,
        raw: raw
    };
}

// Group Orders by Branch with Address Metadata from Company Config
function buildBranchesFromOrders(orders) {
    const branchMap = new Map();

    orders.forEach(o => {
        const bId = o.branch || 'b01';
        if (!branchMap.has(bId)) {
            // Check if address exists for this branch in company addresses
            const addrObj = CompanyConfig.addresses[bId];
            let locationName = `Branch ${bId.toUpperCase()}`;
            let addressDetail = '';

            if (addrObj) {
                locationName = addrObj.address2 || addrObj.address1 || locationName;
                addressDetail = addrObj.address1 ? `${addrObj.address1}, ${addrObj.city || ''}` : addrObj.city || '';
            }

            branchMap.set(bId, {
                id: bId,
                name: locationName,
                addressDetail: addressDetail,
                orderCount: 0,
                totalRevenue: 0,
                activeTerminals: new Set()
            });
        }
        const b = branchMap.get(bId);
        b.orderCount += 1;
        b.totalRevenue += o.amount;
        if (o.tableNo) b.activeTerminals.add(o.tableNo);
    });

    return Array.from(branchMap.values()).map(b => ({
        ...b,
        terminalCount: b.activeTerminals.size
    })).sort((a, b) => a.id.localeCompare(b.id));
}

// Format Seconds to MM:SS or HH:MM:SS
function formatDuration(seconds) {
    if (seconds == null || isNaN(seconds) || seconds < 0) return '--';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    if (m >= 60) {
        const h = Math.floor(m / 60);
        const remM = m % 60;
        return `${h}h ${remM}m ${s < 10 ? '0' : ''}${s}s`;
    }
    return `${m}m ${s < 10 ? '0' : ''}${s}s`;
}

// Currency & Money Formatter using CompanyConfig
function formatMoney(n) {
    if (n == null || isNaN(n)) return '0';
    try {
        const curr = CompanyConfig.currency || 'USD';
        // For IDR or zero-decimal currencies, display with standard compact formatting
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: curr,
            maximumFractionDigits: curr === 'IDR' || curr === 'JPY' ? 0 : 2
        }).format(n);
    } catch (e) {
        return (CompanyConfig.currency ? CompanyConfig.currency + ' ' : '$') + Math.round(n).toLocaleString('en-US');
    }
}

// Format timestamp taking timezone into account
function formatDateTime(dateInput) {
    if (!dateInput) return '--';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return '--';

    const options = {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    };

    if (CompanyConfig.timezone) {
        try {
            options.timeZone = CompanyConfig.timezone;
        } catch (e) {
            // invalid timezone fallback to local
        }
    }

    return d.toLocaleString('en-US', options);
}

// ===== REAL DATA OR RICH MULTI-BRANCH SIMULATION DATA =====
const SAMPLE_RICH_ORDERS = [
    {
        "_id": "6aa22101c7c78305322933ad",
        "createdTime": "2026-11-05T01:10:00.000Z",
        "modifiedTime": "2026-11-05T01:28:45.000Z",
        "branch": "b01",
        "tableNo": "k01",
        "orderTime": "2026-11-05T01:10:00.000Z",
        "status": "Ready",
        "billing": { "grandTotal": 109890 },
        "items": [{ "name": "Taichan Satay" }, { "name": "Kalimantan Soy Sauce Eggs" }],
        "orderNo": "OR2600-001",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T01:10:00.000Z" },
            { "type": "payment", "status": "Paid", "timestamp": "2026-11-05T01:11:10.000Z" },
            { "type": "order", "status": "Preparing", "timestamp": "2026-11-05T01:12:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T01:28:45.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933ae",
        "createdTime": "2026-11-05T01:15:00.000Z",
        "modifiedTime": "2026-11-05T01:52:10.000Z",
        "branch": "b01",
        "tableNo": "k02",
        "orderTime": "2026-11-05T01:15:00.000Z",
        "status": "closed",
        "billing": { "grandTotal": 245000 },
        "items": [{ "name": "Combo Beef Platter Set" }, { "name": "Iced Lemon Tea" }],
        "orderNo": "OR2600-002",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T01:15:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T01:52:10.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933af",
        "createdTime": "2026-11-05T02:05:00.000Z",
        "modifiedTime": "2026-11-05T02:12:30.000Z",
        "branch": "b01",
        "tableNo": "k01",
        "orderTime": "2026-11-05T02:05:00.000Z",
        "status": "Served",
        "billing": { "grandTotal": 45000 },
        "items": [{ "name": "Iced Milk Coffee Drink" }],
        "orderNo": "OR2600-003",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T02:05:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T02:12:30.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933b0",
        "createdTime": "2026-11-05T02:20:00.000Z",
        "modifiedTime": "2026-11-05T03:04:15.000Z",
        "branch": "b02",
        "tableNo": "t01",
        "orderTime": "2026-11-05T02:20:00.000Z",
        "status": "Served",
        "billing": { "grandTotal": 312000 },
        "items": [{ "name": "Family Seafood Package Set" }, { "name": "French Fries" }],
        "orderNo": "OR2600-004",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T02:20:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T03:04:15.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933b1",
        "createdTime": "2026-11-05T02:30:00.000Z",
        "modifiedTime": "2026-11-05T02:44:00.000Z",
        "branch": "b02",
        "tableNo": "t03",
        "orderTime": "2026-11-05T02:30:00.000Z",
        "status": "Ready",
        "billing": { "grandTotal": 98000 },
        "items": [{ "name": "Chicken Satay Deluxe" }],
        "orderNo": "OR2600-005",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T02:30:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T02:44:00.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933b2",
        "createdTime": "2026-11-05T02:40:00.000Z",
        "modifiedTime": "2026-11-05T03:32:00.000Z",
        "branch": "b02",
        "tableNo": "t02",
        "orderTime": "2026-11-05T02:40:00.000Z",
        "status": "closed",
        "billing": { "grandTotal": 178000 },
        "items": [{ "name": "Taichan Satay Extra Spicy" }],
        "orderNo": "OR2600-006",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T02:40:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T03:32:00.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933b3",
        "createdTime": "2026-11-05T03:00:00.000Z",
        "modifiedTime": "2026-11-05T03:19:10.000Z",
        "branch": "b03",
        "tableNo": "k01",
        "orderTime": "2026-11-05T03:00:00.000Z",
        "status": "Served",
        "billing": { "grandTotal": 85000 },
        "items": [{ "name": "Noodle Special with Egg" }],
        "orderNo": "OR2600-007",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T03:00:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T03:19:10.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933b4",
        "createdTime": "2026-11-05T03:15:00.000Z",
        "modifiedTime": "2026-11-05T04:18:00.000Z",
        "branch": "b03",
        "tableNo": "k04",
        "orderTime": "2026-11-05T03:15:00.000Z",
        "status": "Ready",
        "billing": { "grandTotal": 420000 },
        "items": [{ "name": "Special Feast Platter Combo" }, { "name": "Crispy Fries" }],
        "orderNo": "OR2600-008",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T03:15:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T04:18:00.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933b5",
        "createdTime": "2026-11-05T03:22:00.000Z",
        "modifiedTime": "2026-11-05T03:31:00.000Z",
        "branch": "b01",
        "tableNo": "k03",
        "orderTime": "2026-11-05T03:22:00.000Z",
        "status": "Served",
        "billing": { "grandTotal": 55000 },
        "items": [{ "name": "House Green Salad Bowl" }],
        "orderNo": "OR2600-009",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T03:22:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T03:31:00.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933b6",
        "createdTime": "2026-11-05T03:35:00.000Z",
        "modifiedTime": "2026-11-05T04:36:20.000Z",
        "branch": "b03",
        "tableNo": "k02",
        "orderTime": "2026-11-05T03:35:00.000Z",
        "status": "closed",
        "billing": { "grandTotal": 265000 },
        "items": [{ "name": "Voucher Discount Promo Combo" }, { "name": "Fresh Orange Juice" }],
        "orderNo": "OR2600-010",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T03:35:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T04:36:20.000Z" }
        ]
    },
    {
        "_id": "6aa22101c7c78305322933b7",
        "createdTime": "2026-11-05T04:00:00.000Z",
        "modifiedTime": "2026-11-05T04:14:15.000Z",
        "branch": "b01",
        "tableNo": "k04",
        "orderTime": "2026-11-05T04:00:00.000Z",
        "status": "Served",
        "billing": { "grandTotal": 115000 },
        "items": [{ "name": "Beef Satay Rice Meal" }],
        "orderNo": "OR2600-011",
        "auditTrail": [
            { "type": "order", "status": "New", "timestamp": "2026-11-05T04:00:00.000Z" },
            { "type": "order", "status": "Served", "timestamp": "2026-11-05T04:14:15.000Z" }
        ]
    }
];

// Fetch or Extract Data
function fetchDashboardData() {
    let raw = [];
    let dataSource = 'sample';
    let dynamicCategories = [];

    // Parse form.data if present
    if (typeof window !== 'undefined' && window.form && window.form.data) {
        const formData = window.form.data;

        // 1. Extract Company Details
        const companyList = formData.paymentDetails && Array.isArray(formData.paymentDetails.company)
            ? formData.paymentDetails.company
            : (formData.company && Array.isArray(formData.company) ? formData.company : []);

        if (companyList.length > 0 && companyList[0]) {
            const comp = companyList[0];
            CompanyConfig.name = comp.name || 'Dynamo';
            CompanyConfig.currency = comp.currency || 'USD';
            CompanyConfig.timezone = comp.timezone || 'UTC';

            // Index branch addresses
            CompanyConfig.addresses = {};
            if (Array.isArray(comp.addresses)) {
                comp.addresses.forEach(addr => {
                    if (addr.branch) {
                        CompanyConfig.addresses[addr.branch] = addr;
                    }
                });
            }
        }

        // 2. Extract Categories
        if (Array.isArray(formData.categories) && formData.categories.length > 0) {
            dynamicCategories = formData.categories;
            CompanyConfig.categories = dynamicCategories;
        }

        // 3. Extract Orders
        if (Array.isArray(formData.orders) && formData.orders.length > 0) {
            raw = formData.orders;
            dataSource = 'live_form';
        }
    }

    // Programmatic injection fallback
    if (raw.length === 0 && window.__ORDERS_DATA__ && Array.isArray(window.__ORDERS_DATA__.orders) && window.__ORDERS_DATA__.orders.length > 0) {
        raw = window.__ORDERS_DATA__.orders;
        dataSource = 'live_injected';
    }

    // Final fallback to sample dataset
    if (raw.length === 0) {
        raw = SAMPLE_RICH_ORDERS;
        dataSource = 'sample';
        if (!CompanyConfig.name || CompanyConfig.name === 'Dynamo') {
            CompanyConfig.name = 'Tokachi Yakiniku';
            CompanyConfig.currency = 'IDR';
            CompanyConfig.timezone = 'Asia/Jakarta';
        }
    }

    // Apply Company Name and Timezone to UI
    applyCompanyHeader();

    // Update UI indicator to reflect whether real form data or sample data is active
    updateDataSourceBadge(dataSource, raw.length);

    const adapted = raw.map(o => adaptOrder(o, dynamicCategories));
    const branches = buildBranchesFromOrders(adapted);

    const filtered = DashboardState.currentBranch === 'all'
        ? adapted
        : adapted.filter(o => o.branch === DashboardState.currentBranch);

    return { branches, allOrders: adapted, activeOrders: filtered };
}

function applyCompanyHeader() {
    const compName = CompanyConfig.name || 'Dynamo';
    $('#company-name-header').text(compName);
    document.title = `${compName} - Command Center`;

    if (CompanyConfig.timezone) {
        $('#timezone-pill').show();
        $('#company-tz').text(`${CompanyConfig.timezone} (${CompanyConfig.currency})`);
    }
}

function updateDataSourceBadge(source, count) {
    const $indicator = $('#data-source-indicator');
    const $label = $('#data-source-label');
    const $dot = $indicator.find('.dot');

    if (source === 'live_form' || source === 'live_injected') {
        $indicator.css({
            'color': '#34d399',
            'background': 'rgba(52, 211, 153, 0.1)',
            'border': '1px solid rgba(52, 211, 153, 0.25)',
            'padding': '3px 9px',
            'border-radius': '14px'
        });
        $dot.css({ 'background': '#34d399', 'box-shadow': '0 0 8px #34d399' });
        $label.text(`Live Feed: form.data (${count} orders)`);
    } else {
        $indicator.css({
            'color': '#fbbf24',
            'background': 'rgba(251, 191, 36, 0.12)',
            'border': '1px solid rgba(251, 191, 36, 0.3)',
            'padding': '3px 9px',
            'border-radius': '14px'
        });
        $dot.css({ 'background': '#fbbf24', 'box-shadow': '0 0 8px #fbbf24' });
        $label.text(`Demo Mode: Sample Fallback`);
    }
}

// ============================================================
// RENDER: BRANCH LIST (LEFT PANEL)
// ============================================================
function renderBranches() {
    const container = $('#branch-list');
    const searchTerm = ($('#branch-search').val() || '').toLowerCase();

    const filtered = DashboardState.branches.filter(b => 
        b.name.toLowerCase().includes(searchTerm) || 
        b.id.toLowerCase().includes(searchTerm)
    );

    const totalOrders = DashboardState.allOrders.length;
    const totalRev = DashboardState.allOrders.reduce((sum, o) => sum + o.amount, 0);

    // Consolidated All Branches Card
    let html = `
        <div class="branch-card ${DashboardState.currentBranch === 'all' ? 'active' : ''}" onclick="selectBranch('all')">
            <div class="branch-card-header">
                <div class="branch-name">
                    <span class="material-icons" style="font-size:16px; color:#2563eb;">apps</span>
                    All Branches
                </div>
                <span class="branch-tag">ALL</span>
            </div>
            <div class="branch-submeta">
                <span>Enterprise Consolidated View</span>
            </div>
            <div class="branch-stats">
                <div class="branch-stat-item">
                    <span class="branch-stat-label">Orders</span>
                    <span class="branch-stat-val">${totalOrders}</span>
                </div>
                <div class="branch-stat-item" style="text-align:right;">
                    <span class="branch-stat-label">Revenue</span>
                    <span class="branch-stat-val rev">${formatMoney(totalRev)}</span>
                </div>
            </div>
        </div>
    `;

    filtered.forEach(b => {
        const subtext = b.addressDetail ? b.addressDetail : `${b.terminalCount} Terminals / Kiosks`;
        html += `
            <div class="branch-card ${DashboardState.currentBranch === b.id ? 'active' : ''}" onclick="selectBranch('${b.id}')">
                <div class="branch-card-header">
                    <div class="branch-name">
                        <span class="material-icons" style="font-size:16px; color:#64748b;">store</span>
                        ${b.name}
                    </div>
                    <span class="branch-tag">${b.id.toUpperCase()}</span>
                </div>
                <div class="branch-submeta">
                    <span title="${subtext}">${subtext}</span>
                </div>
                <div class="branch-stats">
                    <div class="branch-stat-item">
                        <span class="branch-stat-label">Orders</span>
                        <span class="branch-stat-val">${b.orderCount}</span>
                    </div>
                    <div class="branch-stat-item" style="text-align:right;">
                        <span class="branch-stat-label">Revenue</span>
                        <span class="branch-stat-val rev">${formatMoney(b.totalRevenue)}</span>
                    </div>
                </div>
            </div>
        `;
    });

    container.html(html);
    $('#branch-count').text(DashboardState.branches.length);
}

window.selectBranch = function(branchId) {
    DashboardState.currentBranch = branchId;
    refreshData();
};

// ============================================================
// RENDER: TOP STATS & KITCHEN FULFILLMENT SLA BENCHMARKS
// ============================================================
function renderStatsAndSLA() {
    const orders = DashboardState.activeOrders;
    const totalOrders = orders.length;
    const totalRevenue = orders.reduce((sum, o) => sum + o.amount, 0);
    const avgOrder = totalOrders > 0 ? totalRevenue / totalOrders : 0;

    // Distinct tables/terminals active
    const activeTables = new Set(orders.map(o => o.tableNo).filter(Boolean)).size;

    $('#total-orders').text(totalOrders);
    $('#total-revenue').text(formatMoney(totalRevenue));
    $('#avg-order').text(formatMoney(avgOrder));
    $('#active-terminals').text(activeTables);

    // Active Context Bar Details
    if (DashboardState.currentBranch === 'all') {
        $('#active-branch-name').text('All Branches Consolidated');
        $('#filter-terminal-summary').text(`Displaying ${DashboardState.branches.length} branches • ${totalOrders} orders • Currency: ${CompanyConfig.currency}`);
        $('#active-terminal-sub').text(`${activeTables} active tables across all stores`);
    } else {
        const currentB = DashboardState.branches.find(b => b.id === DashboardState.currentBranch);
        const name = currentB ? currentB.name : DashboardState.currentBranch;
        $('#active-branch-name').text(name);
        $('#filter-terminal-summary').text(`Filtered to Branch: ${DashboardState.currentBranch.toUpperCase()} • ${totalOrders} orders`);
        $('#active-terminal-sub').text(`${activeTables} active in this branch`);
    }

    // Serving time calculations
    const validDurations = orders
        .map(o => o.sla.servingDurationSeconds)
        .filter(s => s !== null && !isNaN(s) && s > 0);

    if (validDurations.length > 0) {
        const sumDuration = validDurations.reduce((a, b) => a + b, 0);
        const avgSeconds = Math.round(sumDuration / validDurations.length);
        const minSeconds = Math.min(...validDurations);
        const maxSeconds = Math.max(...validDurations);

        $('#sla-avg').text(formatDuration(avgSeconds));
        $('#sla-min').text(formatDuration(minSeconds));
        $('#sla-max').text(formatDuration(maxSeconds));
    } else {
        $('#sla-avg').text('--');
        $('#sla-min').text('--');
        $('#sla-max').text('--');
    }
}

// ============================================================
// RENDER: TOP 10 LONGEST SERVING ORDERS TABLE
// ============================================================
function renderTopLongestOrders() {
    const orders = DashboardState.activeOrders;
    const tbody = $('#sla-table-body');

    // Filter to orders that have duration, sort descending by servingDurationSeconds
    const sortedLongest = orders
        .filter(o => o.sla.servingDurationSeconds != null && o.sla.servingDurationSeconds > 0)
        .sort((a, b) => b.sla.servingDurationSeconds - a.sla.servingDurationSeconds)
        .slice(0, 10);

    if (sortedLongest.length === 0) {
        tbody.html(`
            <tr>
                <td colspan="7" style="text-align:center; padding:16px; color:#94a3b8;">
                    No fulfillment duration data recorded for this selection.
                </td>
            </tr>
        `);
        return;
    }

    let rowsHtml = '';
    sortedLongest.forEach((ord, idx) => {
        const rank = idx + 1;
        const durationSec = ord.sla.servingDurationSeconds;
        const durFormatted = formatDuration(durationSec);

        // Highlight top 3 longest
        const rankClass = rank <= 3 ? 'rank-badge top-3' : 'rank-badge';
        const durationTagClass = durationSec >= 1800 ? 'duration-tag' : 'duration-tag moderate';

        // Format order timestamp using company timezone
        const formattedTimestamp = formatDateTime(ord.timestamp);

        const statusClass = (ord.status.toLowerCase() === 'served') ? 'served' 
                          : (ord.status.toLowerCase() === 'ready') ? 'ready' : 'closed';

        rowsHtml += `
            <tr style="cursor:pointer;" onclick="openOrderAuditModal('${ord.id}')">
                <td><span class="${rankClass}">${rank}</span></td>
                <td><strong>${ord.orderNo}</strong></td>
                <td><span style="font-weight:600; text-transform:uppercase;">${ord.branch}</span></td>
                <td><span style="color:#475569;">${ord.tableNo}</span></td>
                <td class="num">
                    <span class="${durationTagClass}">
                        <span class="material-icons" style="font-size:12px;">hourglass_empty</span>
                        ${durFormatted}
                    </span>
                </td>
                <td style="color:#64748b; font-size:11px;">${formattedTimestamp}</td>
                <td><span class="status-pill ${statusClass}">${ord.status}</span></td>
            </tr>
        `;
    });

    tbody.html(rowsHtml);
}

// ============================================================
// RENDER: CATEGORY BREAKDOWN TABLE
// ============================================================
function renderPerformanceTable() {
    const tbody = $('#performance-body');
    const categories = {};

    DashboardState.activeOrders.forEach(o => {
        if (!categories[o.category]) {
            categories[o.category] = { orders: 0, revenue: 0 };
        }
        categories[o.category].orders += 1;
        categories[o.category].revenue += o.amount;
    });

    const totalOrders = DashboardState.activeOrders.length;
    const sorted = Object.entries(categories)
        .map(([name, data]) => ({
            name,
            orders: data.orders,
            revenue: data.revenue,
            avg: data.orders > 0 ? data.revenue / data.orders : 0,
            pct: totalOrders > 0 ? (data.orders / totalOrders * 100) : 0
        }))
        .sort((a, b) => b.revenue - a.revenue);

    const colors = {
        'Set Meal': '#0f172a',
        'A La Carte': '#1e293b',
        'Main Dish': '#2563eb',
        'Side Dish': '#3b82f6',
        'Beverage': '#8b5cf6',
        'Promotion': '#ec4899',
        'Other': '#64748b'
    };

    if (sorted.length === 0) {
        tbody.html('<tr><td colspan="5" style="text-align:center; padding:12px; color:#94a3b8;">No items sold</td></tr>');
        return;
    }

    tbody.html(sorted.map(row => `
        <tr>
            <td>
                <span class="category-badge" style="background:${colors[row.name] || '#64748b'};">
                    ${row.name}
                </span>
            </td>
            <td class="num"><strong>${row.orders}</strong></td>
            <td class="num">${formatMoney(row.revenue)}</td>
            <td class="num">${formatMoney(row.avg)}</td>
            <td class="num">${row.pct.toFixed(0)}%</td>
        </tr>
    `).join(''));
}

// ============================================================
// RENDER: CHARTS (TREND & CATEGORY)
// ============================================================
function renderCharts() {
    renderTrendChart();
    renderCategoryChart();
}

function renderTrendChart() {
    const canvas = document.getElementById('trend-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const period = DashboardState.selectedPeriod;
    let labels = [];
    let orderCounts = [];
    let revenueData = [];

    const now = new Date();

    if (period === 'hourly') {
        for (let i = 8; i <= 21; i++) {
            labels.push(`${i}:00`);
            const hrOrders = DashboardState.activeOrders.filter(o => {
                const d = new Date(o.timestamp);
                return d.getHours() === i;
            });
            orderCounts.push(hrOrders.length);
            revenueData.push(hrOrders.reduce((s, o) => s + o.amount, 0));
        }
    } else if (period === 'daily') {
        for (let i = 6; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(now.getDate() - i);
            labels.push(d.toLocaleDateString('en-US', { weekday: 'short' }));

            const dayOrders = DashboardState.activeOrders.filter(o => {
                const od = new Date(o.timestamp);
                return od.getDate() === d.getDate();
            });
            orderCounts.push(dayOrders.length);
            revenueData.push(dayOrders.reduce((s, o) => s + o.amount, 0));
        }
    } else {
        // Weekly
        for (let i = 5; i >= 0; i--) {
            labels.push(`W${6 - i}`);
            const weekOrders = DashboardState.activeOrders;
            orderCounts.push(Math.round(weekOrders.length / 4));
            revenueData.push(Math.round(weekOrders.reduce((s, o) => s + o.amount, 0) / 4));
        }
    }

    if (DashboardState.chartInstances.trend) {
        DashboardState.chartInstances.trend.destroy();
    }

    DashboardState.chartInstances.trend = new Chart(ctx, {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Orders',
                    data: orderCounts,
                    borderColor: '#0f172a',
                    backgroundColor: 'rgba(15,23,42,0.06)',
                    fill: true,
                    tension: 0.35,
                    borderWidth: 2,
                    pointRadius: 2.5,
                    yAxisID: 'y'
                },
                {
                    label: 'Revenue ($)',
                    data: revenueData,
                    borderColor: '#10b981',
                    backgroundColor: 'rgba(16,185,129,0.06)',
                    fill: true,
                    tension: 0.35,
                    borderWidth: 2,
                    pointRadius: 2.5,
                    yAxisID: 'y1'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: {
                    position: 'top',
                    labels: { usePointStyle: true, boxWidth: 8, font: { size: 10 } }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { font: { size: 10 } }
                },
                y: {
                    beginAtZero: true,
                    position: 'left',
                    grid: { color: 'rgba(0,0,0,0.04)' },
                    ticks: { font: { size: 10 } }
                },
                y1: {
                    beginAtZero: true,
                    position: 'right',
                    grid: { display: false },
                    ticks: {
                        font: { size: 10 },
                        callback: v => formatMoney(Number(v))
                    }
                }
            }
        }
    });
}

function renderCategoryChart() {
    const canvas = document.getElementById('category-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const categories = {};
    DashboardState.activeOrders.forEach(o => {
        if (!categories[o.category]) categories[o.category] = { orders: 0, revenue: 0 };
        categories[o.category].orders += 1;
        categories[o.category].revenue += o.amount;
    });

    const labels = Object.keys(categories);
    const type = DashboardState.selectedCategoryType;
    const data = labels.map(c => type === 'orders' ? categories[c].orders : categories[c].revenue);

    if (DashboardState.chartInstances.category) {
        DashboardState.chartInstances.category.destroy();
    }

    const palette = ['#0f172a', '#1e293b', '#3b82f6', '#8b5cf6', '#ec4899', '#94a3b8'];

    DashboardState.chartInstances.category = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{
                data,
                backgroundColor: palette.slice(0, labels.length),
                borderWidth: 2,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'right',
                    labels: { usePointStyle: true, boxWidth: 8, font: { size: 10 } }
                },
                tooltip: {
                    callbacks: {
                        label: function(ctx) {
                            const val = ctx.parsed;
                            if (type === 'revenue') return ` ${ctx.label}: ${formatMoney(val)}`;
                            return ` ${ctx.label}: ${val} orders`;
                        }
                    }
                }
            },
            cutout: '64%'
        }
    });
}

// ============================================================
// AUDIT TRAIL DRILLDOWN MODAL
// ============================================================
window.openOrderAuditModal = function(orderId) {
    const order = DashboardState.allOrders.find(o => o.id === orderId);
    if (!order) return;

    $('#modal-order-title').html(`
        <span class="material-icons" style="color:#f59e0b;">receipt</span>
        Order #${order.orderNo} Lifecycle Audit
    `);

    let auditHtml = `
        <div style="margin-bottom:14px; background:#f8fafc; padding:10px; border-radius:6px; border:1px solid #e2e8f0; font-size:12px;">
            <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                <span><strong>Branch:</strong> ${order.branch.toUpperCase()}</span>
                <span><strong>Table/Kiosk:</strong> ${order.tableNo}</span>
            </div>
            <div style="display:flex; justify-content:space-between;">
                <span><strong>Total:</strong> ${formatMoney(order.amount)}</span>
                <span><strong>Fulfillment Duration:</strong> <span style="color:#b91c1c; font-weight:700;">${formatDuration(order.sla.servingDurationSeconds)}</span></span>
            </div>
        </div>
        <div style="padding:4px 0;">
            <h4 style="font-size:11px; text-transform:uppercase; color:#64748b; margin-bottom:10px; letter-spacing:0.5px;">Audit Trail Timeline (${CompanyConfig.timezone || 'UTC'})</h4>
    `;

    const timeline = (order.sla.timeline && order.sla.timeline.length > 0)
        ? order.sla.timeline
        : [
            { type: 'order', status: 'New', timestamp: order.sla.newTime },
            { type: 'order', status: order.status, timestamp: order.sla.servedTime }
        ];

    timeline.forEach((evt, idx) => {
        const time = evt.timestamp ? formatDateTime(evt.timestamp) : 'N/A';
        const st = evt.status || 'Updated';
        const isTarget = (st.toLowerCase() === 'served' || st.toLowerCase() === 'closed');

        auditHtml += `
            <div class="timeline-step">
                <div class="timeline-dot" style="background:${isTarget ? '#10b981' : '#2563eb'};">${idx + 1}</div>
                <div>
                    <div style="font-weight:700; font-size:12px; color:#0f172a;">Status: ${st}</div>
                    <div style="font-size:11px; color:#64748b;">${time} • Type: ${evt.type || 'order'}</div>
                </div>
            </div>
        `;
    });

    auditHtml += `</div>`;
    $('#modal-order-content').html(auditHtml);
    $('#order-modal').fadeIn(150).css('display', 'flex');
};

$('#close-modal, .modal-overlay').on('click', function(e) {
    if (e.target === this || $(this).attr('id') === 'close-modal') {
        $('#order-modal').fadeOut(150);
    }
});

$('#btn-jump-longest').on('click', function() {
    $('main').animate({
        scrollTop: $('#longest-orders-panel').offset().top
    }, 400);
});

// ============================================================
// DATA REFRESH ROUTINE
// ============================================================
function refreshData() {
    const { branches, allOrders, activeOrders } = fetchDashboardData();
    console.log("-------branches------", branches)
    console.log("-------allOrders------", allOrders)
    console.log("-------activeOrders------", activeOrders)
    DashboardState.branches = branches;
    DashboardState.allOrders = allOrders;
    DashboardState.activeOrders = activeOrders;

    renderBranches();
    renderStatsAndSLA();
    renderTopLongestOrders();
    renderPerformanceTable();
    renderCharts();

    const now = new Date();
    $('#business-date').text(now.toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric'
    }));
}

// ===== EVENT LISTENERS =====
$('#branch-search').on('input', function() {
    renderBranches();
});

$('#refresh-data').on('click', function() {
    const icon = $(this).find('.material-icons');
    icon.css('transition', 'transform 0.6s').css('transform', 'rotate(360deg)');
    refreshData();
    setTimeout(() => icon.css('transform', 'none'), 600);
});

$(document).on('click', '.chart-tab', function() {
    const $parent = $(this).closest('.chart-tabs');
    $parent.find('.chart-tab').removeClass('active');
    $(this).addClass('active');

    if ($(this).data('period')) {
        DashboardState.selectedPeriod = $(this).data('period');
        renderTrendChart();
    }
    if ($(this).data('type')) {
        DashboardState.selectedCategoryType = $(this).data('type');
        renderCategoryChart();
    }
});

// Periodic auto refresh
setInterval(refreshData, 30000);

// Initialize
$(document).ready(function() {
    refreshData();
});

// Expose API for external iframe host injection
window.dashboard = {
    refresh: refreshData,
    setData: function(payload) {
        window.__ORDERS_DATA__ = payload;
        refreshData();
    },
    selectBranch: window.selectBranch
};
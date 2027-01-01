// ============================================================
// POS CONSOLE - Complete Implementation (Full Enterprise Edition)
// ============================================================

// ===== GET DATA FROM FORM =====
const categories = window.form?.data?.categories || [];
const menuItems = window.form?.data?.menu || [];
const paymentDetails = window.form?.data?.paymentDetails || {};
const appName = window.form?.data?.app?.name || "reward";
const host = window.form?.data?.host || "";
const language = window.form?.data?.language || "en";
const testUATMode = true;

// ===== TIMEZONE & LOCALIZATION HELPERS =====
window.getAppTimezone = function () {
    const company = window.form?.data?.paymentDetails?.company?.[0] || {};
    return company.timezone || "Asia/Jakarta";
};

window.formatLocalizedDateTime = function (dateInput) {
    const dateObj = dateInput ? new Date(dateInput) : new Date();
    const timeZone = window.getAppTimezone();
    try {
        return new Intl.DateTimeFormat("en-US", {
            timeZone: timeZone,
            year: "numeric",
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        }).format(dateObj);
    } catch (e) {
        return dateObj.toLocaleString("en-US", {
            year: "numeric",
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        });
    }
};

window.isTaxInclusive = function () {
    const company = window.form?.data?.paymentDetails?.company?.[0] || {};
    const pd = window.form?.data?.paymentDetails || {};
    return Boolean(
        pos?.loadedOrder?.billing?.taxInclusivePrice ??
        company.taxInclusivePrice ??
        pd.taxInclusivePrice ??
        false
    );
};

window.calculateOrderBilling = function (displayedItemsTotal) {
    const gross = parseFloat(displayedItemsTotal) || 0;
    const scRate = window.getServiceChargeRate();
    const taxRate = window.getTaxRate();
    const isInclusive = window.isTaxInclusive();
    const taxLabel = window.getTaxLabel();

    const rSc = scRate / 100;
    const rTax = taxRate / 100;

    let subtotal = 0;
    let serviceCharge = 0;
    let tax = 0;
    let grandTotal = 0;

    if (isInclusive) {
        grandTotal = gross;
        const combinedMultiplier = (1 + rSc) * (1 + rTax);
        subtotal = combinedMultiplier > 0 ? (gross / combinedMultiplier) : gross;
        serviceCharge = subtotal * rSc;
        tax = (subtotal + serviceCharge) * rTax;
    } else {
        subtotal = gross;
        serviceCharge = subtotal * rSc;
        tax = (subtotal + serviceCharge) * rTax;
        grandTotal = subtotal + serviceCharge + tax;
    }

    const isZeroDec = typeof window.isZeroDecimalCurrency === "function" ? window.isZeroDecimalCurrency() : false;
    const roundMoney = (num) => isZeroDec
        ? Math.round(Number(num) || 0)
        : Math.round((Number(num) || 0) * 100) / 100;

    return {
        isTaxInclusive: isInclusive,
        grossItemsTotal: roundMoney(gross),
        subtotal: roundMoney(subtotal),
        serviceChargeRate: scRate,
        serviceCharge: roundMoney(serviceCharge),
        taxRate: taxRate,
        taxLabel: taxLabel,
        tax: roundMoney(tax),
        grandTotal: roundMoney(grandTotal)
    };
};

// ============================================================
// CHECKOUT STEP FLOW & PAYMENT MODALS
// ============================================================
const PAYMENT_METHOD_ENABLED = {
    cash: true,
    external_edc: true,
    qr: false,
    credit_card: false
};

// ===== TERMINAL & BRANCH INFORMATION =====
const terminalName = window.form?.data?.terminal || "POS-001";
const branchName = window.form?.data?.branch || "Main Branch";

console.log("📋 POS Console - Loading Menu Data");
console.log("📂 Categories:", categories.length);
console.log("🍽️ Menu Items:", menuItems.length);
console.log("💳 Payment Gateway:", paymentDetails.payment_gateway_preference);
console.log("🏪 Branch:", branchName);
console.log("🖥️ Terminal:", terminalName);

// ===== RENDER TERMINAL & BRANCH INFO =====
function renderLocationInfo() {
    const branchDisplay = document.getElementById("branch-display");
    const terminalDisplay = document.getElementById("terminal-display");

    if (branchDisplay) branchDisplay.textContent = branchName || "Main Branch";
    if (terminalDisplay) terminalDisplay.textContent = terminalName || "POS Terminal";
}

// ============================================================
// NATIVE BRIDGE REFRESH CONTROLLER
// ============================================================
window.triggerPosPageReload = function () {
    console.log("🔄 [POS Console] Initiating reloadPage bridge sequence...");

    const btn = document.getElementById('btn-pos-reload');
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

// ===== HELPER FUNCTIONS =====
function getLocalizedValue(item, field, lang) {
    if (!item || !item.displayNames || !Array.isArray(item.displayNames)) {
        return item ? item[field] : "";
    }
    const localized = item.displayNames.find((d) => d.language === lang);
    return localized ? localized[field] : item[field];
}

function getLocalizedName(item) {
    return getLocalizedValue(item, "displayName", language) || item?.name || "";
}

function getLocalizedDescription(item) {
    return getLocalizedValue(item, "displayShortDescription", language) || item?.shortDescription || "";
}

function getCategoryName(category) {
    return getLocalizedValue(category, "displayName", language) || category?.name || "";
}

function escapeHtml(str) {
    return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

// ============================================================
// KDS ORDERS QUEUE & DUAL VIEW ENGINE
// ============================================================
let currentLeftPanelView = "menu";
let posOrdersCache = [];
let kdsActiveFilter = "active";
let kdsTimerInterval = null;

function switchLeftPanelView(viewName) {
    currentLeftPanelView = viewName;

    $(".view-tab").removeClass("active");
    $(`.view-tab[data-view="${viewName}"]`).addClass("active");

    const panel = document.getElementById("menu-panel");

    if (viewName === "orders") {
        panel?.classList.add("view-orders-active");
        fetchPosOrdersList();
        startKdsLiveTimers();
    } else {
        panel?.classList.remove("view-orders-active");
        clearInterval(kdsTimerInterval);
    }
}

function switchMobileView(targetView) {
    $(".mobile-tab-btn").removeClass("active");
    $(`.mobile-tab-btn[data-view="${targetView}"]`).addClass("active");

    const panel = document.getElementById("menu-panel");
    if (!panel) return;

    if (targetView === "cart") {
        closeMobileDrawer();
    } else if (targetView === "menu") {
        switchLeftPanelView("menu");
        panel.classList.add("mobile-drawer-open");
    } else if (targetView === "orders") {
        switchLeftPanelView("orders");
        panel.classList.add("mobile-drawer-open");
    }
}

// ============================================================
// DATE ROLLOVER & BACKGROUND SYNC CONTROLLER
// ============================================================
let currentBusinessDate = getLocalizedDateString();
let kdsBackgroundPollInterval = null;

/**
 * Returns YYYY-MM-DD for the tenant's configured timezone
 */
function getLocalizedDateString() {
    const tz = typeof window.getAppTimezone === "function" ? window.getAppTimezone() : "Asia/Jakarta";
    try {
        return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
    } catch (e) {
        return new Date().toISOString().slice(0, 10);
    }
}

/**
 * Checks if the day has changed past midnight.
 * If yes, purges yesterday's cached orders and fetches today's fresh list.
 */
function checkMidnightRollover() {
    const todayStr = getLocalizedDateString();
    if (todayStr !== currentBusinessDate) {
        console.warn(`🌅 [POS] Midnight rollover detected: ${currentBusinessDate} -> ${todayStr}. Refreshing today's orders...`);
        currentBusinessDate = todayStr;
        
        // Purge yesterday's in-memory orders
        posOrdersCache = [];
        openBillsCache = [];
        
        // If an unpaid order was loaded from yesterday, release it
        if (pos.loadedOrder && !pos.cart.some(i => i.isNewAddition)) {
            pos.clearCart(true);
        }

        fetchPosOrdersList(true);
        fetchOpenBills(false);
    }
}

/**
 * 15-second backup interval for missed Socket.IO events & midnight rollover
 */
function startKdsBackgroundPolling(intervalMs = 15000) {
    if (kdsBackgroundPollInterval) clearInterval(kdsBackgroundPollInterval);

    kdsBackgroundPollInterval = setInterval(async () => {
        // 1. Check if the calendar date changed past midnight
        checkMidnightRollover();

        // 2. Avoid re-rendering over staff if they are currently typing a search query
        const isSearching = Boolean($("#orders-kds-search-input").val()?.trim());
        if (isSearching) return;

        // 3. Silently fetch latest order updates (missed sockets backup)
        await fetchPosOrdersList(true);
        await fetchOpenBills(false);
    }, intervalMs);
}

async function fetchPosOrdersList(isSilent = false) {
    const branch = window.form?.data?.branch || branchName || "b01";
    const refreshBtn = document.querySelector("#orders-kds-refresh-btn .material-icons");
    
    // Only animate the icon if staff manually clicked refresh
    if (!isSilent && refreshBtn) refreshBtn.classList.add("spin");

    try {
        const response = await fetch(`${host}/endpoint/orders?branch=${encodeURIComponent(branch)}`, {
            method: "GET",
            headers: {
                "Content-Type": "application/json",
                "tenant": "dynamo",
                "Authorization": "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
            }
        });

        if (!response.ok) throw new Error("Failed to fetch orders");
        const result = await response.json();

        const orders = Array.isArray(result?.data) ? result.data : (result?.orders || []);
        posOrdersCache = orders;

        // Keep cart loaded order in sync if modified in kitchen/KDS
        if (pos.loadedOrder) {
            const currentId = String(pos.loadedOrder._id || pos.loadedOrder.id || "");
            const matched = posOrdersCache.find((o) => String(o._id || o.id) === currentId);
            if (matched) {
                pos.loadedOrder.paymentStatus = matched.paymentStatus;
                pos.loadedOrder.status = matched.status;
                pos.updateCartHeaderStatus();
                pos.updateCartActionButtons();
            }
        }

        updateKdsCounts(posOrdersCache);
        renderKdsOrdersGrid();
    } catch (err) {
        console.error("KDS orders fetch failed:", err);
    } finally {
        if (!isSilent && refreshBtn) refreshBtn.classList.remove("spin");
    }
}

function updateKdsCounts(orders) {
    let countActive = 0;
    let countReady = 0;
    let countUnpaid = 0;
    let countPast = 0;

    orders.forEach((o) => {
        const status = String(o.status || o.prepStatus || "New").toLowerCase();
        const isPaid = isPaidPaymentStatus(o.paymentStatus);
        const isClosed = status === "closed";
        const isCancelled = status === "cancelled";

        if (!isPaid && !isCancelled && !isClosed) {
            countUnpaid++;
        }

        const isServed = status === "served" || status === "completed" || status === "settled";
        const isFinished = isClosed || isCancelled || (isServed && isPaid);
        if (!isFinished) {
            countActive++;
        }

        if (status === "ready") {
            countReady++;
        } else if (status === "completed" || status === "settled" || isClosed || isCancelled || (status === "served" && isPaid)) {
            countPast++;
        }
    });

    $("#kds-count-all").text(orders.length);
    $("#kds-count-active").text(countActive);
    $("#kds-count-ready").text(countReady);
    $("#kds-count-unpaid").text(countUnpaid);
    $("#kds-count-past").text(countPast);

    const badgeReady = document.getElementById("header-badge-ready");
    const badgeUnpaid = document.getElementById("header-badge-unpaid");
    const badgeActive = document.getElementById("header-badge-active");
    const mobBadgeReady = document.getElementById("mobile-badge-ready");
    const mobBadgeUnpaid = document.getElementById("mobile-badge-unpaid");
    const mobBadgeActive = document.getElementById("mobile-badge-active");

    // Desktop
    if (badgeReady) {
        if (countReady > 0) {
            badgeReady.textContent = countReady;
            badgeReady.style.setProperty("display", "inline-flex", "important");
        } else {
            badgeReady.style.setProperty("display", "none", "important");
        }
    }
    if (badgeUnpaid) {
        if (countUnpaid > 0) {
            badgeUnpaid.textContent = countUnpaid;
            badgeUnpaid.style.setProperty("display", "inline-flex", "important");
        } else {
            badgeUnpaid.style.setProperty("display", "none", "important");
        }
    }
    if (badgeActive) {
        if (countActive > 0 && countReady === 0) {
            badgeActive.textContent = countActive;
            badgeActive.style.setProperty("display", "inline-flex", "important");
        } else {
            badgeActive.style.setProperty("display", "none", "important");
        }
    }

    // Mobile
    if (mobBadgeReady) {
        if (countReady > 0) {
            mobBadgeReady.textContent = countReady;
            mobBadgeReady.style.setProperty("display", "inline-flex", "important");
        } else {
            mobBadgeReady.style.setProperty("display", "none", "important");
        }
    }
    if (mobBadgeUnpaid) {
        if (countUnpaid > 0) {
            mobBadgeUnpaid.textContent = countUnpaid;
            mobBadgeUnpaid.style.setProperty("display", "inline-flex", "important");
        } else {
            mobBadgeUnpaid.style.setProperty("display", "none", "important");
        }
    }
    if (mobBadgeActive) {
        if (countActive > 0 && countReady === 0) {
            mobBadgeActive.textContent = countActive;
            mobBadgeActive.style.setProperty("display", "inline-flex", "important");
        } else {
            mobBadgeActive.style.setProperty("display", "none", "important");
        }
    }
}

function renderKdsOrdersGrid() {
    const container = document.getElementById("orders-cards-grid");
    if (!container) return;

    const searchTerm = ($("#orders-kds-search-input").val() || "").trim().toLowerCase();

    const filtered = posOrdersCache.filter((order) => {
        const status = String(order.status || order.prepStatus || "New").toLowerCase();
        const isPaid = isPaidPaymentStatus(order.paymentStatus);
        const isClosed = status === "closed";
        const isCancelled = status === "cancelled";

        if (kdsActiveFilter === "active") {
            const isServed = status === "served" || status === "completed" || status === "settled";
            const isFinished = isClosed || isCancelled || (isServed && isPaid);
            if (isFinished) return false;
        } else if (kdsActiveFilter === "ready") {
            if (status !== "ready") return false;
        } else if (kdsActiveFilter === "unpaid") {
            if (isPaid || isCancelled || isClosed) return false;
        } else if (kdsActiveFilter === "past") {
            const isFinished = status === "completed" || status === "settled" || isClosed || isCancelled || (status === "served" && isPaid);
            if (!isFinished) return false;
        }

        if (searchTerm) {
            const orderNo = String(order.orderNo || "").toLowerCase();
            const tableNo = String(order.tableNo || "").toLowerCase();
            const customer = String(order.createdBy || order.customerName || "").toLowerCase();
            if (!orderNo.includes(searchTerm) && !tableNo.includes(searchTerm) && !customer.includes(searchTerm)) {
                return false;
            }
        }
        return true;
    });
    
    filtered.sort((a, b) => {
        const timeA = new Date(a.orderTime || a.createdTime || 0).getTime();
        const timeB = new Date(b.orderTime || b.createdTime || 0).getTime();
        return timeB - timeA;
    });

    if (!filtered.length) {
        container.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:50px 10px;color:#94a3b8;">
        <span class="material-icons" style="font-size:48px;display:block;margin-bottom:8px;">check_circle_outline</span>
        No orders match current filter
      </div>
    `;
        return;
    }

    const now = Date.now();

    container.innerHTML = filtered.map((order) => {
        const orderTime = new Date(order.orderTime || order.createdTime || now).getTime();
        const diffMs = Math.max(0, now - orderTime);
        const totalMinutes = Math.floor(diffMs / 60000);
        const totalHours = Math.floor(totalMinutes / 60);
        const remainingMinutes = totalMinutes % 60;
        const remainingSecs = Math.floor((diffMs % 60000) / 1000);

        let timeDisplay = totalHours > 0 ? `${totalHours}h ${remainingMinutes}m` : `${totalMinutes}m ${remainingSecs}s`;

        const prepStatus = String(order.status || order.prepStatus || "New");
        const prepStatusLower = prepStatus.toLowerCase();
        const isReady = prepStatusLower === "ready";
        const isServed = prepStatusLower === "served";
        const isCompleted = prepStatusLower === "completed" || prepStatusLower === "settled";
        const isClosed = prepStatusLower === "closed";
        const isCancelled = prepStatusLower === "cancelled";

        const isOrderFinalized = isReady || isServed || isCompleted || isClosed || isCancelled;

        let agingClass = "";
        if (!isOrderFinalized) {
            if (totalMinutes >= 5) {
                agingClass = "aging-alert";
            } else if (totalMinutes >= 3) {
                agingClass = "aging-warning";
            }
        }

        const isPaid = isPaidPaymentStatus(order.paymentStatus);
        const paymentMethod = formatPaymentMethodLabel(order.paymentMethod, order.paymentStatus);
        const paymentLabel = isPaid ? `PAID • ${paymentMethod}` : "UNPAID";
        const paymentClass = isPaid ? "kds-pay-paid" : "kds-pay-unpaid";

        let prepBadgeClass = "kds-status-new";
        if (prepStatusLower.includes("prep")) prepBadgeClass = "kds-status-prep";
        else if (isReady) prepBadgeClass = "kds-status-ready";
        else if (isServed) prepBadgeClass = "kds-status-served";
        else if (isCompleted) prepBadgeClass = "kds-status-completed";
        else if (isClosed || isCancelled) prepBadgeClass = "kds-status-closed";

        let borderClass = "card-border-prep";
        if (isReady) borderClass = "card-border-ready";
        else if (isClosed || isCancelled) borderClass = "card-border-closed";

        const itemsSummary = (order.items || []).map((i) => `
      <div class="kds-item-line">
        <span>${i.quantity || 1}x ${escapeHtml(i.name)}</span>
      </div>
      ${i.selections?.length ? `<div class="kds-item-mods">+ ${escapeHtml(i.selections.map(s => s.name).join(", "))}</div>` : ""}
    `).join("");

        return `
      <div class="order-kds-card ${borderClass} ${agingClass}" data-id="${order._id}">
        <div class="kds-card-header">
          <div class="kds-order-no">
            #${escapeHtml(order.orderNo || "—")}
            <span class="kds-table-pill">${escapeHtml(order.tableNo || "POS")}</span>
          </div>
          
          <div class="kds-header-right">
            <span class="kds-payment-pill ${paymentClass}">
              <span class="material-icons">${isPaid ? "check_circle" : "error_outline"}</span>
              ${escapeHtml(paymentLabel)}
            </span>

            <div class="kds-timer-badge" title="Elapsed Time">
              <span class="material-icons" style="font-size:13px;">schedule</span>
              <span class="kds-timer-text">${timeDisplay}</span>
            </div>
          </div>
        </div>

        <div class="kds-card-body">
          ${itemsSummary}
        </div>

        <div class="kds-card-footer">
          <div class="kds-status-wrapper">
            <span class="kds-status-pill ${prepBadgeClass}">${escapeHtml(prepStatus)}</span>
          </div>

          <div class="kds-footer-actions">
            ${!isOrderFinalized ? `
              <button type="button" class="btn-kds-action btn-kds-mark-ready" data-order-id="${order._id}" title="Mark as Ready">
                <span class="material-icons">restaurant</span> Mark Ready
              </button>
            ` : ""}

            ${isReady ? `
              <button type="button" class="btn-kds-action btn-kds-mark-served" data-order-id="${order._id}" title="Mark as Served">
                <span class="material-icons">done_all</span> Mark Served
              </button>
            ` : ""}

            <button type="button" class="btn-kds-action btn-kds-load" data-order-id="${order._id}" title="Load order into cart">
              <span class="material-icons">input</span> Load
            </button>
          </div>
        </div>
      </div>
    `;
    }).join("");

    container.querySelectorAll(".btn-kds-mark-ready").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
            e.stopPropagation();
            await updateOrderStatusApi(btn.dataset.orderId, "Ready");
        });
    });

    container.querySelectorAll(".btn-kds-mark-served").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
            e.stopPropagation();
            await updateOrderStatusApi(btn.dataset.orderId, "Served");
        });
    });

    container.querySelectorAll(".btn-kds-load").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const targetOrder = posOrdersCache.find((o) => String(o._id) === String(btn.dataset.orderId));
            if (targetOrder) {
                loadOrderIntoPos(targetOrder);
                showToast(`Loaded Order #${targetOrder.orderNo}`, "info");
                if (window.innerWidth <= 768) switchMobileView("cart");
            }
        });
    });

    container.querySelectorAll(".order-kds-card").forEach((card) => {
        card.addEventListener("click", () => {
            const targetOrder = posOrdersCache.find((o) => String(o._id) === String(card.dataset.id));
            if (targetOrder) {
                loadOrderIntoPos(targetOrder);
                showToast(`Loaded Order #${targetOrder.orderNo}`, "info");
                if (window.innerWidth <= 768) switchMobileView("cart");
            }
        });
    });
}

async function updateOrderStatusApi(orderId, nextStatus) {
    try {
        const response = await fetch(`${host}/endpoint/order`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                "tenant": "dynamo",
                "Authorization": "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
            },
            body: JSON.stringify({
                _id: orderId,
                requestType: "updateStatus",
                status: nextStatus
            })
        });

        if (!response.ok) throw new Error("Status update failed");
        showToast(`Order marked as ${nextStatus}!`, "success");
        fetchPosOrdersList();
    } catch (err) {
        showToast("Failed to update status", "error");
    }
}

function startKdsLiveTimers() {
    clearInterval(kdsTimerInterval);
    kdsTimerInterval = setInterval(() => {
        if (currentLeftPanelView === "orders") {
            renderKdsOrdersGrid();
        }
    }, 1000);
}

function openMobileDrawer(targetView = "menu") {
    switchMobileView(targetView);
}

function closeMobileDrawer() {
    const panel = document.getElementById("menu-panel");
    if (panel) panel.classList.remove("mobile-drawer-open");
}

// ============================================================
// DYNAMIC CURRENCY & LOCALE FORMATTING ENGINE
// ============================================================
const ZERO_DECIMAL_CURRENCIES = ['IDR', 'JPY', 'VND', 'KRW', 'TWD', 'THB', 'HUF'];

const CURRENCY_SYMBOLS = {
    'IDR': 'Rp ',
    'SGD': 'S$',
    'USD': '$',
    'EUR': '€',
    'GBP': '£',
    'JPY': '¥',
    'MYR': 'RM ',
    'THB': '฿',
    'TWD': 'NT$',
    'VND': '₫',
    'PHP': '₱',
    'CNY': '¥'
};

window.getAppCurrencyCode = function () {
    const companyCurrency = window.form?.data?.paymentDetails?.company?.[0]?.currency;
    const paymentCurrency = window.form?.data?.paymentDetails?.currency;
    return (companyCurrency || paymentCurrency || 'USD').toUpperCase();
};

window.getAppCurrencySymbol = function () {
    const code = window.getAppCurrencyCode();
    return CURRENCY_SYMBOLS[code] !== undefined ? CURRENCY_SYMBOLS[code] : (code + ' ');
};

window.isZeroDecimalCurrency = function () {
    const code = window.getAppCurrencyCode();
    return ZERO_DECIMAL_CURRENCIES.includes(code);
};

window.formatCurrency = function (amount, includeSymbol = true) {
    const val = parseFloat(amount) || 0;
    const isZeroDecimal = window.isZeroDecimalCurrency();
    const symbol = includeSymbol ? window.getAppCurrencySymbol() : '';

    if (isZeroDecimal) {
        const formatted = Math.round(val).toLocaleString('id-ID');
        return `${symbol}${formatted}`;
    } else {
        const formatted = val.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
        return `${symbol}${formatted}`;
    }
};

const formatCurrency = window.formatCurrency;

// ============================================================
// DYNAMIC TAX & SERVICE CHARGE HELPERS
// ============================================================
window.getServiceChargeRate = function () {
    const pd = window.form?.data?.paymentDetails || {};
    const company = pd.company?.[0] || {};
    const rate = pos?.loadedOrder?.billing?.serviceChargeRate
        ?? pd.serviceChargeRate
        ?? company.serviceChargeRate
        ?? 0;
    return parseFloat(rate) || 0;
};

window.getTaxRate = function () {
    const pd = window.form?.data?.paymentDetails || {};
    const company = pd.company?.[0] || {};
    const rate = pos?.loadedOrder?.billing?.taxRate
        ?? pd.taxRate
        ?? company.taxRate
        ?? 0;
    return parseFloat(rate) || 0;
};

window.getTaxLabel = function () {
    const pd = window.form?.data?.paymentDetails || {};
    const company = pd.company?.[0] || {};
    return pos?.loadedOrder?.billing?.taxLabel
        || pd.taxLabel
        || company.taxLabel
        || "Tax";
};

function getCompanyDisplayName() {
    const raw = paymentDetails.company || paymentDetails.name;
    if (typeof raw === "string" && raw.trim()) return raw.trim();
    if (raw && typeof raw === "object") {
        return String(raw.name || raw.title || raw.label || raw.en || "").trim();
    }
    return branchName || "POS";
}

function getBranchAddressHtml() {
    const address = paymentDetails.addresses?.[0] || {};
    const lines = [address.address1, address.address2, address.city, address.addressCountry].filter(
        (v) => v && String(v).trim()
    );
    return lines.map((line) => escapeHtml(line)).join("<br>");
}

function getBranchDisplayName(order) {
    const address = paymentDetails.addresses?.[0] || {};
    return order?.branch || address.branch || branchName || "";
}

function formatOrderMode(mode) {
    return String(mode || "dine_in").replace(/_/g, " ").toUpperCase();
}

function formatPaymentMethodLabel(method, paymentLabel) {
    const m = String(method || "").toLowerCase();
    if (m === "pay_later" || paymentLabel === "unpaid") return "Pay Later";
    if (m === "cash") return "Cash";
    if (m === "external_edc" || m === "edc") return "EDC / Card";
    if (m === "credit_card" || m === "card") return "Card";
    if (m === "qr" || m === "omise" || m === "midtrans" || m === "xendit") return "QR";
    if (paymentLabel === "paid") return "Paid";
    return method ? String(method) : "—";
}

function isPayLaterReceipt(paymentLabel, paymentMethod) {
    return paymentLabel === "unpaid" || String(paymentMethod || "").toLowerCase() === "pay_later";
}

function isPaidPaymentStatus(status) {
    const value = String(status || "").trim().toLowerCase();
    return value === "paid" || value === "success" || value === "settlement";
}

// ============================================================
// OPEN BILLS DROPDOWN & FETCH
// ============================================================
let openBillsCache = [];

async function fetchOpenBills(showDropdownAfter = true) {
    const branch = window.form?.data?.branch || branchName || "b01";
    const indicator = document.getElementById("lookup-loading-indicator");
    if (indicator) indicator.classList.add("active");

    try {
        const response = await fetch(host + "/endpoint/open-bills", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "tenant": "dynamo",
                "Authorization": "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
            },
            body: JSON.stringify({ branch: branch })
        });

        if (!response.ok) throw new Error("Failed to load open bills");
        const result = await response.json();
        const rawBills = Array.isArray(result?.data) ? result.data : [];
        openBillsCache = rawBills.filter(bill => isOpenTabEligible(bill));

        renderOpenBillsDropdown(document.getElementById("quick-lookup-input")?.value || "");

        if (showDropdownAfter) {
            showOpenBillsDropdown();
        }
        
        //if (!pos.loadedOrder && pos.cart.length === 0 && pos.tableNumber) {
        //    checkTableOpenTab(pos.tableNumber);
        //}
    } catch (err) {
        console.error("Open bills fetch failed:", err);
    } finally {
        if (indicator) indicator.classList.remove("active");
    }
}

function renderOpenBillsDropdown(filterTerm = "") {
    const container = document.getElementById("open-bills-list");
    if (!container) return;

    const term = filterTerm.trim().toLowerCase();
    const bills = openBillsCache.filter((bill) => {
        if (!term) return true;
        const orderNo = String(bill.orderNo || "").toLowerCase();
        const tableNo = String(bill.tableNo || "").toLowerCase();
        return orderNo.includes(term) || tableNo.includes(term);
    });

    if (!bills.length) {
        container.innerHTML = `<div class="open-bills-empty">No unpaid orders found</div>`;
        return;
    }

    container.innerHTML = bills
        .map((bill) => {
            const orderNo = escapeHtml(bill.orderNo || "—");
            const tableNo = escapeHtml(bill.tableNo || "POS");
            const grandTotal = formatCurrency(bill.billing?.grandTotal ?? 0);
            const itemCount = (bill.items || []).reduce((sum, i) => sum + (i.quantity || 1), 0);
            const timeStr = bill.orderTime ? new Date(bill.orderTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "";

            return `
        <div class="open-bill-item" data-id="${bill._id}">
          <div class="open-bill-main">
            <span class="open-bill-order-no">
              ${orderNo}
              <span class="open-bill-table">${tableNo}</span>
            </span>
            <span class="open-bill-meta">${itemCount} item(s) &bull; ${timeStr}</span>
          </div>
          <div class="open-bill-total">${grandTotal}</div>
        </div>
      `;
        })
        .join("");

    container.querySelectorAll(".open-bill-item").forEach((itemEl) => {
        itemEl.addEventListener("click", () => {
            const billId = itemEl.dataset.id;
            const selectedBill = openBillsCache.find((b) => String(b._id) === String(billId));
            if (selectedBill) {
                loadOrderIntoPos(selectedBill);
                hideOpenBillsDropdown();
                const input = document.getElementById("quick-lookup-input");
                if (input) input.value = "";
            }
        });
    });
}

function showOpenBillsDropdown() {
    const dropdown = document.getElementById("open-bills-dropdown");
    if (dropdown) dropdown.style.display = "flex";
}

function hideOpenBillsDropdown() {
    const dropdown = document.getElementById("open-bills-dropdown");
    if (dropdown) dropdown.style.display = "none";
}

function removeOrderFromOpenBillsCache(orderIdOrNo) {
    if (!orderIdOrNo) return;
    const target = String(orderIdOrNo).toLowerCase();
    openBillsCache = openBillsCache.filter((bill) => {
        const id = String(bill._id || bill.id || "").toLowerCase();
        const orderNo = String(bill.orderNo || "").toLowerCase();
        return id !== target && orderNo !== target;
    });
    renderOpenBillsDropdown(document.getElementById("quick-lookup-input")?.value || "");
}

window.isOrderLocked = function (order = pos?.loadedOrder) {
    if (!order) return false;
    const status = String(order.status || order.prepStatus || "").toLowerCase();
    const isPaid = isPaidPaymentStatus(order.paymentStatus || order.payment_status);
    return isPaid || status === "closed" || status === "cancelled";
};

function isOpenTabEligible(order) {
    if (!order) return false;

    // 1. Exclude paid, closed, or cancelled orders
    const isPaid = isPaidPaymentStatus(order.paymentStatus || order.payment_status);
    const status = String(order.status || order.prepStatus || "").toLowerCase();
    if (isPaid || status === "closed" || status === "cancelled") return false;

    // 2. Exclude Kiosk orders explicitly by source
    const source = String(order.source || "").toLowerCase().trim();
    if (source === "kiosk") return false;

    // 3. Tab ID requirement: Must have a valid non-empty string tabId
    const tabId = order.tabId;
    if (tabId === null || tabId === undefined || String(tabId).trim() === "") {
        return false;
    }

    return true;
}

/**
 * Checks if table has an active open tab.
 * If yes, pulls existing rounds into cart and prepares state for Round N.
 */
function checkTableOpenTab(tableNo) {
    if (!tableNo || tableNo === "Takeaway" || String(tableNo).trim() === "") {
        pos.isCreatingNewRound = false;
        pos.tabOrders = [];
        pos.loadedOrder = null;
        const roundsBar = document.getElementById("cart-tab-rounds-bar");
        if (roundsBar) roundsBar.style.display = "none";
        pos.updateCartHeaderStatus();
        pos.updateCartActionButtons();
        return false;
    }

    const cleanTable = String(tableNo).trim().toLowerCase();

    // Pool from open bills and cached orders
    let pool = Array.isArray(openBillsCache) ? [...openBillsCache] : [];
    if (Array.isArray(posOrdersCache)) {
        posOrdersCache.forEach((po) => {
            if (!pool.some((b) => String(b._id || b.id) === String(po._id || po.id))) {
                pool.push(po);
            }
        });
    }

    const activeRounds = pool.filter((b) => {
        // Must be an eligible open tab (non-kiosk, unpaid, non-empty tabId)
        if (!isOpenTabEligible(b)) return false;

        return String(b.tableNo || "").trim().toLowerCase() === cleanTable;
    });

    const roundsBar = document.getElementById("cart-tab-rounds-bar");
    const tabBadge = document.getElementById("cart-tab-badge");

    if (activeRounds.length > 0) {
        // Sort rounds chronologically
        activeRounds.sort((a, b) => (a.roundNo || a.orderRound || 1) - (b.roundNo || b.orderRound || 1));

        pos.loadedOrder = activeRounds[0];
        pos.tabOrders = activeRounds;
        pos.selectedRoundIds = new Set(activeRounds.map((r) => String(r._id || r.id)));
        pos.isCreatingNewRound = true;

        const nextRoundNo = activeRounds.length + 1;

        if (tabBadge) tabBadge.textContent = `Table ${pos.loadedOrder.tableNo} • Round ${nextRoundNo} (Adding)`;
        if (roundsBar) roundsBar.style.display = "flex";

        renderCartRoundChips();
        pos.syncTabCartItems(); // ⚡ Pulls Rounds 1 & 2 items into the cart

        pos.updateCartHeaderStatus();
        pos.updateCartActionButtons();
        return true;
    } else {
        pos.isCreatingNewRound = false;
        pos.tabOrders = [];
        pos.loadedOrder = null;
        if (roundsBar) roundsBar.style.display = "none";

        pos.updateCartHeaderStatus();
        pos.updateCartActionButtons();
        return false;
    }
}

// ============================================================
// POS STATE CLASS
// ============================================================
class POSState {
    constructor() {
        this.cart = [];
        this.currentCategory = null;
        this.tableNumber = "T-01";
        this.orderNumber = 0;
        this.language = language;
        this.paymentGateway = paymentDetails.payment_gateway_preference || "xendit";
        this.loadedOrder = null;
        this.tabOrders = [];
        this.selectedRoundIds = new Set();
    }

    addItem(item, selections = [], options = [], quantity = 1, notes = "", selectedSize = null) {
        // ⚡ If cart is empty and not already attached to an order, check if table has an open tab
        if (!this.loadedOrder && this.cart.length === 0 && this.tableNumber) {
            checkTableOpenTab(this.tableNumber);
        }

        if (window.isOrderLocked(this.loadedOrder) && !this.isCreatingNewRound) {
            showToast(`Order #${this.loadedOrder.orderNo || ''} is ${this.loadedOrder.paymentStatus || 'Closed'}. Tap "Exit Tab" to start a new order.`, "warning");
            return;
        }

        // Determine round number
        const nextRoundNo = this.isCreatingNewRound
            ? (this.tabOrders?.length || 1) + 1
            : (this.loadedOrder?.roundNo || 1);

        console.log("🛒 Adding item:", item.name, "x" + quantity, "Round:", nextRoundNo);

        let basePrice = parseFloat(item.price) || 0;
        let sizePrice = selectedSize && selectedSize.sizePrice ? parseFloat(selectedSize.sizePrice) || 0 : 0;
        const optionsPrice = options.reduce((sum, opt) => sum + (parseFloat(opt.price || opt.itemPrice) || 0), 0);
        const selectionsPrice = selections.reduce((sum, s) => sum + (parseFloat(s.price || s.itemPrice) || 0), 0);
        const finalPrice = basePrice + sizePrice + optionsPrice + selectionsPrice;

        const comboKey = JSON.stringify({
            id: item._id,
            roundNo: nextRoundNo,
            selections: selections.map((s) => s._id || s.name).sort(),
            options: options.map((o) => o.name).sort(),
            size: selectedSize ? selectedSize.size : null
        });

        const existingItem = this.cart.find(
            (cartItem) =>
                JSON.stringify({
                    id: cartItem._id,
                    roundNo: cartItem.roundNo || 1,
                    selections: (cartItem.selections || []).map((s) => s._id || s.name).sort(),
                    options: (cartItem.options || []).map((o) => o.name).sort(),
                    size: cartItem.selectedSize ? cartItem.selectedSize.size : null
                }) === comboKey
        );

        if (existingItem) {
            existingItem.quantity += quantity;
        } else {
            this.cart.push({
                ...item,
                quantity: quantity,
                roundNo: nextRoundNo,
                isNewAddition: true,
                selections: selections || [],
                options: options || [],
                notes: notes || "",
                selectedSize: selectedSize,
                actualPrice: finalPrice,
                displayName: getLocalizedName(item),
                isCustom: false
            });
        }
        this.updateUI();
    }

    addCustomItem(name, price, quantity = 1, category = "Custom", notes = "") {
        if (window.isOrderLocked(this.loadedOrder)) {
            showToast(`Order #${this.loadedOrder.orderNo || ''} is locked. Tap "Reset" to start a new order.`, "warning");
            return;
        }

        console.log("📝 Adding custom item:", name, "x" + quantity);

        const customItem = {
            _id: "custom_" + Date.now(),
            name: name,
            price: parseFloat(price) || 0,
            category: category,
            code: "CUSTOM",
            image: "📝",
            prepStation: "custom",
            isCustom: true,
            notes: notes || "",
            actualPrice: parseFloat(price) || 0,
            displayName: name,
            itemCode: "CUSTOM"
        };

        const existingItem = this.cart.find(
            (cartItem) => cartItem.isCustom && cartItem.name === name && cartItem.actualPrice === parseFloat(price)
        );

        if (existingItem) {
            existingItem.quantity += quantity;
        } else {
            this.cart.push({ ...customItem, quantity: quantity });
        }
        this.updateUI();
    }

    removeItem(index) {
        if (this.cart[index] && this.cart[index].quantity > 1) {
            this.cart[index].quantity -= 1;
        } else if (this.cart[index]) {
            this.cart.splice(index, 1);
        }
        this.updateUI();
    }

    clearCart(detachTable = true) {
        this.cart = [];
        this.loadedOrder = null;
        this.tabOrders = [];
        this.isCreatingNewRound = false;
        this.selectedRoundIds.clear();

        if (detachTable) {
            this.tableNumber = "T-01";
            const tableInput = document.getElementById("table-number");
            if (tableInput) tableInput.value = "T-01";
        }

        const tabRoundsBar = document.getElementById("cart-tab-rounds-bar");
        if (tabRoundsBar) tabRoundsBar.style.display = "none";

        const tabBadge = document.getElementById("cart-tab-badge");
        if (tabBadge) tabBadge.textContent = "";

        const roundsList = document.getElementById("cart-tab-rounds-list");
        if (roundsList) roundsList.innerHTML = "";

        this.updateUI();
    }

    syncTabCartItems() {
        if (!this.tabOrders || this.tabOrders.length === 0) return;

        // Preserve any draft items added for the new round
        const draftAdditions = this.cart.filter((item) => item.isNewAddition);

        this.cart = [];

        // 1. Load items from all selected existing rounds
        const activeOrders = this.tabOrders.filter((o) =>
            this.selectedRoundIds.has(String(o._id || o.id))
        );

        activeOrders.forEach((order) => {
            const rNo = order.roundNo || order.orderRound || 1;
            (order.items || []).forEach((item) => {
                this.cart.push({
                    _id: item.id || item._id || "item_" + Date.now(),
                    orderId: String(order._id || order.id),
                    orderNo: order.orderNo,
                    roundNo: rNo,
                    name: item.name,
                    displayName: item.name,
                    actualPrice: parseFloat(item.finalPrice) || 0,
                    quantity: item.quantity || 1,
                    selectedSize: item.selectedSize
                        ? typeof item.selectedSize === "object"
                            ? item.selectedSize
                            : { size: item.selectedSize }
                        : null,
                    selections: (item.selections || []).map((s) => ({
                        name: s.name || "",
                        itemPrice: parseFloat(s.addPrice || s.itemPrice) || 0,
                        _id: s.selectionId || s._id || "",
                        itemCode: s.itemCode || "",
                        prepStatus: s.prepStatus || ""
                    })),
                    options: (item.options || []).map((o) => ({
                        name: o.name || "",
                        price: parseFloat(o.addPrice || o.price) || 0,
                        group: o.group || "",
                        _id: o.optionId || o._id || ""
                    })),
                    notes: item.notes || "",
                    itemCode: item.itemCode || "",
                    prepStation: item.prepStation || "",
                    isCustom: item.isCustom || false,
                    isNewAddition: false // Existing round items are already committed
                });
            });
        });

        // 2. Re-append new draft items (e.g. Houjicha)
        draftAdditions.forEach((dItem) => this.cart.push(dItem));

        this.updateUI();
    }

    getGrossCartTotal() {
        return this.cart.reduce((sum, item) => sum + (parseFloat(item.actualPrice) || 0) * item.quantity, 0);
    }

    getBillingBreakdown() {
        return window.calculateOrderBilling(this.getGrossCartTotal());
    }

    getSubtotal() {
        return this.getBillingBreakdown().subtotal;
    }

    getServiceCharge() {
        return this.getBillingBreakdown().serviceCharge;
    }

    getTax() {
        return this.getBillingBreakdown().tax;
    }

    getGrandTotal() {
        return this.getBillingBreakdown().grandTotal;
    }

    updateUI() {
        this.renderCart();
        this.updateSummary();
        this.updateCartCount();
        this.updateCartHeaderStatus();
        this.updateCartActionButtons();
    }

    updateCartHeaderStatus() {
        const badge = document.getElementById("cart-loaded-order-badge");
        const orderNoEl = document.getElementById("cart-order-no-display");
        const statusPill = document.getElementById("cart-order-status-pill");
        const titleText = document.getElementById("cart-title-text");
        const tableInput = document.getElementById("table-number");

        if (!badge || !orderNoEl || !statusPill) return;

        if (this.loadedOrder && (this.loadedOrder.orderNo || this.loadedOrder._id)) {
            const orderNo = this.loadedOrder.orderNo || "OR-" + String(this.loadedOrder._id).slice(-4);
            const rawStatus = (this.loadedOrder.paymentStatus || this.loadedOrder.payment_status || "Pending").trim();
            const isPaid = isPaidPaymentStatus(rawStatus);
            const isLocked = window.isOrderLocked(this.loadedOrder);

            badge.style.display = "flex";
            orderNoEl.textContent = `#${orderNo}`;

            statusPill.textContent = isPaid ? "PAID" : rawStatus.toUpperCase();
            statusPill.className = "order-status-pill " + (isPaid ? "paid" : rawStatus.toLowerCase() === "unpaid" ? "unpaid" : "pending");

            if (titleText) titleText.textContent = isPaid ? "Paid Order (Locked)" : "Open Order";

            if (tableInput) {
                tableInput.disabled = isLocked;
                tableInput.style.opacity = isLocked ? "0.6" : "1";
            }
        } else {
            badge.style.display = "none";
            if (titleText) titleText.textContent = "New Order (Draft)";
            if (tableInput) {
                tableInput.disabled = false;
                tableInput.style.opacity = "1";
            }
        }
    }

    updateCartActionButtons() {
        const actionsContainer = document.querySelector(".cart-actions");
        if (!actionsContainer) return;

        const isPaid = this.loadedOrder && isPaidPaymentStatus(this.loadedOrder.paymentStatus || this.loadedOrder.payment_status);
        const isOpenTabLoaded = Boolean(this.loadedOrder || (this.tabOrders && this.tabOrders.length > 0));

        if (isPaid) {
            actionsContainer.style.gridTemplateColumns = "1fr 2fr";
            actionsContainer.innerHTML = `
                <button class="btn-pos btn-reset-cart" id="clear-cart" type="button" title="Start a fresh new order">
                    <span class="material-icons" style="font-size:16px;">restart_alt</span> Reset
                </button>
                <button class="btn-pos btn-print-cart" id="print-loaded-order" type="button" title="Print receipt for this order">
                    <span class="material-icons" style="font-size:16px;">print</span> Print Receipt
                </button>
            `;
        } else if (isOpenTabLoaded) {
            const hasItems = this.cart.length > 0;
            actionsContainer.style.gridTemplateColumns = "1fr 1fr 1.4fr";
            actionsContainer.innerHTML = `
                <button class="btn-pos btn-clear" id="btn-exit-tab" type="button" style="background:#64748b;color:#fff;padding:10px 6px;" title="Exit this table session">
                    <span class="material-icons" style="font-size:16px;">arrow_back</span> Exit
                </button>
                <button class="btn-pos btn-print-cart" id="print-unpaid-bill" type="button" ${hasItems ? "" : "disabled"} style="padding:10px 6px;" title="Print pro-forma bill for customer">
                    <span class="material-icons" style="font-size:16px;">print</span> Bill
                </button>
                <button class="btn-pos btn-checkout" id="checkout-order" type="button" ${hasItems ? "" : "disabled"} style="padding:10px 8px;">
                    <span class="material-icons" style="font-size:16px;">check_circle</span> Checkout
                </button>
            `;
        } else {
            const hasItems = this.cart.length > 0;
            actionsContainer.style.gridTemplateColumns = "1fr 2fr";
            actionsContainer.innerHTML = `
                <button class="btn-pos btn-clear" id="clear-cart" type="button" ${hasItems ? "" : "disabled"}>
                    <span class="material-icons" style="font-size:16px;">delete</span> Clear
                </button>
                <button class="btn-pos btn-checkout" id="checkout-order" type="button" ${hasItems ? "" : "disabled"}>
                    <span class="material-icons" style="font-size:16px;">check_circle</span> Checkout
                </button>
            `;
        }
    }

    renderCart() {
        const container = $("#cart-items");
        if (this.cart.length === 0) {
            container.html(`
                <div style="text-align:center;color:#adb5bd;padding:40px 0;font-size:14px;">
                  <span class="material-icons" style="font-size:48px;display:block;margin-bottom:10px;">shopping_cart</span>
                  No items in cart<br>
                  <span style="font-size:12px;">Click on menu items or use Quick Add</span>
                </div>
            `);
            return;
        }

        const isLocked = window.isOrderLocked(this.loadedOrder);
        const hasMultipleRounds = Boolean(
            (this.tabOrders && this.tabOrders.length > 1) ||
            (this.tabOrders && this.tabOrders.length >= 1 && this.isCreatingNewRound)
        );

        let lastRoundNo = null;
        let html = "";

        this.cart.forEach((item, index) => {
            const price = parseFloat(item.actualPrice) || 0;
            const optionsText = item.options?.length ? item.options.map((o) => o.name).join(", ") : "";
            const selectionsText = item.selections?.length ? item.selections.map((s) => s.name).join(", ") : "";
            const sizeText = item.selectedSize ? item.selectedSize.size : "";
            const isCustom = item.isCustom || false;

            if (hasMultipleRounds && item.roundNo && item.roundNo !== lastRoundNo) {
                lastRoundNo = item.roundNo;
                html += `
                    <div class="cart-round-divider">
                        <span><span class="material-icons" style="font-size:14px;vertical-align:middle;">restaurant</span> Round ${item.roundNo} (#${escapeHtml(item.orderNo || "")})</span>
                        <span>Round Items</span>
                    </div>
                `;
            }

            html += `
            <div class="cart-item ${isCustom ? "custom-item" : ""} ${isLocked ? "cart-item--locked" : ""}" data-index="${index}">
              <div class="item-details">
                <div class="item-name-cart">
                  ${isCustom ? `<span style="font-size:8px;background:#28a745;color:white;padding:1px 6px;border-radius:10px;font-weight:700;margin-right:4px;">CUSTOM</span>` : ""}
                  ${escapeHtml(item.displayName || item.name)}
                </div>
                ${isCustom && item.notes ? `<div class="item-modifiers" style="color:#6c757d;font-style:italic;">📝 ${escapeHtml(item.notes)}</div>` : ""}
                ${sizeText ? `<div class="item-modifiers">📏 Size: ${escapeHtml(sizeText)}</div>` : ""}
                ${optionsText ? `<div class="item-modifiers">🔘 ${escapeHtml(optionsText)}</div>` : ""}
                ${selectionsText ? `<div class="item-modifiers">📦 ${escapeHtml(selectionsText)}</div>` : ""}
                ${item.notes && !isCustom ? `<div class="item-modifiers" style="color:#FF6B35;font-style:italic;">Note: ${escapeHtml(item.notes)}</div>` : ""}
                ${item.itemCode ? `<div class="item-modifiers" style="color:#999;font-size:11px;">${escapeHtml(item.itemCode)}</div>` : ""}
              </div>
              <div class="item-price-cart">${formatCurrency(price)}</div>

              <div class="item-quantity">
                ${!isLocked && !hasMultipleRounds ? `
                  <button class="qty-btn" data-index="${index}" data-action="decrease">−</button>
                  <span class="qty-display">${item.quantity}</span>
                  <button class="qty-btn" data-index="${index}" data-action="increase">+</button>
                ` : `
                  <span class="qty-display-locked" style="font-weight:700;padding:2px 8px;background:#e2e8f0;border-radius:4px;font-size:12px;">x${item.quantity}</span>
                `}
              </div>

              ${!isLocked && !hasMultipleRounds ? `
                <span class="remove-btn" data-index="${index}" data-action="remove">
                  <span class="material-icons">close</span>
                </span>
              ` : ""}
            </div>
            `;
        });

        container.html(html);
    }

    updateSummary() {
        const billing = this.getBillingBreakdown();

        const serviceRow = document.querySelector(".cart-summary .summary-row:nth-child(2) span:first-child");
        if (serviceRow) {
            serviceRow.textContent = `Service Charge (${billing.serviceChargeRate}%)`;
        }

        const taxRow = document.querySelector(".cart-summary .summary-row:nth-child(3) span:first-child");
        if (taxRow) {
            const inclTag = billing.isTaxInclusive ? " (Included)" : "";
            taxRow.textContent = `${billing.taxLabel} (${billing.taxRate}%)${inclTag}`;
        }

        const subtotalLabel = document.querySelector(".cart-summary .summary-row:nth-child(1) span:first-child");
        if (subtotalLabel) {
            subtotalLabel.textContent = billing.isTaxInclusive ? "Subtotal (Before Tax/SC)" : "Subtotal";
        }

        $("#subtotal").text(formatCurrency(billing.subtotal));
        $("#service-charge").text(formatCurrency(billing.serviceCharge));
        $("#tax").text(formatCurrency(billing.tax));
        $("#grand-total").text(formatCurrency(billing.grandTotal));
    }

    updateCartCount() {
        const totalItems = this.cart.reduce((sum, item) => sum + item.quantity, 0);
        $("#cart-count").text(`(${totalItems})`);
        $("#mobile-header-cart-count").text(`(${totalItems})`);
        $("#mobile-nav-cart-count").text(`(${totalItems})`);
    }

    updateCheckoutButton() {
        $("#checkout-order").prop("disabled", this.cart.length === 0);
    }

    generateOrderNo() {
        this.orderNumber++;
        const date = new Date();
        const year = date.getFullYear().toString().slice(-2);
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return `OR${year}${month}${day}-${String(this.orderNumber).padStart(3, "0")}`;
    }
}

// ============================================================
// INITIALIZE POS & LOCALSTORAGE BRIDGE
// ============================================================
const pos = new POSState();
window.pos = pos;

const POS_STORAGE_KEY = "pos_cart_data";
const POS_STATUS_KEY = "pos_status_data";

function savePosStateToLocalStorage() {
    try {
        if (!window.pos) return;

        const cartData = {
            cart: window.pos.cart.map((item) => ({
                _id: item._id,
                name: item.name,
                displayName: item.displayName || item.name,
                price: parseFloat(item.price) || 0,
                actualPrice: parseFloat(item.actualPrice) || 0,
                quantity: item.quantity || 1,
                selections: (item.selections || []).map((s) => ({
                    name: s.name,
                    itemPrice: parseFloat(s.itemPrice || s.price) || 0,
                    _id: s._id || s.id || "",
                    itemCode: s.itemCode || "",
                    prepStatus: s.prepStatus || ""
                })),
                options: (item.options || []).map((o) => ({
                    name: o.name,
                    price: parseFloat(o.price || o.itemPrice) || 0,
                    group: o.group || "",
                    _id: o._id || o.id || ""
                })),
                selectedSize: item.selectedSize || null,
                notes: item.notes || "",
                isCustom: item.isCustom || false,
                isVoucherApplied: item.isVoucherApplied || false,
                voucherId: item.voucherId || null,
                itemCode: item.itemCode || "",
                prepStation: item.prepStation || ""
            })),
            tableNumber: window.pos.tableNumber || "T-01",
            orderNumber: window.pos.orderNumber || 0,
            subtotal: window.pos.getSubtotal(),
            serviceCharge: window.pos.getServiceCharge(),
            tax: window.pos.getTax(),
            grandTotal: window.pos.getGrandTotal(),
            timestamp: Date.now()
        };

        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(cartData));

        const statusData = {
            mode: window.pos.cart.length > 0 ? "active" : "idle",
            itemCount: window.pos.cart.reduce((sum, i) => sum + i.quantity, 0),
            lastUpdate: Date.now()
        };
        localStorage.setItem(POS_STATUS_KEY, JSON.stringify(statusData));
    } catch (e) { }
}

const originalUpdateUI = window.pos.updateUI;
window.pos.updateUI = function () {
    originalUpdateUI.call(this);
    setTimeout(() => savePosStateToLocalStorage(), 50);
};

function wrapPosMethod(methodName) {
    if (typeof window.pos[methodName] !== "function") return;
    const original = window.pos[methodName];
    window.pos[methodName] = function (...args) {
        const result = original.apply(this, args);
        setTimeout(() => savePosStateToLocalStorage(), 50);
        return result;
    };
}

["addItem", "addCustomItem", "removeItem", "clearCart"].forEach(wrapPosMethod);

$(document).on("click", ".qty-btn, .remove-btn", function () {
    setTimeout(() => savePosStateToLocalStorage(), 80);
});

// ============================================================
// RENDER CATEGORIES & MENU ITEMS
// ============================================================
function renderCategories() {
    const container = $("#category-tabs");
    if (!container.length) return;

    if (!categories || categories.length === 0) {
        container.html('<button class="category-tab active">No Categories</button>');
        return;
    }

    const isAllSelected = pos.currentCategory === "all" || pos.currentCategory === null;

    let html = `
    <button class="category-tab all-tab ${isAllSelected ? "active" : ""}" data-category="all">
      <span class="material-icons" style="font-size:16px;">grid_view</span> All
    </button>
  `;

    html += categories
        .map((cat) => {
            const catId = cat.sid;
            const catName = getCategoryName(cat);
            return `
        <button class="category-tab ${catId === pos.currentCategory ? "active" : ""}" data-category="${catId}">
          <span class="material-icons" style="font-size:16px;">${cat.icon || "restaurant"}</span>
          ${escapeHtml(catName)}
        </button>
      `;
        })
        .join("");

    container.html(html);
    checkCategoryScroll();
}

function checkCategoryScroll() {
    const container = document.querySelector(".category-tabs");
    if (!container) return;

    const leftBtn = document.querySelector(".category-scroll-btn.left");
    const rightBtn = document.querySelector(".category-scroll-btn.right");
    if (!leftBtn || !rightBtn) return;

    const isOverflowing = container.scrollWidth > container.clientWidth;
    leftBtn.classList.toggle("visible", isOverflowing);
    rightBtn.classList.toggle("visible", isOverflowing);
}

function scrollCategoryTabs(direction) {
    const container = document.querySelector(".category-tabs");
    if (!container) return;
    container.scrollTo({
        left: container.scrollLeft + direction * 200,
        behavior: "smooth"
    });
}

function renderMenuItems(categoryId, searchTerm = "") {
    const container = $("#menu-grid");
    if (!container.length) return;

    let items = menuItems;

    if (categoryId && categoryId !== "all") {
        items = items.filter((item) => {
            const itemCat = item.category?.value || item.category;
            return String(itemCat) === String(categoryId);
        });
    }

    if (searchTerm && searchTerm.trim() !== "") {
        const term = searchTerm.toLowerCase().trim();
        items = items.filter((item) => {
            const name = getLocalizedName(item).toLowerCase();
            const code = (item.itemCode || "").toLowerCase();
            const desc = getLocalizedDescription(item).toLowerCase();
            return name.includes(term) || code.includes(term) || desc.includes(term);
        });
    }

    if (items.length === 0) {
        container.html(`
      <div style="grid-column:1/-1;text-align:center;padding:40px;color:#adb5bd;">
        <span class="material-icons" style="font-size:48px;display:block;margin-bottom:12px;">search_off</span>
        No items found
        ${searchTerm ? `<br><span style="font-size:13px;">Try a different search term</span>` : ""}
      </div>
    `);
        return;
    }

    container.html(
        items
            .map((item) => {
                const displayName = getLocalizedName(item);
                const imgUrl = item.photo && item.photo.length > 0 ? item.photo[0].url : "";
                const isAvailable = isMenuItemAvailable(item);
                const price = parseFloat(item.price) || 0;
                const isSet = item.type === "set";

                return `
          <div class="menu-item-card ${!isAvailable ? "unavailable" : ""}" data-item-id="${item._id}">
            ${imgUrl
                        ? `<div class="item-image" style="background-image:url('${imgUrl}');background-size:cover;background-position:center;font-size:0;">&nbsp;</div>`
                        : `<div class="item-image">${isSet ? "🍱" : "🍽️"}</div>`
                    }
            <div class="item-name-row">
              <div class="item-name">${escapeHtml(displayName)}</div>
              ${!isAvailable ? `<span class="item-unavailable-badge">Unavailable</span>` : ""}
            </div>
            <div class="item-price">${formatCurrency(price)}</div>
            ${item.itemCode ? `<div class="item-code">${escapeHtml(item.itemCode)}</div>` : ""}
            ${item.prepStation ? `<div class="item-badge">${escapeHtml(item.prepStation)}</div>` : ""}
          </div>
        `;
            })
            .join("")
    );
}

function handleMenuSearch() {
    const input = document.getElementById("menu-search-input");
    const clearBtn = document.getElementById("menu-search-clear");
    const searchTerm = input ? input.value : "";

    if (clearBtn) clearBtn.style.display = searchTerm.length > 0 ? "flex" : "none";
    renderMenuItems(pos.currentCategory || "all", searchTerm);
}

function clearMenuSearch() {
    const input = document.getElementById("menu-search-input");
    const clearBtn = document.getElementById("menu-search-clear");

    if (input) {
        input.value = "";
        if (clearBtn) clearBtn.style.display = "none";
        renderMenuItems(pos.currentCategory || "all", "");
        input.focus();
    }
}

// ============================================================
// MODAL HELPERS & ITEM MODAL
// ============================================================
function createModalInBody() {
    const existingModal = document.getElementById("pos-custom-modal");
    if (existingModal) existingModal.remove();

    const overlay = document.createElement("div");
    overlay.id = "pos-custom-modal";

    const modalContent = document.createElement("div");
    modalContent.className = "pos-modal-content";
    overlay.appendChild(modalContent);
    document.body.appendChild(overlay);

    overlay.addEventListener("click", function (e) {
        if (e.target === this) closeCustomModal();
    });
    return overlay;
}

function showCustomModal(html) {
    let overlay = document.getElementById("pos-custom-modal");
    if (!overlay) overlay = createModalInBody();

    const modalContent = overlay.querySelector(".pos-modal-content");
    if (modalContent) modalContent.innerHTML = html;

    overlay.classList.add("active");
    overlay.style.display = "flex";
    document.body.style.overflow = "hidden";
}

function closeCustomModal() {
    clearOmisePaymentTimers();
    const overlay = document.getElementById("pos-custom-modal");
    if (overlay) {
        overlay.classList.remove("active");
        overlay.style.display = "none";
        const modalContent = overlay.querySelector(".pos-modal-content");
        if (modalContent) modalContent.classList.remove("pos-modal-content--qr");
        document.body.style.overflow = "";
    }
}

function showToast(message, type = "info", duration = 3200) {
    let container = document.getElementById("pos-toast-container");
    if (!container) {
        container = document.createElement("div");
        container.id = "pos-toast-container";
        document.body.appendChild(container);
    }

    const icons = { success: "check_circle", error: "error", warning: "warning", info: "info" };
    const icon = icons[type] || icons.info;

    const toast = document.createElement("div");
    toast.className = "pos-toast pos-toast-" + type;
    toast.innerHTML = `
    <span class="material-icons pos-toast-icon">${icon}</span>
    <div class="pos-toast-message">${String(message).replace(/\n/g, "<br>")}</div>
    <button type="button" class="pos-toast-close"><span class="material-icons">close</span></button>
  `;

    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add("show"));

    const removeToast = () => {
        toast.classList.remove("show");
        setTimeout(() => toast.remove(), 220);
    };

    toast.querySelector(".pos-toast-close")?.addEventListener("click", removeToast);
    if (duration > 0) setTimeout(removeToast, duration);
}

function showItemModal(itemId) {
    const item = menuItems.find((i) => String(i._id) === String(itemId));
    if (!item) {
        showToast("Item not found.", "error");
        return;
    }

    const displayName = getLocalizedName(item);
    const displayPrice = parseFloat(item.price) || 0;
    const hasSizes = item.sizes && item.sizes.length > 1;
    const hasOptionGroups = item.optionGroups && item.optionGroups.length > 0 && item.options && item.options.length > 0;
    const hasSelectionGroups = item.groups && item.groups.length > 0 && item.selections && item.selections.length > 0;

    let modalHtml = `
    <h2 style="margin:0 0 4px;color:#1a1a2e;font-size:20px;font-weight:700;">${escapeHtml(displayName)}</h2>
    <p style="color:#6c757d;margin:0 0 16px;font-size:18px;font-weight:700;">${formatCurrency(displayPrice)}</p>
  `;

    // SIZES
    if (hasSizes) {
        modalHtml += `
      <div style="margin-bottom:14px;">
        <label style="display:block;font-weight:600;margin-bottom:6px;color:#495057;font-size:13px;">Size</label>
        ${item.sizes.map((s, idx) => {
            const sizeName = s.size || "Regular";
            const sizePrice = parseFloat(s.sizePrice) || 0;
            return `
            <div style="display:flex;align-items:center;gap:8px;padding:3px 0;">
              <input type="radio" name="size" value="${idx}" ${idx === 0 ? "checked" : ""} 
                     data-size-name="${escapeHtml(sizeName)}" data-size-price="${sizePrice}">
              <label style="font-size:13px;cursor:pointer;">${escapeHtml(sizeName)} ${sizePrice > 0 ? `(+${formatCurrency(sizePrice)})` : ""}</label>
            </div>
          `;
        }).join("")}
      </div>
    `;
    }

    // OPTION GROUPS
    if (hasOptionGroups) {
        const optionGroups = {};
        item.options.forEach((opt) => {
            let gName = "Default";
            if (typeof opt.optionGroup === "string") gName = opt.optionGroup;
            else if (opt.optionGroup?.value) gName = opt.optionGroup.value;
            else if (opt.optionGroup?.displayName) gName = opt.optionGroup.displayName;
            else if (typeof opt.group === "string") gName = opt.group;
            else if (opt.group?.value) gName = opt.group.value;

            if (!optionGroups[gName]) optionGroups[gName] = [];
            optionGroups[gName].push(opt);
        });

        Object.keys(optionGroups).forEach((groupKey) => {
            const options = optionGroups[groupKey];
            let displayGroupName = groupKey;

            const groupDef = item.optionGroups?.find(
                (g) => g.optionGroupName === groupKey || g.optionGroupDisplayName === groupKey
            );
            if (groupDef?.optionGroupNames) {
                const localized = groupDef.optionGroupNames.find((d) => d.optionGroupLanguage === language || d.optionGroupDisplayNameLanguage === language);
                if (localized?.optionGroupDisplayName) displayGroupName = localized.optionGroupDisplayName;
            }

            modalHtml += `
        <div style="margin-bottom:14px;">
          <label style="display:block;font-weight:600;margin-bottom:6px;color:#495057;font-size:13px;">${escapeHtml(displayGroupName)}</label>
          ${options.map((opt, idx) => {
                const optName = opt.option || opt.name || opt.size || "Default";
                const optPrice = parseFloat(opt.optionPrice || opt.price) || 0;
                const payload = encodeURIComponent(JSON.stringify({
                    name: optName,
                    price: optPrice,
                    group: groupKey,
                    _id: opt._id || opt.id || ""
                }));
                return `
              <div style="display:flex;align-items:center;gap:8px;padding:3px 0;">
                <input type="radio" name="option_group_${groupKey}" value="${payload}" ${idx === 0 ? "checked" : ""} data-price="${optPrice}">
                <label style="font-size:13px;cursor:pointer;">${escapeHtml(optName)} ${optPrice > 0 ? `(+${formatCurrency(optPrice)})` : ""}</label>
              </div>
            `;
            }).join("")}
        </div>
      `;
        });
    }

    // SET SELECTIONS
    if (hasSelectionGroups) {
        const selectionGroups = {};
        item.selections.forEach((sel) => {
            let gName = "Default";
            if (typeof sel.group === "string") gName = sel.group;
            else if (sel.group?.value) gName = sel.group.value;
            else if (sel.group?.label) gName = sel.group.label;
            else if (sel.group?.name) gName = sel.group.name;

            if (!selectionGroups[gName]) selectionGroups[gName] = [];
            selectionGroups[gName].push(sel);
        });

        item.groups.forEach((groupDef) => {
            const groupName = groupDef.selectionGroup || "Default";
            const selections = selectionGroups[groupName] || [];
            if (!selections.length) return;

            let displayGroupName = groupName;
            if (groupDef.selectionGroupNames) {
                const localized = groupDef.selectionGroupNames.find((d) => d.selectionGroupDisplayNameLanguage === language);
                if (localized?.selectionGroupDisplayName) displayGroupName = localized.selectionGroupDisplayName;
            }

            const required = parseInt(groupDef.required, 10) || 0;
            const isMultiple = required > 1;
            const inputType = isMultiple ? "checkbox" : "radio";

            modalHtml += `
        <div style="margin-bottom:14px;" class="modal-selection-group" data-group-name="${escapeHtml(groupName)}" data-required="${required}">
          <label style="display:block;font-weight:600;margin-bottom:6px;color:#495057;font-size:13px;text-transform:uppercase;">
            ${escapeHtml(displayGroupName)}
            ${required > 0 ? `<span style="color:#dc2626;font-weight:700;">* ${isMultiple ? `(Select ${required})` : ""}</span>` : ""}
          </label>
          ${selections.map((sel, idx) => {
                const selName = sel.name || "Item";
                const selPrice = parseFloat(sel.itemPrice || sel.price) || 0;
                const payload = encodeURIComponent(JSON.stringify({
                    selectionId: sel._id || sel.id || sel.item || "",
                    name: selName,
                    itemCode: sel.itemCode || "",
                    prepStatus: sel.prepStatus || "",
                    itemPrice: selPrice
                }));
                const isChecked = !isMultiple && idx === 0 ? "checked" : "";

                return `
              <div style="display:flex;align-items:center;gap:8px;padding:3px 0;">
                <input type="${inputType}" name="selection_group_${escapeHtml(groupName)}" value="${payload}" ${isChecked} data-price="${selPrice}">
                <label style="font-size:13px;cursor:pointer;">${escapeHtml(selName)} ${selPrice > 0 ? `(+${formatCurrency(selPrice)})` : ""}</label>
              </div>
            `;
            }).join("")}
        </div>
      `;
        });
    }

    // QUANTITY & NOTES
    modalHtml += `
    <div style="margin-bottom:14px;">
      <label style="display:block;font-weight:600;margin-bottom:6px;color:#495057;font-size:13px;">Quantity</label>
      <div style="display:flex;align-items:center;gap:12px;">
        <button type="button" class="modal-qty-btn" data-action="minus">−</button>
        <span class="modal-qty-display" style="font-size:18px;font-weight:700;min-width:24px;text-align:center;">1</span>
        <button type="button" class="modal-qty-btn" data-action="plus">+</button>
      </div>
    </div>
    <div style="margin-bottom:18px;">
      <label style="display:block;font-weight:600;margin-bottom:6px;color:#495057;font-size:13px;">Special Notes</label>
      <textarea id="modal-notes-input" style="width:100%;padding:8px 10px;border:1px solid #ced4da;border-radius:6px;min-height:50px;box-sizing:border-box;font-family:inherit;" placeholder="Notes..."></textarea>
    </div>
    <div style="display:flex;gap:12px;margin-top:20px;">
      <button type="button" class="modal-cancel-btn btn-pos btn-clear" style="flex:1;height:42px;">Cancel</button>
      <button type="button" class="modal-add-btn btn-pos btn-checkout" data-item-id="${item._id}" style="flex:1;height:42px;">Add to Cart</button>
    </div>
  `;

    showCustomModal(modalHtml);

    const overlay = document.getElementById("pos-custom-modal");
    if (!overlay) return;

    overlay.querySelectorAll(".modal-selection-group").forEach((groupEl) => {
        const maxRequired = parseInt(groupEl.dataset.required, 10) || 0;
        if (maxRequired > 1) {
            const checkboxes = groupEl.querySelectorAll('input[type="checkbox"]');
            checkboxes.forEach((cb) => {
                cb.addEventListener("change", () => {
                    const checkedCount = groupEl.querySelectorAll('input[type="checkbox"]:checked').length;
                    if (checkedCount > maxRequired) {
                        cb.checked = false;
                        showToast(`You can only select up to ${maxRequired} items.`, "warning");
                    }
                });
            });
        }
    });

    let quantity = 1;
    const qtyDisplay = overlay.querySelector(".modal-qty-display");
    overlay.querySelectorAll(".modal-qty-btn").forEach((btn) => {
        btn.onclick = function (e) {
            e.stopPropagation();
            if (this.dataset.action === "minus" && quantity > 1) quantity--;
            else if (this.dataset.action === "plus") quantity++;
            if (qtyDisplay) qtyDisplay.textContent = quantity;
        };
    });

    const addBtn = overlay.querySelector(".modal-add-btn");
    if (addBtn) {
        addBtn.onclick = function (e) {
            e.stopPropagation();

            let hasValidationError = false;
            overlay.querySelectorAll(".modal-selection-group").forEach((groupEl) => {
                const required = parseInt(groupEl.dataset.required, 10) || 0;
                const gName = groupEl.dataset.groupName;
                const checkedCount = groupEl.querySelectorAll('input:checked').length;
                if (required > 0 && checkedCount < required) {
                    showToast(`Please select ${required} item(s) from ${gName}.`, "warning");
                    hasValidationError = true;
                }
            });

            if (hasValidationError) return;

            let selectedSize = null;
            const sizeInput = overlay.querySelector('input[name="size"]:checked');
            if (sizeInput) {
                selectedSize = {
                    size: sizeInput.dataset.sizeName || "Regular",
                    sizePrice: parseFloat(sizeInput.dataset.sizePrice) || 0
                };
            }

            const selectedOptions = [];
            overlay.querySelectorAll('input[name^="option_group_"]:checked').forEach((input) => {
                try {
                    selectedOptions.push(JSON.parse(decodeURIComponent(input.value)));
                } catch (err) { }
            });

            const selectedSelections = [];
            overlay.querySelectorAll('input[name^="selection_group_"]:checked').forEach((input) => {
                try {
                    selectedSelections.push(JSON.parse(decodeURIComponent(input.value)));
                } catch (err) { }
            });

            const notes = overlay.querySelector("#modal-notes-input")?.value || "";

            pos.addItem(item, selectedSelections, selectedOptions, quantity, notes, selectedSize);
            closeCustomModal();
        };
    }

    const cancelBtn = overlay.querySelector(".modal-cancel-btn");
    if (cancelBtn) {
        cancelBtn.onclick = (e) => {
            e.stopPropagation();
            closeCustomModal();
        };
    }
}

let checkoutFlow = {
    step: "pay-method",
    timing: "pay_now",
    method: "cash",
    orderDetails: null,
    changeAmount: 0,
    customerPaid: 0,
    paymentNote: ""
};

let paymentInterval = null;
let qrTimeout = null;
let qrCountdownInterval = null;

function clearOmisePaymentTimers() {
    if (paymentInterval) clearInterval(paymentInterval);
    if (qrTimeout) clearTimeout(qrTimeout);
    if (qrCountdownInterval) clearInterval(qrCountdownInterval);
    paymentInterval = null;
    qrTimeout = null;
    qrCountdownInterval = null;
}

function showCheckoutModal() {
    if (!pos.cart || pos.cart.length === 0) {
        showToast("Cannot checkout an empty cart. Please add items first.", "warning");
        return;
    }

    if (pos.loadedOrder && isPaidPaymentStatus(pos.loadedOrder.paymentStatus || pos.loadedOrder.payment_status)) {
        showReceiptModal(pos.loadedOrder, { paymentLabel: "paid", paymentMethod: pos.loadedOrder.paymentMethod || "paid" });
        return;
    }

    checkoutFlow = {
        step: "pay-method",
        timing: "pay_now",
        method: "cash",
        orderDetails: null,
        changeAmount: 0,
        customerPaid: 0,
        paymentNote: ""
    };

    // ⚡ Show Order Number / Tab summary in checkout header
    const orderItem = document.getElementById("checkout-order-item");
    const orderNoEl = document.getElementById("checkout-order-no");

    if (pos.tabOrders && pos.tabOrders.length > 1) {
        if (orderItem) orderItem.style.display = "inline-flex";
        if (orderNoEl) orderNoEl.textContent = `Tab (${pos.tabOrders.length} Rounds)`;
    } else if (pos.loadedOrder && (pos.loadedOrder.orderNo || pos.loadedOrder._id)) {
        if (orderItem) orderItem.style.display = "inline-flex";
        if (orderNoEl) orderNoEl.textContent = `#${pos.loadedOrder.orderNo || String(pos.loadedOrder._id).slice(-4)}`;
    } else {
        if (orderItem) orderItem.style.display = "none";
    }

    const branchEl = document.getElementById("checkout-branch");
    if (branchEl) branchEl.textContent = branchName || "Main Branch";

    const terminalEl = document.getElementById("checkout-terminal");
    if (terminalEl) terminalEl.textContent = terminalName || "POS Terminal";

    const tableEl = document.getElementById("checkout-table");
    if (tableEl) tableEl.textContent = pos.tableNumber || "T-01";

    const totalEl = document.getElementById("modal-total");
    if (totalEl) totalEl.textContent = formatCurrency(pos.getGrandTotal());

    renderCheckoutStep();

    const modal = document.getElementById("checkout-modal");
    if (modal) {
        modal.classList.add("active");
        document.body.style.overflow = "hidden";
    }
}

function closeCheckoutModal() {
    clearOmisePaymentTimers();
    const modal = document.getElementById("checkout-modal");
    if (modal) {
        modal.classList.remove("active");
        document.body.style.overflow = "";
    }
}

function renderCheckoutStep() {
    const container = document.getElementById("checkout-step-container");
    if (!container) return;

    // Check if new items are being added to the kitchen/KDS
    const hasDraftAdditions = pos.cart.some((item) => item.isNewAddition);
    const isNewDraftOrder = !pos.loadedOrder;

    // Show Pay Later ONLY if creating a new order or adding uncommitted round items
    const showPayLater = isNewDraftOrder || hasDraftAdditions;

    container.innerHTML = `
    <p class="checkout-step-title">Select Payment Method</p>
    <div class="pay-layout">
      <div class="pay-stage" id="pay-stage"></div>
      <div class="pay-right">
        <div class="pay-options">
          <button type="button" class="pay-option active" data-method="cash"${PAYMENT_METHOD_ENABLED.cash ? "" : " disabled"}>
            <span class="pay-option-text">
              <span class="pay-option-label">Cash</span>
              <span class="pay-option-desc">Pay at counter</span>
            </span>
            ${PAYMENT_METHOD_ENABLED.cash ? "" : '<span class="pay-option-badge">Coming Soon</span>'}
            <span class="pay-option-icon pay-option-icon--cash"><span class="material-icons">payments</span></span>
          </button>

          <button type="button" class="pay-option" data-method="external_edc"${PAYMENT_METHOD_ENABLED.external_edc ? "" : " disabled"}>
            <span class="pay-option-text">
              <span class="pay-option-label">External EDC / Card</span>
              <span class="pay-option-desc">Bank POS terminal</span>
            </span>
            ${PAYMENT_METHOD_ENABLED.external_edc ? "" : '<span class="pay-option-badge">Coming Soon</span>'}
            <span class="pay-option-icon pay-option-icon--edc"><span class="material-icons">point_of_sale</span></span>
          </button>

          <button type="button" class="pay-option${!PAYMENT_METHOD_ENABLED.qr ? " pay-option--disabled" : ""}" data-method="qr"${PAYMENT_METHOD_ENABLED.qr ? "" : " disabled"}>
            <span class="pay-option-text">
              <span class="pay-option-label">QR Code</span>
              <span class="pay-option-desc">Scan to pay</span>
            </span>
            ${PAYMENT_METHOD_ENABLED.qr ? "" : '<span class="pay-option-badge">Coming Soon</span>'}
            <span class="pay-option-icon pay-option-icon--qr"><span class="material-icons">qr_code_2</span></span>
          </button>

          <button type="button" class="pay-option${!PAYMENT_METHOD_ENABLED.credit_card ? " pay-option--disabled" : ""}" data-method="credit_card"${PAYMENT_METHOD_ENABLED.credit_card ? "" : " disabled"}>
            <span class="pay-option-text">
              <span class="pay-option-label">Credit Card</span>
              <span class="pay-option-desc">Tap or insert card</span>
            </span>
            ${PAYMENT_METHOD_ENABLED.credit_card ? "" : '<span class="pay-option-badge">Coming Soon</span>'}
            <span class="pay-option-icon pay-option-icon--card"><span class="material-icons">credit_card</span></span>
          </button>
        </div>

        <!-- Dynamic Action Footer: 2-column or 3-column depending on showPayLater -->
        <div class="pay-footer-actions ${showPayLater ? 'pay-footer-actions--three' : 'pay-footer-actions--two'}">
          <button type="button" class="btn-cancel" id="modal-cancel">Cancel</button>
          ${showPayLater ? `
            <button type="button" class="btn-pay-later" id="pay-skip-now">
              <span class="material-icons" style="font-size:16px;">schedule</span> Submit &bull; Pay Later
            </button>
          ` : ''}
          <button type="button" class="btn-submit" id="modal-submit">Submit</button>
        </div>
      </div>
    </div>
  `;

    container.querySelectorAll(".pay-option").forEach((btn) => {
        btn.addEventListener("click", () => {
            const method = btn.dataset.method;
            if (!PAYMENT_METHOD_ENABLED[method]) return;
            selectCheckoutMethod(method);
        });
    });

    container.querySelector("#modal-cancel")?.addEventListener("click", (e) => {
        e.preventDefault();
        closeCheckoutModal();
    });

    container.querySelector("#modal-submit")?.addEventListener("click", (e) => {
        e.preventDefault();
        handleCheckoutSubmit();
    });

    if (showPayLater) {
        container.querySelector("#pay-skip-now")?.addEventListener("click", handlePayLater);
    }

    selectCheckoutMethod("cash", { skipQrRestart: true });
}

function selectCheckoutMethod(method, options = {}) {
    const requested = method || "cash";
    checkoutFlow.method = PAYMENT_METHOD_ENABLED[requested] ? requested : "cash";
    document.querySelectorAll(".pay-option").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.method === checkoutFlow.method);
    });
    method = checkoutFlow.method;

    const stage = document.getElementById("pay-stage");
    const submitBtn = document.getElementById("modal-submit");
    if (!stage) return;

    if (method === "cash" || method === "external_edc") {
        if (submitBtn) {
            submitBtn.style.display = "flex";
            submitBtn.disabled = true;
        }

        const grandTotal = pos.getGrandTotal();
        const isZeroDecimal = typeof window.isZeroDecimalCurrency === "function" ? window.isZeroDecimalCurrency() : false;
        const stepValue = isZeroDecimal ? "1" : "0.01";
        const isEdc = method === "external_edc";

        // For External EDC, default amount to exact Grand Total; for Cash, start at 0
        const initialValue = isEdc ? (isZeroDecimal ? Math.round(grandTotal) : grandTotal.toFixed(2)) : "";
        checkoutFlow.customerPaid = isEdc ? grandTotal : 0;
        checkoutFlow.changeAmount = 0;
        checkoutFlow.paymentNote = "";

        const titleText = isEdc ? "External EDC / Card Terminal" : "Cash Payment";
        const notePlaceholder = isEdc ? "Approval code, trace no, or bank (optional)..." : "Payment reference / notes (optional)...";

        stage.innerHTML = `
      <div class="pay-stage-form">
        <h3 class="pay-stage-title" style="margin-bottom:12px;font-size:15px;font-weight:700;color:#1e293b;">
          ${escapeHtml(titleText)}
        </h3>

        <!-- Enter Amount Paid -->
        <div class="checkout-cash-field" style="margin-bottom:12px;">
          <label style="font-size:12px;font-weight:600;color:#475569;display:block;margin-bottom:4px;">
            Enter Amount Paid
          </label>
          <input type="number" id="cash-customer-pay" value="${initialValue}" placeholder="0" step="${stepValue}" min="0" style="font-size:18px;font-weight:700;" />
        </div>

        <!-- Change Box (Primarily for Cash, hidden or zero for EDC) -->
        <div class="checkout-change-box ${isEdc ? "" : "insufficient"}" id="cash-change-display" style="margin-bottom:14px;">
          <span style="font-size:12px;">Change to Return:</span>
          <span style="font-weight:700;" id="cash-change-amount">${formatCurrency(0)}</span>
        </div>

        <!-- Payment Note / Reference -->
        <div class="checkout-note-field">
          <label style="font-size:12px;font-weight:600;color:#475569;display:block;margin-bottom:4px;">
            Payment Note / Reference
          </label>
          <input type="text" id="checkout-payment-note" placeholder="${notePlaceholder}" maxlength="120" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;box-sizing:border-box;" />
        </div>
      </div>
    `;

        const payInput = document.getElementById("cash-customer-pay");
        const changeDisplay = document.getElementById("cash-change-display");
        const changeAmountEl = document.getElementById("cash-change-amount");
        const noteInput = document.getElementById("checkout-payment-note");

        const toMinorUnits = (val) => isZeroDecimal
            ? Math.round(Number(val) || 0)
            : Math.round((Number(val) || 0) * 100);

        const targetMinor = toMinorUnits(grandTotal);

        // Validate amount and calculate change in integer cents/units
        const validatePayment = () => {
            const paid = parseFloat(payInput.value) || 0;
            const paidMinor = toMinorUnits(paid);
            const diffMinor = paidMinor - targetMinor;

            checkoutFlow.customerPaid = paid;
            checkoutFlow.changeAmount = diffMinor > 0
                ? (isZeroDecimal ? diffMinor : diffMinor / 100)
                : 0;

            if (paidMinor >= targetMinor && paidMinor > 0) {
                changeDisplay.classList.remove("insufficient");
                changeAmountEl.textContent = formatCurrency(checkoutFlow.changeAmount);
                if (submitBtn) submitBtn.disabled = false;
            } else {
                changeDisplay.classList.add("insufficient");
                changeAmountEl.textContent = paid > 0 ? "Insufficient" : formatCurrency(0);
                if (submitBtn) submitBtn.disabled = true;
            }
        };

        payInput?.addEventListener("input", validatePayment);
        noteInput?.addEventListener("input", (e) => {
            checkoutFlow.paymentNote = e.target.value.trim();
        });

        // Trigger immediate validation (enables Submit instantly for External EDC)
        validatePayment();

        setTimeout(() => {
            if (isEdc) {
                noteInput?.focus();
            } else {
                payInput?.focus();
            }
        }, 50);
    } else {
        if (submitBtn) submitBtn.style.display = "none";
        if (method === "qr") startInlineQrPayment();
        if (method === "credit_card") startInlineCreditCardPayment();
    }
}

async function handleCheckoutSubmit() {
    const submitBtn = document.getElementById("modal-submit");
    const method = checkoutFlow.method;

    if (method === "cash" || method === "external_edc") {
        if (submitBtn) submitBtn.disabled = true;
        try {
            const result = await window.processPosOrder(method, "Paid", {
                paidAmount: checkoutFlow.customerPaid,
                changeAmount: checkoutFlow.changeAmount,
                note: checkoutFlow.paymentNote || "" // ⚡ Passed to processPosOrder
            });

            closeCheckoutModal();
            showReceiptModal(result.order, {
                paymentLabel: "paid",
                paymentMethod: method,
                changeAmount: checkoutFlow.changeAmount,
                paymentNote: checkoutFlow.paymentNote || ""
            });
        } catch (err) {
            console.error("Payment checkout failed:", err);
            showToast("Failed to finalize payment.", "error");
            if (submitBtn) submitBtn.disabled = false;
        }
    }
}

async function handlePayLater() {
    if (!pos.cart || pos.cart.length === 0) {
        showToast("Cannot place unpaid order with no items.", "warning");
        return;
    }

    clearOmisePaymentTimers();
    try {
        const result = await window.processPosOrder("pay_later", "unpaid");
        closeCheckoutModal();
        showReceiptModal(result.order, { paymentLabel: "unpaid", paymentMethod: "pay_later" });
    } catch (err) {
        console.error(err);
    }
}

// ============================================================
// GATEWAY LOGIC: XENDIT, OMISE & MIDTRANS POLLING
// ============================================================
function renderInlineQrPanel(orderDetails, opts) {
    const stage = document.getElementById("pay-stage");
    if (!stage) return;
    const orderNo = orderDetails.orderNo || "";
    const total = formatCurrency(orderDetails.billing?.grandTotal ?? pos.getGrandTotal());
    const gateway = pos.paymentGateway || "xendit";

    stage.innerHTML = `
    <div class="pay-stage-qr" style="text-align:center;">
      <p>Order <strong>${escapeHtml(orderNo)}</strong> &mdash; ${total}</p>
      <div id="inline-qr-wrap" class="omise-qr-image-wrap"></div>
      <p id="payment_status_text" style="font-size:12px;color:#6c757d;">Waiting for payment confirmation...</p>
      ${testUATMode ? `<button type="button" id="uat-mark-paid" class="btn-pos btn-checkout" style="width:100%;margin-top:10px;">Mark as Paid</button>` : ""}
    </div>
  `;

    const wrap = document.getElementById("inline-qr-wrap");
    if (wrap) {
        if (opts.imgUrl) {
            wrap.innerHTML = `<img src="${opts.imgUrl}" alt="Payment QR" />`;
        } else if (opts.qrString && typeof QRCode !== "undefined") {
            new QRCode(wrap, { text: opts.qrString, width: 160, height: 160 });
        }
    }

    document.getElementById("uat-mark-paid")?.addEventListener("click", async () => {
        clearOmisePaymentTimers();
        try {
            const result = await window.processPosOrder(gateway, "Paid");
            closeCheckoutModal();
            showReceiptModal(result.order, { paymentLabel: "paid", paymentMethod: gateway });
        } catch (err) {
            console.error("Failed to mark QR as paid:", err);
            showToast("Failed to finalize order payment.", "error");
        }
    });
}

function startXenditPaymentPolling(orderId, orderDetails) {
    clearOmisePaymentTimers();
    paymentInterval = setInterval(async () => {
        try {
            const response = await fetch(host + "/endpoint/xendit-payment-status", {
                method: "POST",
                headers: { tenant: "dynamo", "Content-Type": "application/json" },
                body: JSON.stringify({ order_id: orderId })
            });
            const result = await response.json();
            const status = result?.data?.status || result?.paymentStatus;
            if (status === "Paid" || status === "SUCCEEDED" || status === "paid") {
                clearOmisePaymentTimers();
                const finalized = await window.processPosOrder("xendit", "Paid");
                closeCheckoutModal();
                showReceiptModal(finalized.order, { paymentLabel: "paid", paymentMethod: "xendit" });
            }
        } catch (err) { }
    }, 4000);
}

function startOmisePaymentPolling(chargeId, orderDetails) {
    clearOmisePaymentTimers();
    paymentInterval = setInterval(async () => {
        try {
            const response = await fetch(host + "/endpoint/omise-payment-status?chargeId=" + encodeURIComponent(chargeId), {
                headers: { tenant: "dynamo", "Content-Type": "application/json" }
            });
            const result = await response.json();
            if (result?.paymentStatus === "Success" || result?.status === "successful") {
                clearOmisePaymentTimers();
                const finalized = await window.processPosOrder("omise", "Paid");
                closeCheckoutModal();
                showReceiptModal(finalized.order, { paymentLabel: "paid", paymentMethod: "omise" });
            }
        } catch (err) { }
    }, 4000);
}

function startMidtransPaymentPolling(orderId, orderDetails) {
    clearOmisePaymentTimers();
    paymentInterval = setInterval(async () => {
        try {
            const response = await fetch(host + "/endpoint/midtrans-payment-status", {
                method: "POST",
                headers: { tenant: "dynamo", "Content-Type": "application/json" },
                body: JSON.stringify({ order_id: orderId, key: paymentDetails.midtransServerKey })
            });
            const result = await response.json();
            if (result?.data?.transaction_status === "settlement") {
                clearOmisePaymentTimers();
                const finalized = await window.processPosOrder("midtrans", "Paid");
                closeCheckoutModal();
                showReceiptModal(finalized.order, { paymentLabel: "paid", paymentMethod: "midtrans" });
            }
        } catch (err) { }
    }, 4000);
}

async function startInlineQrPayment() {
    if (!pos.cart || pos.cart.length === 0) {
        showToast("Cannot generate payment QR for an empty cart.", "warning");
        return;
    }

    const stage = document.getElementById("pay-stage");
    if (stage) stage.innerHTML = `<div class="pay-stage-qr" style="text-align:center;padding:20px;"><p>Generating QR...</p></div>`;

    const gateway = pos.paymentGateway || "xendit";
    try {
        const result = await window.processPosOrder(gateway, "pending");
        const orderDetails = result.order;
        const amount = orderDetails.billing?.grandTotal ?? pos.getGrandTotal();
        pos.loadedOrder = orderDetails;

        if (gateway === "xendit") {
            const orderId = orderDetails.orderNo || "Order" + String(orderDetails._id || Date.now()).slice(-4);
            const response = await fetch(host + "/endpoint/xendit-payment", {
                method: "POST",
                headers: { "Content-Type": "application/json", tenant: "dynamo" },
                body: JSON.stringify({
                    order_id: orderId,
                    amount: Math.round(Number(amount) * 1),
                    key: paymentDetails.xenditSecretKey
                })
            });
            const payResult = await response.json();
            if (!payResult.status || !payResult.data) throw new Error("Unable to generate Xendit QR");

            const actions = payResult.data.actions || [];
            const qrAction = actions.find((a) => a.descriptor === "QR_STRING" || a.type === "PRESENT_TO_CUSTOMER");
            const qrString = qrAction?.value || orderId;

            renderInlineQrPanel(orderDetails, { qrString });
            startXenditPaymentPolling(orderId, orderDetails);
        } else if (gateway === "omise") {
            const response = await fetch(host + "/endpoint/omise-paynow", {
                method: "POST",
                headers: { "Content-Type": "application/json", tenant: "dynamo" },
                body: JSON.stringify({ amount: amount, orderId: orderDetails._id })
            });
            const payResult = await response.json();
            if (!payResult.status) throw new Error("Unable to generate Omise QR");

            renderInlineQrPanel(orderDetails, { imgUrl: payResult.data.qrCodeUrl });
            startOmisePaymentPolling(payResult.data.chargeId, orderDetails);
        } else {
            const midtransAmount = Math.round(Number(amount) * 1);
            const midtransOrderId = orderDetails.orderNo || "Order" + String(orderDetails._id || Date.now()).slice(-4);
            const response = await fetch(host + "/endpoint/midtrans-payment", {
                method: "POST",
                headers: { "Content-Type": "application/json", tenant: "dynamo" },
                body: JSON.stringify({
                    webhookUrl: paymentDetails.notificationMidtransUrl,
                    key: paymentDetails.midtransServerKey,
                    order_id: midtransOrderId,
                    amount: midtransAmount,
                    first_name: paymentDetails.name,
                    last_name: paymentDetails.appName || appName,
                    email: "pos@dynamo.glozic.com"
                })
            });
            const payResult = await response.json();
            const qrCodeUrl = payResult.data?.actions?.find((a) => a.name?.includes("qr"))?.url;
            renderInlineQrPanel(orderDetails, { imgUrl: qrCodeUrl });
            startMidtransPaymentPolling(payResult.data.order_id || midtransOrderId, orderDetails);
        }
    } catch (err) {
        if (stage) stage.innerHTML = `<p style="color:red;text-align:center;">Failed to generate QR: ${escapeHtml(err.message)}</p>`;
    }
}

/**
 * Submit or finalize an order via /endpoint/order
 * Guaranteed consistent payment object, tab initialization, and mappedItems.
 */
window.processPosOrder = async function (paymentMethod = "cash", paymentStatus = "Paid", paymentData = {}) {
    if (!pos.cart || pos.cart.length === 0) {
        console.error("⛔ Blocked order submission: Cart contains 0 items.");
        showToast("Cannot process an empty order. Please add items to cart.", "warning");
        throw new Error("Cannot process an order with no items.");
    }

    console.log(`📝 Processing POS order with Method: ${paymentMethod}, Status: ${paymentStatus}...`, paymentData);

    const normalizedStatus =
        paymentStatus === "unpaid" ? "unpaid" : paymentStatus === "pending" ? "Pending" : "Paid";
    const isPaid = isPaidPaymentStatus(normalizedStatus);

    const grandTotal = pos.getGrandTotal();
    const rawPaid = parseFloat(paymentData.paidAmount || paymentData.customerPaid) || 0;
    const paidAmount = !isPaid ? 0 : (rawPaid > 0 ? rawPaid : grandTotal);
    const changeAmount = parseFloat(paymentData.changeAmount) || 0;
    const timestampNow = new Date().toISOString();

    const isExistingOrder = Boolean(pos.loadedOrder && (pos.loadedOrder._id || pos.loadedOrder.id));

    // ⚡ Resolved Tab ID Helper with safe hierarchical fallbacks
    const resolvedTabId = pos.loadedOrder?.tabId 
        || pos.tabOrders?.find(o => o.tabId)?.tabId
        || (pos.tabOrders?.[0] ? String(pos.tabOrders[0]._id || pos.tabOrders[0].id) : null)
        || (pos.loadedOrder ? String(pos.loadedOrder._id || pos.loadedOrder.id) : null)
        || pos.loadedOrder?.genDocID;

    // ============================================================
    // 1. COMPLETE ITEM SANITIZATION (Runs first so we know what is new)
    // ============================================================
    const existingOrderIds = new Set(
        (pos.tabOrders || []).map(o => String(o._id || o.id))
    );
    if (pos.loadedOrder) {
        existingOrderIds.add(String(pos.loadedOrder._id || pos.loadedOrder.id));
    }
    
    const mappedItems = pos.cart.map((item) => {
        const isPersistedItem = item.orderId && existingOrderIds.has(String(item.orderId));
        const isNewAddition = Boolean(item.isNewAddition || !isPersistedItem);

        return {
            id: item._id || item.id || "item_" + Date.now(),
            orderId: item.orderId || (pos.loadedOrder ? String(pos.loadedOrder._id || pos.loadedOrder.id) : ""),
            orderNo: item.orderNo || (pos.loadedOrder?.orderNo || ""),
            roundNo: item.roundNo || (pos.loadedOrder?.roundNo || 1),
            name: item.displayName || item.name || "Item",
            itemCode: item.itemCode || "",
            prepStation: item.prepStation || "Kitchen",
            finalPrice: parseFloat(item.actualPrice ?? item.price ?? item.finalPrice) || 0,
            quantity: parseInt(item.quantity, 10) || 1,
            selectedSize: item.selectedSize ? (item.selectedSize.size || item.selectedSize) : "",
            selectedOptions: (item.options || []).map((o) => o.name || o).join(", "),
            isCustom: Boolean(item.isCustom),
            isNewAddition: isNewAddition,
            notes: item.notes || "",
            selections: (item.selections || []).map((s) => ({
                selectionId: s.selectionId || s._id || s.id || "",
                name: s.name || "",
                itemCode: s.itemCode || "",
                prepStatus: s.prepStatus || "",
                addPrice: parseFloat(s.addPrice ?? s.itemPrice ?? s.price) || 0
            })),
            options: (item.options || []).map((o) => ({
                optionId: o.optionId || o._id || o.id || "",
                name: o.name || "",
                group: o.group || "",
                addPrice: parseFloat(o.addPrice ?? o.price ?? o.itemPrice) || 0
            }))
        };
    });

    // ============================================================
    // 2. DETERMINE EXPLICIT PROCESS MODE
    // ============================================================
    const hasNewAdditions = mappedItems.some((i) => i.isNewAddition);
    const hasSelectedExistingRounds = Boolean(pos.selectedRoundIds && pos.selectedRoundIds.size > 0);

    let processMode = "create_order";

    if (hasSelectedExistingRounds && isPaid) {
        processMode = "settle_tab";
    } else if (pos.isCreatingNewRound || (isExistingOrder && hasNewAdditions)) {
        processMode = "create_round";
    } else if (isExistingOrder && isPaid) {
        processMode = "settle_single";
    } else if (isExistingOrder && !isPaid) {
        processMode = "update_order";
    } else {
        processMode = "create_order";
    }

    console.log(`🧭 POS Operating Mode: [${processMode}]`);

    // ============================================================
    // 3. UNIFIED PAYMENT OBJECT
    // ============================================================
    const settledCount = processMode === "settle_tab" 
        ? ((pos.selectedRoundIds ? pos.selectedRoundIds.size : 0) + (hasNewAdditions ? 1 : 0)) 
        : (isPaid ? 1 : 0);

    const paymentNote = String(paymentData.note || "").trim();

    const paymentObject = {
        isSettlement: isPaid,
        method: paymentMethod, 
        status: normalizedStatus,
        paidAmount: paidAmount,
        changeAmount: changeAmount,
        note: paymentNote, 
        reference: paymentNote,
        settledAt: isPaid ? timestampNow : null,
        isTabSettlement: processMode === "settle_tab",
        settledBillCount: settledCount
    };

    const billingBreakdown = pos.getBillingBreakdown();
    const billingData = {
        taxInclusivePrice: billingBreakdown.isTaxInclusive,
        grossItemsTotal: billingBreakdown.grossItemsTotal,
        subtotal: billingBreakdown.subtotal,
        serviceChargeRate: billingBreakdown.serviceChargeRate,
        serviceCharge: billingBreakdown.serviceCharge,
        taxRate: billingBreakdown.taxRate,
        taxLabel: billingBreakdown.taxLabel,
        tax: billingBreakdown.tax,
        grandTotal: billingBreakdown.grandTotal,
        paidAmount: paidAmount,
        changeAmount: changeAmount,
        roundingAdjustment: 0
    };

    // ============================================================
    // 4. CONSTRUCT PAYLOAD
    // ============================================================
    let orderPayload = null;
    let endpointMethod = "POST";

    if (processMode === "settle_tab") {
        endpointMethod = "POST";
        const selectedOrders = pos.tabOrders.filter((o) => pos.selectedRoundIds?.has(String(o._id || o.id)));
        const settledRoundIds = Array.from(pos.selectedRoundIds || []);

        const settledBillsBreakdown = selectedOrders.map((o) => ({
            orderId: String(o._id || o.id),
            orderNo: o.orderNo,
            roundNo: o.roundNo || o.orderRound || 1,
            paymentMethod: paymentMethod,
            paymentStatus: "Paid",
            settledAmount: o.billing?.grandTotal ?? 0,
            billing: o.billing,
            items: (o.items || []).map((it) => ({
                id: it.id || it._id,
                name: it.name,
                quantity: it.quantity || 1,
                finalPrice: parseFloat(it.finalPrice) || 0
            }))
        }));

        // Detect if draft items exist right at checkout
        const newAdditionItems = mappedItems.filter((i) => i.isNewAddition);
        let pendingNewRound = null;

        if (newAdditionItems.length > 0) {
            const nextRoundNo = (pos.tabOrders?.length || 1) + 1;
            const newRoundGross = newAdditionItems.reduce((sum, i) => sum + (i.finalPrice * i.quantity), 0);
            const newRoundBilling = window.calculateOrderBilling(newRoundGross);

            pendingNewRound = {
                hasNewRound: true,
                roundNo: nextRoundNo,
                orderRound: nextRoundNo,
                orderTime: timestampNow,
                orderMode: "dine_in",
                source: "pos",
                device: window.form?.data?.device || "",
                language: pos.language || language || "en",
                isParentTab: false,
                isAdditionalRound: true,
                tabId: resolvedTabId, // ⚡ Safe tabId
                paymentStatus: "Paid",
                paymentMethod: paymentMethod,
                billing: newRoundBilling,
                items: newAdditionItems
            };
        }

        orderPayload = {
            processMode: "settle_tab",
            requestType: "settleTab",
            tabId: resolvedTabId, // ⚡ Safe tabId
            tableNo: pos.tableNumber || pos.loadedOrder?.tableNo || "T-01",
            branch: branchName,
            terminal: terminalName,
            settledTime: timestampNow,
            paymentMethod: paymentMethod,
            paymentStatus: "Paid",
            paidAmount: paidAmount,
            changeAmount: changeAmount,
            payment: paymentObject,
            tabSettlement: {
                isTabSettlement: true,
                totalRoundsSettled: selectedOrders.length + (pendingNewRound ? 1 : 0),
                summaryBilling: billingData,
                settledBills: settledBillsBreakdown,
                settledRoundIds: settledRoundIds,
                pendingNewRound: pendingNewRound
            },
            settledOpenBillIds: settledRoundIds
        };
    } else if (processMode === "settle_single") {
        endpointMethod = "POST";
        const existingOrder = pos.loadedOrder;

        orderPayload = Object.assign({}, existingOrder, {
            processMode: "settle_single",
            requestType: "settleSingle",
            paymentMethod: paymentMethod,
            paymentStatus: "Paid",
            paidAmount: paidAmount,
            changeAmount: changeAmount,
            payment: paymentObject,
            modifiedTime: timestampNow,
            settledTime: timestampNow,
            tableNo: pos.tableNumber || existingOrder.tableNo || "T-01",
            settledOpenBillIds: [String(existingOrder._id || existingOrder.id)],
            items: mappedItems,
            billing: Object.assign({}, existingOrder.billing || {}, billingData)
        });
    } else if (processMode === "update_order") {
        endpointMethod = "POST";
        const existingOrder = pos.loadedOrder;

        orderPayload = Object.assign({}, existingOrder, {
            processMode: "update_order",
            requestType: "update",
            paymentMethod: "pay_later",
            paymentStatus: "unpaid",
            paidAmount: 0,
            changeAmount: 0,
            payment: paymentObject,
            modifiedTime: timestampNow,
            tableNo: pos.tableNumber || existingOrder.tableNo || "T-01",
            items: mappedItems,
            billing: billingData
        });
    } else if (processMode === "create_round") {
        endpointMethod = "POST";
        const nextRoundNo = (pos.tabOrders?.length || 1) + 1;

        const newRoundItems = mappedItems.filter((i) => i.isNewAddition || i.roundNo === nextRoundNo);
        const newRoundGross = newRoundItems.reduce((sum, i) => sum + (i.finalPrice * i.quantity), 0);
        const newRoundBilling = window.calculateOrderBilling(newRoundGross);

        orderPayload = {
            processMode: "create_round",
            requestType: "createRound",
            branch: branchName,
            terminal: terminalName,
            tableNo: pos.tableNumber || pos.loadedOrder?.tableNo || "T-01",
            orderTime: timestampNow,
            orderMode: "dine_in",
            source: "pos",
            tabId: resolvedTabId, // ⚡ Safe tabId
            roundNo: nextRoundNo,
            orderRound: nextRoundNo,
            isParentTab: false,
            isAdditionalRound: true,
            paymentMethod: paymentMethod, 
            paymentStatus: normalizedStatus,
            paidAmount: isPaid ? newRoundBilling.grandTotal : 0, 
            changeAmount: changeAmount,
            payment: paymentObject,
            billing: newRoundBilling,
            items: newRoundItems,
            settledOpenBillIds: []
        };
    } else {
        endpointMethod = "POST";
        const isDineInPayLater = !isPaid && (pos.tableNumber && pos.tableNumber !== "Takeaway");

        orderPayload = {
            processMode: "create_order",
            requestType: "create",
            branch: branchName,
            terminal: terminalName,
            tableNo: pos.tableNumber || "T-01",
            orderTime: timestampNow,
            orderMode: "dine_in",
            source: "pos",
            paymentMethod: paymentMethod,
            paymentStatus: normalizedStatus,
            paidAmount: paidAmount,
            changeAmount: changeAmount,
            payment: paymentObject,
            billing: billingData,
            items: mappedItems,
            roundNo: isDineInPayLater ? 1 : "",
            orderRound: isDineInPayLater ? 1 : "",
            isParentTab: isDineInPayLater ? true : "",
            isAdditionalRound: "",
            settledOpenBillIds: []
        };
    }

    console.log(`📡 Sending [${endpointMethod}] to ${host}/endpoint/order`, orderPayload);

    // ============================================================
    // 5. NETWORK SUBMISSION & CACHE SYNC
    // ============================================================
    const response = await fetch(host + "/endpoint/order", {
        method: endpointMethod,
        headers: {
            "Content-Type": "application/json",
            tenant: "dynamo",
            Authorization: "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
        },
        body: JSON.stringify(orderPayload)
    });

    if (!response.ok) {
        throw new Error(`Server Error (${response.status}): ${response.statusText}`);
    }

    const result = await response.json();
    const rawResponseOrder = (Array.isArray(result.data) ? result.data[0] : result.data) || result.order || {};

    const resolvedItems = (Array.isArray(rawResponseOrder.items) && rawResponseOrder.items.length > 0)
        ? rawResponseOrder.items
        : mappedItems;

    const resolvedBilling = (rawResponseOrder.billing && Number(rawResponseOrder.billing.grandTotal) > 0)
        ? rawResponseOrder.billing
        : (orderPayload.tabSettlement?.summaryBilling || orderPayload.billing || billingData);

    const processedOrder = {
        ...orderPayload,
        ...rawResponseOrder,
        _id: rawResponseOrder._id || rawResponseOrder.id || pos.loadedOrder?._id || orderPayload._id || "",
        orderNo: rawResponseOrder.orderNo || pos.loadedOrder?.orderNo || orderPayload.orderNo || "",
        tableNo: rawResponseOrder.tableNo || orderPayload.tableNo || pos.tableNumber || "T-01",
        branch: rawResponseOrder.branch || orderPayload.branch || branchName,
        orderMode: rawResponseOrder.orderMode || pos.loadedOrder?.orderMode || orderPayload.orderMode || "dine_in",
        orderTime: rawResponseOrder.orderTime || pos.loadedOrder?.orderTime || orderPayload.orderTime || timestampNow,
        paymentMethod: paymentMethod,
        paymentStatus: normalizedStatus,
        paidAmount: paidAmount,
        changeAmount: changeAmount,
        settledOpenBillIds: orderPayload.settledOpenBillIds || rawResponseOrder.settledOpenBillIds || [],
        billing: resolvedBilling,
        items: resolvedItems
    };

    pos.loadedOrder = processedOrder;
    window.pendingPaymentOrder = processedOrder;
    window.currentOrderId = processedOrder._id || processedOrder.id || null;

    if (processMode === "settle_tab") {
        const settledIds = Array.from(pos.selectedRoundIds || []);
        settledIds.forEach((id) => {
            removeOrderFromOpenBillsCache(id);
            const idx = posOrdersCache.findIndex((o) => String(o._id || o.id) === String(id));
            if (idx !== -1) {
                posOrdersCache[idx] = Object.assign({}, posOrdersCache[idx], {
                    paymentStatus: "Paid",
                    paymentMethod: paymentMethod,
                    payment: paymentObject
                });
            }
        });
    } else if (processMode === "settle_single") {
        const singleId = String(processedOrder._id || processedOrder.id || "");
        removeOrderFromOpenBillsCache(singleId);
        const idx = posOrdersCache.findIndex((o) => String(o._id || o.id) === singleId);
        if (idx !== -1) {
            posOrdersCache[idx] = Object.assign({}, posOrdersCache[idx], processedOrder, {
                paymentStatus: "Paid",
                paymentMethod: paymentMethod,
                payment: paymentObject
            });
        }
    } else if (processMode === "update_order") {
        const singleId = String(processedOrder._id || processedOrder.id || "");
        const idx = posOrdersCache.findIndex((o) => String(o._id || o.id) === singleId);
        if (idx !== -1) {
            posOrdersCache[idx] = Object.assign({}, posOrdersCache[idx], processedOrder);
        }
    } else {
        if (!isPaid) {
            openBillsCache.unshift(processedOrder);
        }
        posOrdersCache.unshift(processedOrder);
    }

    fetchOpenBills(false);
    fetchPosOrdersList();

    updateKdsCounts(posOrdersCache);
    renderKdsOrdersGrid();

    return { order: processedOrder };
};

function renderCartRoundChips() {
    const roundsList = document.getElementById("cart-tab-rounds-list");
    if (!roundsList || !pos.tabOrders.length) return;

    roundsList.innerHTML = pos.tabOrders.map(round => {
        const roundId = String(round._id || round.id);
        const rNo = round.roundNo || round.orderRound || 1;
        const total = formatCurrency(round.billing?.grandTotal ?? 0);
        const isChecked = pos.selectedRoundIds.has(roundId);

        return `
            <label class="cart-round-chip ${isChecked ? 'selected' : ''}" data-round-id="${roundId}">
                <input type="checkbox" ${isChecked ? 'checked' : ''} />
                <span>Round ${rNo} (#${escapeHtml(round.orderNo || '')}) &bull; <strong>${total}</strong></span>
            </label>
        `;
    }).join("");

    roundsList.querySelectorAll(".cart-round-chip").forEach(chip => {
        chip.addEventListener("click", (e) => {
            if (e.target.tagName !== "INPUT") {
                const cb = chip.querySelector("input");
                cb.checked = !cb.checked;
            }

            const targetId = chip.dataset.roundId;
            const cb = chip.querySelector("input");

            if (cb.checked) {
                pos.selectedRoundIds.add(targetId);
            } else {
                const hasDraftAdditions = pos.cart.some(item => item.isNewAddition);
                
                if (pos.selectedRoundIds.size <= 1 && !hasDraftAdditions && !pos.isCreatingNewRound) {
                    showToast("At least one round must remain selected.", "warning");
                    cb.checked = true;
                    return;
                }
                pos.selectedRoundIds.delete(targetId);
            }

            renderCartRoundChips();
            pos.syncTabCartItems();
        });
    });
}

/**
 * Load an Order into POS and detect sibling rounds belonging to the same tab
 */
function loadOrderIntoPos(order) {
    if (!order) return;

    pos.clearCart();
    pos.loadedOrder = order;

    // Table number sync
    if (order.tableNo) {
        pos.tableNumber = order.tableNo;
        const tableInput = document.getElementById("table-number");
        if (tableInput) tableInput.value = order.tableNo;
    }

    // 1. Assemble candidate order pool
    let pool = Array.isArray(openBillsCache) ? [...openBillsCache] : [];
    if (Array.isArray(posOrdersCache)) {
        posOrdersCache.forEach((po) => {
            if (!pool.some((b) => String(b._id || b.id) === String(po._id || po.id))) {
                pool.push(po);
            }
        });
    }

    // 2. Identify tab eligibility (kiosk orders & orders without tabId stay single orders)
    const isCurrentTabOrder = typeof isOpenTabEligible === "function" ? isOpenTabEligible(order) : Boolean(order.tabId);
    const authoritativeTabId = isCurrentTabOrder ? String(order.tabId || order.genDocID || "").trim() : null;

    // 3. Filter sibling rounds safely (let, not re-assigning const)
    let relatedRounds = [];

    if (isCurrentTabOrder && authoritativeTabId) {
        relatedRounds = pool.filter((b) => {
            if (typeof isOpenTabEligible === "function" && !isOpenTabEligible(b)) return false;
            const bTabId = String(b.tabId || b.genDocID || "").trim();
            return bTabId === authoritativeTabId;
        });
    }

    // If no sibling rounds were found, fallback to just the loaded order
    if (relatedRounds.length === 0) {
        relatedRounds = [order];
    }

    // 4. Sort chronologically by round number
    relatedRounds.sort((a, b) => (a.roundNo || a.orderRound || 1) - (b.roundNo || b.orderRound || 1));

    const roundsBar = document.getElementById("cart-tab-rounds-bar");
    const tabBadge = document.getElementById("cart-tab-badge");

    // ⚡ CRITICAL CHECK: Only enter multi-round tab mode if the order is tab-eligible
    if (isCurrentTabOrder && relatedRounds.length > 1) {
        // Multi-Round Tab Detected
        pos.tabOrders = relatedRounds;
        pos.selectedRoundIds = new Set(relatedRounds.map((r) => String(r._id || r.id)));
        pos.isCreatingNewRound = true;

        if (tabBadge) tabBadge.textContent = `Table ${order.tableNo || ''} • Round ${relatedRounds.length + 1} (Adding)`;
        if (roundsBar) roundsBar.style.display = "flex";

        renderCartRoundChips();
        pos.syncTabCartItems();
    } else if (isCurrentTabOrder && relatedRounds.length === 1) {
        // Single unpaid round belonging to a tab session (eligible to append Round 2)
        pos.tabOrders = [order];
        pos.selectedRoundIds = new Set([String(order._id || order.id)]);

        const isUnpaid = !isPaidPaymentStatus(order.paymentStatus);
        pos.isCreatingNewRound = isUnpaid && Boolean(order.tableNo && order.tableNo !== "Takeaway");

        if (pos.isCreatingNewRound) {
            if (tabBadge) tabBadge.textContent = `Table ${order.tableNo} • Round 2 (Adding)`;
            if (roundsBar) roundsBar.style.display = "flex";
            renderCartRoundChips();
        } else {
            if (roundsBar) roundsBar.style.display = "none";
        }

        pos.cart = [];
        (order.items || []).forEach((item) => {
            pos.cart.push({
                _id: item.id || item._id || "item_" + Date.now(),
                orderId: String(order._id || order.id),
                orderNo: order.orderNo,
                roundNo: order.roundNo || 1,
                name: item.name,
                displayName: item.name,
                actualPrice: parseFloat(item.finalPrice) || 0,
                quantity: item.quantity || 1,
                selectedSize: item.selectedSize ? (typeof item.selectedSize === "object" ? item.selectedSize : { size: item.selectedSize }) : null,
                selections: item.selections || [],
                options: item.options || [],
                notes: item.notes || "",
                itemCode: item.itemCode || "",
                prepStation: item.prepStation || "",
                isCustom: item.isCustom || false,
                isNewAddition: false
            });
        });

        pos.updateUI();
    } else {
        // ⚡ Standalone Order (Kiosk, Paid, or without Tab ID) - Do NOT treat as open tab
        pos.tabOrders = [];
        pos.selectedRoundIds.clear();
        pos.isCreatingNewRound = false;

        if (tabBadge) tabBadge.textContent = "";
        if (roundsBar) roundsBar.style.display = "none";

        pos.cart = [];
        (order.items || []).forEach((item) => {
            pos.cart.push({
                _id: item.id || item._id || "item_" + Date.now(),
                orderId: String(order._id || order.id),
                orderNo: order.orderNo,
                roundNo: order.roundNo || 1,
                name: item.name,
                displayName: item.name,
                actualPrice: parseFloat(item.finalPrice) || 0,
                quantity: item.quantity || 1,
                selectedSize: item.selectedSize ? (typeof item.selectedSize === "object" ? item.selectedSize : { size: item.selectedSize }) : null,
                selections: item.selections || [],
                options: item.options || [],
                notes: item.notes || "",
                itemCode: item.itemCode || "",
                prepStation: item.prepStation || "",
                isCustom: item.isCustom || false,
                isNewAddition: false
            });
        });

        pos.updateUI();
    }

    const input = document.getElementById("quick-lookup-input");
    if (input) input.value = "";
}

// Make accessible on the window object
window.loadOrderIntoPos = loadOrderIntoPos;

function quickLookupOrder() {
    const input = document.getElementById("quick-lookup-input");
    const searchValue = input ? input.value.trim() : "";
    if (!searchValue) return;

    const indicator = document.getElementById("lookup-loading-indicator");
    if (indicator) indicator.classList.add("active");

    fetch(`${host}/endpoint/order?orderID=${encodeURIComponent(searchValue)}`, {
        headers: {
            "Content-Type": "application/json",
            tenant: "dynamo",
            Authorization: "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
        }
    })
        .then((res) => {
            if (!res.ok) throw new Error("Order not found");
            return res.json();
        })
        .then((result) => {
            const order = result?.data?.[0] || result?.data;
            if (!order) throw new Error("Order not found");
            loadOrderIntoPos(order);
            showToast(`Order ${order.orderNo} loaded!`, "success");
        })
        .catch((err) => showToast(err.message || "Order not found.", "error"))
        .finally(() => {
            if (indicator) indicator.classList.remove("active");
        });
}

// ============================================================
// RECEIPT PREVIEW & 80MM THERMAL PRINT ENGINE
// ============================================================
function buildPrintItemsHtml(items) {
    if (!items || !items.length) {
        return '<div>No items</div>';
    }

    const roundsMap = {};
    items.forEach(item => {
        const rNo = item.roundNo || 1;
        if (!roundsMap[rNo]) roundsMap[rNo] = [];
        roundsMap[rNo].push(item);
    });

    const roundKeys = Object.keys(roundsMap).sort((a, b) => Number(a) - Number(b));
    const isMultiRound = roundKeys.length > 1;

    let outputHtml = "";

    roundKeys.forEach(rKey => {
        const roundItems = roundsMap[rKey];
        const sampleOrderNo = roundItems[0]?.orderNo ? `(#${roundItems[0].orderNo})` : "";

        if (isMultiRound) {
            outputHtml += `
                <div class="pos-print-round-header">
                    <span>ROUND ${rKey} ${sampleOrderNo}</span>
                    <span>ITEMS</span>
                </div>
            `;
        }

        outputHtml += roundItems.map((item) => {
            const qty = item.quantity || 1;
            const price = parseFloat(item.finalPrice) || 0;
            const lineTotal = formatCurrency(price * qty);
            const modifiers = [];

            if (item.selections && item.selections.length) {
                item.selections.forEach((s) => { if (s.name) modifiers.push(s.name); });
            }

            if (item.selectedOptions && typeof item.selectedOptions === "string") {
                item.selectedOptions.split(",").forEach((o) => {
                    const trimmed = o.trim();
                    if (trimmed && trimmed.toLowerCase() !== "default") modifiers.push(trimmed);
                });
            } else if (item.options && item.options.length) {
                item.options.forEach((o) => {
                    const optName = o.name || o;
                    if (optName && String(optName).toLowerCase() !== "default") modifiers.push(optName);
                });
            }

            if (item.selectedSize) {
                const sizeStr = typeof item.selectedSize === "object" ? item.selectedSize.size : item.selectedSize;
                if (sizeStr) modifiers.push(`Size: ${sizeStr}`);
            }

            if (item.notes && !item.isCustom) {
                modifiers.push(`Note: ${item.notes}`);
            }

            let modifierHtml = "";
            if (modifiers.length) {
                modifierHtml = `<tr class="mod"><td colspan="2">+ ${escapeHtml(modifiers.join(", "))}</td></tr>`;
            }

            return `
                <table class="pos-print-lines">
                  <tr>
                    <td>${qty} x ${escapeHtml(item.name || "Item")}</td>
                    <td class="price">${lineTotal}</td>
                  </tr>
                  ${modifierHtml}
                </table>
            `;
        }).join("");
    });

    return outputHtml;
}

function showReceiptModal(order, options = {}) {
    const modal = document.getElementById("receipt-modal");
    const bill = order.billing || window.calculateOrderBilling(
        (order.items || []).reduce((sum, i) => sum + (parseFloat(i.finalPrice) || 0) * (i.quantity || 1), 0)
    );

    const isInclusive = Boolean(bill.taxInclusivePrice);
    const taxLabel = bill.taxLabel || window.getTaxLabel();
    const taxRate = parseFloat(bill.taxRate ?? window.getTaxRate()) || 0;
    const serviceRate = parseFloat(bill.serviceChargeRate ?? window.getServiceChargeRate()) || 0;
    const isUnpaid = isPayLaterReceipt(options.paymentLabel, options.paymentMethod || order.paymentMethod);

    const settledIds = order.settledOpenBillIds || (pos.selectedRoundIds ? Array.from(pos.selectedRoundIds) : []);
    const orderTitle = settledIds.length > 1
        ? `Tab #${order.tableNo} (${settledIds.length} Rounds)`
        : (order.orderNo || "—");

    document.getElementById("receipt-order-no").textContent = orderTitle;
    const badge = document.getElementById("receipt-payment-badge");
    badge.textContent = isUnpaid ? "Unpaid" : "Paid";
    badge.className = "receipt-payment-badge " + (isUnpaid ? "unpaid" : "paid");

    document.getElementById("receipt-payment-method").textContent =
        "Method: " + formatPaymentMethodLabel(options.paymentMethod || order.paymentMethod, options.paymentLabel);

    const itemsList = document.getElementById("receipt-items-list");
    const roundsMap = {};
    (order.items || []).forEach(item => {
        const rNo = item.roundNo || 1;
        if (!roundsMap[rNo]) roundsMap[rNo] = [];
        roundsMap[rNo].push(item);
    });

    const roundKeys = Object.keys(roundsMap).sort((a, b) => Number(a) - Number(b));
    let modalItemsHtml = "";

    roundKeys.forEach(rKey => {
        if (roundKeys.length > 1) {
            modalItemsHtml += `
                <div style="font-weight:800;font-size:11px;color:#0078d4;margin:8px 0 4px;border-bottom:1px solid #e2e8f0;padding-bottom:2px;">
                    ROUND ${rKey}
                </div>
            `;
        }
        modalItemsHtml += roundsMap[rKey].map(item => {
            const qty = item.quantity || 1;
            const price = parseFloat(item.finalPrice) || 0;
            return `
                <div class="receipt-item-row">
                  <span><strong>${qty}x</strong> ${escapeHtml(item.name)}</span>
                  <span>${formatCurrency(price * qty)}</span>
                </div>
            `;
        }).join("");
    });

    itemsList.innerHTML = modalItemsHtml;

    const subtotalLabelEl = document.getElementById("receipt-subtotal")?.parentElement?.querySelector("span:first-child");
    if (subtotalLabelEl) {
        subtotalLabelEl.textContent = isInclusive ? "Subtotal (Pre-tax/SC)" : "Subtotal";
    }

    const serviceLabelEl = document.getElementById("receipt-service")?.parentElement?.querySelector("span:first-child");
    if (serviceLabelEl) serviceLabelEl.textContent = `Service Charge (${serviceRate}%)`;

    const taxLabelEl = document.getElementById("receipt-tax")?.parentElement?.querySelector("span:first-child");
    if (taxLabelEl) {
        taxLabelEl.textContent = `${taxLabel} (${taxRate}%)${isInclusive ? " (Included)" : ""}`;
    }

    document.getElementById("receipt-subtotal").textContent = formatCurrency(bill.subtotal);
    document.getElementById("receipt-service").textContent = formatCurrency(bill.serviceCharge);
    document.getElementById("receipt-tax").textContent = formatCurrency(bill.tax);
    document.getElementById("receipt-total").textContent = formatCurrency(bill.grandTotal);

    const changeRow = document.getElementById("receipt-change-row");
    if (options.changeAmount > 0) {
        changeRow.style.display = "flex";
        document.getElementById("receipt-change").textContent = formatCurrency(options.changeAmount);
    } else {
        changeRow.style.display = "none";
    }

    const qrSection = document.querySelector(".receipt-qr-section");
    const qrDisplay = document.getElementById("receipt-qr-display");
    if (qrSection) qrSection.style.display = "none";
    if (qrDisplay) qrDisplay.innerHTML = "";
    /*
    if (isUnpaid) {
        if (qrSection) qrSection.style.display = "block";
        if (qrDisplay && typeof QRCode !== "undefined") {
            qrDisplay.innerHTML = "";
            new QRCode(qrDisplay, { text: order.orderNo, width: 110, height: 110 });
        }
    } else {
        if (qrSection) qrSection.style.display = "none";
    }
    */

    window.activePrintOrderPayload = { order, ...options };
    if (modal) modal.classList.add("active");
}

function populatePrintCanvas(order, paymentLabel, paymentMethod, changeAmount) {
    const bill = order.billing || {};
    const isInclusive = Boolean(bill.taxInclusivePrice);
    const taxRate = parseFloat(bill.taxRate ?? window.getTaxRate()) || 0;
    const taxLabel = bill.taxLabel || window.getTaxLabel();
    const serviceRate = parseFloat(bill.serviceChargeRate ?? window.getServiceChargeRate()) || 0;
    const company = getCompanyDisplayName();
    const methodLabel = formatPaymentMethodLabel(paymentMethod, paymentLabel);
    const showQr = isPayLaterReceipt(paymentLabel, paymentMethod);

    document.getElementById("print-company-name").textContent = company;

    const addressEl = document.getElementById("print-order-address");
    addressEl.innerHTML = getBranchAddressHtml() || escapeHtml(branchName || "");

    const settledIds = order.settledOpenBillIds || (pos.selectedRoundIds ? Array.from(pos.selectedRoundIds) : []);
    const printOrderNo = settledIds.length > 1
        ? `Tab #${order.tableNo} (${settledIds.length} Rnds)`
        : (order.orderNo || "—");

    document.getElementById("print-order-no").textContent = printOrderNo;
    document.getElementById("print-order-mode").textContent = formatOrderMode(order.orderMode);
    document.getElementById("print-order-branch").textContent = getBranchDisplayName(order);
    document.getElementById("print-order-date").textContent = window.formatLocalizedDateTime(order.orderTime);
    document.getElementById("print-items-container").innerHTML = buildPrintItemsHtml(order.items);

    document.getElementById("print-subtotal").textContent = formatCurrency(bill.subtotal);
    document.getElementById("print-service").textContent = formatCurrency(bill.serviceCharge);
    document.getElementById("print-tax").textContent = formatCurrency(bill.tax);
    document.getElementById("print-total").textContent = formatCurrency(bill.grandTotal);
    document.getElementById("print-payment-method").textContent = methodLabel;

    const printSubtotalRow = document.querySelector("#pos-thermal-print-canvas .pos-print-row:has(#print-subtotal) span:first-child");
    if (printSubtotalRow) {
        printSubtotalRow.textContent = isInclusive ? "Net Subtotal:" : "Subtotal:";
    }

    const printTaxRow = document.querySelector("#pos-thermal-print-canvas .pos-print-row:has(#print-tax) span:first-child");
    if (printTaxRow) {
        printTaxRow.textContent = `${taxLabel} (${taxRate}%)${isInclusive ? " (Inc):" : ":"}`;
    }

    const printServiceRow = document.querySelector("#pos-thermal-print-canvas .pos-print-row:has(#print-service) span:first-child");
    if (printServiceRow) {
        printServiceRow.textContent = `Service Charge (${serviceRate}%):`;
    }

    const isCash = String(paymentMethod || "").toLowerCase() === "cash";
    const cashReceived = parseFloat(order.paidAmount || bill.paidAmount || (parseFloat(changeAmount || 0) + parseFloat(bill.grandTotal || 0))) || 0;
    const cashChange = parseFloat(changeAmount || order.changeAmount || bill.changeAmount) || 0;

    const cashRow = document.getElementById("print-cash-row");
    const changeRow = document.getElementById("print-change-row");

    if (isCash && cashReceived > 0) {
        if (cashRow) {
            cashRow.style.display = "flex";
            document.getElementById("print-cash-received").textContent = formatCurrency(cashReceived);
        }
        if (changeRow) {
            changeRow.style.display = "flex";
            document.getElementById("print-change").textContent = formatCurrency(cashChange);
        }
    } else {
        if (cashRow) cashRow.style.display = "none";
        if (changeRow) changeRow.style.display = "none";
    }

    const qrContainer = document.getElementById("print-qr-container");
    const qrHost = document.getElementById("print-receipt-qr");
    const qrCaption = qrContainer?.querySelector(".pos-print-qr-caption");

    const isRewardQrEnabled = Boolean(
        paymentDetails.enable_reward_qr ??
        paymentDetails.reward_qr_enabled ??
        window.form?.data?.rewardQrEnabled ??
        false
    );

    if (false && showQr) {
      /*
        if (qrContainer) qrContainer.style.display = "block";
        if (qrCaption) {
            qrCaption.style.display = "block";
            qrCaption.textContent = "Scan above QR code for unpaid order";
        }
        */
    } else if (isRewardQrEnabled && order.orderNo) {
        if (qrContainer) qrContainer.style.display = "block";
        if (qrCaption) {
            qrCaption.style.display = "block";
            qrCaption.textContent = "Scan above QR code to collect Reward!";
        }
        if (qrHost && typeof QRCode !== "undefined") {
            qrHost.innerHTML = "";
            new QRCode(qrHost, { text: order.orderNo, width: 120, height: 120 });
        }
    } else {
        if (qrContainer) qrContainer.style.display = "none";
        if (qrCaption) qrCaption.style.display = "none";
        if (qrHost) qrHost.innerHTML = "";
    }
}

// ============================================================
// THERMAL RECEIPT PRINT ENGINE (Hardware USB / Network + Webview)
// ============================================================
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
#ticket div { display: block; }
#ticket span { display: inline; }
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
#ticket td.price,
#ticket .price,
#ticket #print-subtotal,
#ticket #print-service,
#ticket #print-tax,
#ticket #print-total,
#ticket #print-cash-received,
#ticket #print-change {
  text-align: right !important;
  white-space: nowrap !important;
  font-weight: 900 !important;
}
#ticket .mod td {
  font-size: 9pt;
  padding-left: 3mm;
}
#ticket h3, #ticket .pos-print-title {
  display: block;
  text-align: center;
  font-size: 14pt;
  font-weight: 900;
  letter-spacing: 1px;
  margin: 0 0 2mm 0;
}
#ticket .pos-print-meta,
#ticket .pos-print-meta * {
  font-size: 9pt !important;
  font-weight: 700 !important;
  text-align: center;
}
#ticket .pos-print-row {
  display: flex !important;
  justify-content: space-between !important;
  align-items: flex-start !important;
  width: 100% !important;
  gap: 2mm;
}
#ticket .pos-print-grand {
  font-size: 13pt !important;
  font-weight: 900 !important;
}
#ticket .pos-print-divider {
  border-top: 1px dashed #000 !important;
  margin: 4px 0 !important;
}
#print-qr-container {
  display: flex !important;
  justify-content: center !important;
  width: 100% !important;
  margin: 3mm 0 !important;
  text-align: center;
}
#print-qr-container img {
  display: block !important;
  width: 120px !important;
  height: 120px !important;
  margin: 0 auto;
}
.pos-print-round-header {
  font-size: 9.5pt !important;
  font-weight: 900 !important;
  text-transform: uppercase;
  padding: 3px 0 1px 0 !important;
  border-bottom: 1px solid #000;
  margin: 4px 0 3px 0;
  display: flex;
  justify-content: space-between;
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

function printPosReceipt() {
    const payload = window.activePrintOrderPayload;
    if (!payload?.order) {
        showToast("Nothing to print", "warning");
        return;
    }

    populatePrintCanvas(
        payload.order,
        payload.paymentLabel,
        payload.paymentMethod,
        payload.changeAmount || 0
    );

    const $canvas = $("#pos-thermal-print-canvas");
    if (!$canvas.length) {
        showToast("Print error: Canvas container not found.", "error");
        return;
    }

    $canvas.find("#print-receipt-qr").each(function () {
        const host = this;
        let dataUrl = "";
        const canvasEl = host.querySelector("canvas");
        if (canvasEl) {
            try {
                dataUrl = canvasEl.toDataURL("image/png");
            } catch (err) { }
        }
        if (!dataUrl) {
            const existingImg = host.querySelector("img");
            if (existingImg && existingImg.src) dataUrl = existingImg.src;
        }
        host.innerHTML = "";
        if (dataUrl) {
            const img = document.createElement("img");
            img.src = dataUrl;
            img.width = 120;
            img.height = 120;
            img.alt = "QR";
            img.style.cssText = "width:120px;height:120px;display:block;margin:0 auto;";
            host.appendChild(img);
        }
    });

    const ticketHtml = $canvas.html();

    let iframe = document.getElementById("pos-thermal-print-frame");
    if (iframe) iframe.remove();

    iframe = document.createElement("iframe");
    iframe.id = "pos-thermal-print-frame";
    iframe.setAttribute("name", "pos-thermal-print-frame");
    iframe.style.cssText = "position:fixed;left:0;top:0;width:80mm;height:1px;border:0;opacity:0;pointer-events:none;z-index:-1;";
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow.document;
    doc.open();
    doc.write(
        '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Receipt</title><style>' +
        getThermalIframeCss() +
        '</style></head><body><div id="ticket">' +
        ticketHtml +
        "</div></body></html>"
    );
    doc.close();

    const executePrint = function () {
        const htmlContent = doc.documentElement.outerHTML;

        const electronPrint =
            window.posLauncher && typeof window.posLauncher.silentPrint === "function"
                ? window.posLauncher.silentPrint
                : null;

        const androidPrint =
            window.androidKiosk && typeof window.androidKiosk.silentPrint === "function"
                ? window.androidKiosk.silentPrint
                : null;

        if (electronPrint) {
            electronPrint(htmlContent);
        } else if (androidPrint) {
            androidPrint(htmlContent);
        } else {
            try {
                const win = iframe.contentWindow;
                win.focus();
                win.print();
            } catch (err) {
                window.print();
            }
        }

        setTimeout(() => {
            if (iframe && iframe.parentNode) iframe.remove();
        }, 1500);
    };

    if (doc.readyState === "complete") {
        setTimeout(executePrint, 120);
    } else {
        iframe.onload = function () {
            setTimeout(executePrint, 120);
        };
    }
}

function finishCheckoutAndClearCart() {
    pos.clearCart();
    document.getElementById("receipt-modal")?.classList.remove("active");
    closeCheckoutModal();
}

// ============================================================
// CUSTOM QUICK ADD MODAL
// ============================================================
function showCustomItemModal() {
    const modal = document.getElementById("custom-item-modal");
    if (modal) {
        document.getElementById("custom-item-name").value = "";

        const priceInput = document.getElementById("custom-item-price");
        if (priceInput) {
            priceInput.value = "";
            const isZeroDecimal = window.isZeroDecimalCurrency();
            priceInput.placeholder = isZeroDecimal ? "0" : "0.00";
            priceInput.step = isZeroDecimal ? "1" : "0.01";
        }

        document.getElementById("custom-item-qty").value = "1";
        modal.classList.add("active");
    }
}

function closeCustomItemModal() {
    document.getElementById("custom-item-modal")?.classList.remove("active");
}

function addCustomItemToCart() {
    const name = document.getElementById("custom-item-name").value.trim();
    const price = parseFloat(document.getElementById("custom-item-price").value) || 0;
    const qty = parseInt(document.getElementById("custom-item-qty").value) || 1;

    if (!name || price <= 0) {
        showToast("Please enter a description and valid price.", "warning");
        return;
    }

    pos.addCustomItem(name, price, qty);
    closeCustomItemModal();
}

// ============================================================
// SOCKET.IO — LIVE MENU & ORDER REALTIME ENGINE
// ============================================================
function isMenuItemAvailable(item) {
    return item && item.available !== false && item.available !== 0 && item.available !== "";
}

function applyMenuItemAvailabilityUI(itemId, available) {
    const $card = $(`.menu-item-card[data-item-id="${String(itemId)}"]`);
    if (!$card.length) return;

    if (available) {
        $card.removeClass("unavailable");
        $card.find(".item-unavailable-badge").remove();
    } else {
        $card.addClass("unavailable");
        if (!$card.find(".item-unavailable-badge").length) {
            const $nameRow = $card.find(".item-name-row");
            const badge = '<span class="item-unavailable-badge">Unavailable</span>';
            if ($nameRow.length) {
                $nameRow.append(badge);
            } else {
                $card.find(".item-name").first().after(badge);
            }
        }
    }
}

window.toggleMenuItemAvailability = function (msg) {
    const itemId =
        msg && typeof msg === "object"
            ? msg._id || msg.id || msg.itemId || msg.menuId
            : msg;

    if (!itemId) return;

    const item = menuItems.find((i) => String(i._id) === String(itemId));
    if (!item) return;

    const nextAvailable = !isMenuItemAvailable(item);
    item.available = nextAvailable;
    applyMenuItemAvailabilityUI(itemId, nextAvailable);
};

function setupSocket() {
    if (typeof io === "undefined") {
        console.warn("[GMB] Socket.IO not available");
        return;
    }

    var socket = io(window.location.origin, {
        transports: ["websocket"],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        timeout: 20000
    });

    socket.on("connect", function () {
        console.log("Connected", socket.id);
    });
    socket.on("disconnect", function (reason) {
        console.log("Disconnected:", reason);
    });
    socket.on("connect_error", function (err) {
        console.log("Connect Error:", err.message);
    });
    socket.on("reconnect", function (attempt) {
        console.log("Reconnected", attempt);
        fetchPosOrdersList();
        fetchOpenBills(false);
    });

    socket.on("menu_update_v3", function (msg) {
        console.log("⚡ menu_update:", msg);
        window.toggleMenuItemAvailability(msg);
    });

    socket.on("order_update", function (msg) {
        console.log("⚡ [Socket] order_update received:", msg);
        fetchPosOrdersList();
        fetchOpenBills(false);

        if (msg && typeof msg === "object") {
            const updatedId = String(msg._id || msg.id || msg.orderId || "");
            const updatedOrderNo = String(msg.orderNo || "");

            if (pos.loadedOrder) {
                const currentId = String(pos.loadedOrder._id || pos.loadedOrder.id || "");
                const currentOrderNo = String(pos.loadedOrder.orderNo || "");

                if ((updatedId && currentId === updatedId) || (updatedOrderNo && currentOrderNo === updatedOrderNo)) {
                    if (msg.paymentStatus) pos.loadedOrder.paymentStatus = msg.paymentStatus;
                    if (msg.status) pos.loadedOrder.status = msg.status;
                    pos.updateCartHeaderStatus();
                    pos.updateCartActionButtons();
                }
            }
        }
    });
}

// ============================================================
// DOM READY & WORKSPACE INTERACTION CONTROLS
// ============================================================
$(document).ready(function () {
    console.log("🚀 POS Console initializing...");

    renderLocationInfo();
    createModalInBody();
    renderCategories();
    renderMenuItems(pos.currentCategory);
    setupSocket();

    fetchPosOrdersList();
    fetchOpenBills(false);
    
    // ⚡ Start the 15-second backup polling & midnight rollover checker
    startKdsBackgroundPolling(15000);

    // Draggable Blind Menu (Disabled)
    (function initDraggableBlind() {
        return;
    })();
    
    $(document).on("click", "#btn-exit-tab", function (e) {
        e.preventDefault();
        pos.clearCart(true);
        pos.updateCartHeaderStatus();
        pos.updateCartActionButtons();
        showToast("Exited table session. Ready for new order.", "info");
    });

    // Table Selector Input Handling
    const $tableInput = $("#table-number");

    // 1. Update text immediately while typing
    $tableInput.on("input", function () {
        pos.tableNumber = $(this).val().trim() || "T-01";
    });

    // 2. When the user finishes editing (leaves input or changes value), check for open tabs
    $tableInput.on("change", function () {
        const val = $(this).val().trim() || "T-01";
        pos.tableNumber = val;
        checkTableOpenTab(val);
    });

    $tableInput.on("focus click", function () {
        $(this).select();
    });

    $tableInput.on("keydown", function (e) {
        if (e.key === "Enter") {
            $(this).blur(); // Triggers the 'change' event above
        }
    });

    // Mobile Navigation Controls
    $(document).on("click", ".mobile-tab-btn", function (e) {
        e.preventDefault();
        const view = $(this).data("view");
        if (view) switchMobileView(view);
    });

    const originalPosAddItem = pos.addItem;
    pos.addItem = function (...args) {
        originalPosAddItem.apply(this, args);
        if (window.innerWidth <= 768) {
            switchMobileView("cart");
        }
    };

    $(document).on("click", "#mobile-drawer-close-btn", function (e) {
        e.preventDefault();
        switchMobileView("cart");
    });

    // Top Header Mode Switcher
    $("#view-tab-menu").on("click", () => switchLeftPanelView("menu"));
    $("#view-tab-orders").on("click", () => switchLeftPanelView("orders"));

    // KDS Subtabs & Search
    $(document).on("click", ".orders-subtab", function () {
        $(".orders-subtab").removeClass("active");
        $(this).addClass("active");
        kdsActiveFilter = $(this).data("kds-filter");
        renderKdsOrdersGrid();
    });

    $("#orders-kds-search-input").on("input", () => renderKdsOrdersGrid());
    $("#orders-kds-refresh-btn").on("click", () => fetchPosOrdersList(false));

    // Splitter Resizer & Dock Swap
    (function initLayoutControls() {
        const container = document.getElementById("pos-main-container");
        const cartPanel = document.getElementById("cart-panel");
        const resizer = document.getElementById("pos-resizer");
        const dockBtn = document.getElementById("btn-dock-toggle");

        const savedWidth = localStorage.getItem("pos_cart_width");
        if (savedWidth && cartPanel) cartPanel.style.flex = `0 0 ${savedWidth}px`;

        const savedDock = localStorage.getItem("pos_cart_dock");
        if (savedDock === "left" && container) container.classList.add("cart-dock-left");

        dockBtn?.addEventListener("click", () => {
            const isLeft = container.classList.toggle("cart-dock-left");
            localStorage.setItem("pos_cart_dock", isLeft ? "left" : "right");
        });

        if (!resizer || !cartPanel || !container) return;

        let isDragging = false;
        let startX = 0;
        let startWidth = 0;

        function onPointerDown(clientX) {
            isDragging = true;
            startX = clientX;
            startWidth = cartPanel.getBoundingClientRect().width;
            resizer.classList.add("dragging");
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
        }

        function onPointerMove(clientX) {
            if (!isDragging) return;
            const isDockLeft = container.classList.contains("cart-dock-left");
            const delta = clientX - startX;
            let newWidth = isDockLeft ? startWidth + delta : startWidth - delta;

            newWidth = Math.max(280, Math.min(newWidth, 650));
            cartPanel.style.flex = `0 0 ${newWidth}px`;
        }

        function onPointerUp() {
            if (!isDragging) return;
            isDragging = false;
            resizer.classList.remove("dragging");
            document.body.style.cursor = "";
            document.body.style.userSelect = "";
            localStorage.setItem("pos_cart_width", Math.round(cartPanel.getBoundingClientRect().width));
        }

        resizer.addEventListener("mousedown", (e) => onPointerDown(e.clientX));
        window.addEventListener("mousemove", (e) => onPointerMove(e.clientX));
        window.addEventListener("mouseup", onPointerUp);

        resizer.addEventListener("touchstart", (e) => {
            if (e.touches.length > 0) onPointerDown(e.touches[0].clientX);
        }, { passive: true });
        window.addEventListener("touchmove", (e) => {
            if (e.touches.length > 0) onPointerMove(e.touches[0].clientX);
        }, { passive: true });
        window.addEventListener("touchend", onPointerUp);
    })();

    // Header & Cart Events
    $("#quick-lookup-btn").on("click", quickLookupOrder);
    $("#quick-lookup-input").on("keydown", (e) => { if (e.key === "Enter") quickLookupOrder(); });

    $("#menu-search-input").on("input", handleMenuSearch);
    $("#menu-search-clear").on("click", clearMenuSearch);

    $(document).off('click', '#btn-pos-reload').on('click', '#btn-pos-reload', function (e) {
        e.preventDefault();
        e.stopPropagation();
        window.triggerPosPageReload();
    });

    $(document).on("click", ".category-tab", function (e) {
        e.preventDefault();
        pos.currentCategory = $(this).data("category");
        renderCategories();
        renderMenuItems(pos.currentCategory);
    });

    $(document).on("click", ".menu-item-card:not(.unavailable)", function () {
        const itemId = $(this).data("item-id");
        if (!itemId) return;

        const item = menuItems.find((i) => String(i._id) === String(itemId));
        if (!item) return;

        const hasSizes = item.sizes && item.sizes.length > 1;

        const validOptions = (item.options || []).filter(
            (o) => (o.name || o.option || "").toLowerCase() !== "default" || (parseFloat(o.price || o.optionPrice) || 0) > 0
        );
        const hasOptionGroups = item.optionGroups?.length > 0 && validOptions.length > 0;
        const hasSelectionGroups = item.groups?.length > 0 && item.selections?.length > 0;

        if (hasSizes || hasOptionGroups || hasSelectionGroups) {
            showItemModal(itemId);
        } else {
            pos.addItem(item, [], [], 1, "", null);
        }
    });

    $("#quick-add-btn").on("click", showCustomItemModal);
    $("#custom-item-cancel").on("click", closeCustomItemModal);
    $("#custom-item-add").on("click", addCustomItemToCart);

    $(document).on("click", ".qty-btn", function (e) {
        e.stopPropagation();
        const idx = $(this).data("index");
        if ($(this).data("action") === "increase") {
            pos.cart[idx].quantity += 1;
            pos.updateUI();
        } else {
            pos.removeItem(idx);
        }
    });

    $(document).on("click", ".remove-btn", function (e) {
        e.stopPropagation();
        pos.cart.splice($(this).data("index"), 1);
        pos.updateUI();
    });

    $("#clear-cart").on("click", () => {
        if (pos.cart.length) pos.clearCart();
    });

    $(document).on("click", "#checkout-order", function (e) {
        e.preventDefault();
        if (!pos.cart || pos.cart.length === 0) return;
        showCheckoutModal();
    });

    $(document).on("click", "#modal-cancel", function (e) {
        e.preventDefault();
        closeCheckoutModal();
    });

    $("#receipt-print-btn").on("click", printPosReceipt);
    $("#receipt-skip-btn, #receipt-close-btn").on("click", finishCheckoutAndClearCart);

    $(document).on("keydown", function (e) {
        if (e.key === "Escape") {
            closeCustomModal();
            closeCheckoutModal();
            closeCustomItemModal();
            document.getElementById("receipt-modal")?.classList.remove("active");
        }
    });

    // Quick Lookup Interactions
    const lookupInput = document.getElementById("quick-lookup-input");

    lookupInput?.addEventListener("focus", () => {
        if (!openBillsCache.length) {
            fetchOpenBills(true);
        } else {
            renderOpenBillsDropdown(lookupInput.value);
            showOpenBillsDropdown();
        }
    });

    lookupInput?.addEventListener("input", () => {
        renderOpenBillsDropdown(lookupInput.value);
        showOpenBillsDropdown();
    });

    lookupInput?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            hideOpenBillsDropdown();
            quickLookupOrder();
        } else if (e.key === "Escape") {
            hideOpenBillsDropdown();
        }
    });

    $("#quick-lookup-btn").on("click", (e) => {
        e.stopPropagation();
        const dropdown = document.getElementById("open-bills-dropdown");
        if (dropdown && dropdown.style.display === "flex") {
            hideOpenBillsDropdown();
        } else {
            fetchOpenBills(true);
        }
    });

    $("#open-bills-refresh-btn").on("click", (e) => {
        e.stopPropagation();
        fetchOpenBills(true);
    });

    document.addEventListener("click", (e) => {
        if (!e.target.closest("#lookup-bar")) {
            hideOpenBillsDropdown();
        }
    });

    $(document).on("click", "#print-loaded-order", function (e) {
        e.preventDefault();
        if (pos.loadedOrder) {
            showReceiptModal(pos.loadedOrder, {
                paymentLabel: "paid",
                paymentMethod: pos.loadedOrder.paymentMethod || "cash"
            });
        }
    });
    
    $(document).on("click", "#print-unpaid-bill", function (e) {
        e.preventDefault();
        if (!pos.cart || pos.cart.length === 0) return;

        const billingBreakdown = pos.getBillingBreakdown();
        const billOrderSnapshot = {
            ...(pos.loadedOrder || {}),
            orderNo: pos.loadedOrder?.orderNo || "—",
            tableNo: pos.tableNumber || pos.loadedOrder?.tableNo || "T-01",
            branch: branchName,
            orderMode: pos.loadedOrder?.orderMode || "dine_in",
            orderTime: pos.loadedOrder?.orderTime || new Date().toISOString(),
            paymentMethod: "pay_later",
            paymentStatus: "unpaid",
            settledOpenBillIds: pos.selectedRoundIds ? Array.from(pos.selectedRoundIds) : [],
            billing: {
                taxInclusivePrice: billingBreakdown.isTaxInclusive,
                grossItemsTotal: billingBreakdown.grossItemsTotal,
                subtotal: billingBreakdown.subtotal,
                serviceChargeRate: billingBreakdown.serviceChargeRate,
                serviceCharge: billingBreakdown.serviceCharge,
                taxRate: billingBreakdown.taxRate,
                taxLabel: billingBreakdown.taxLabel,
                tax: billingBreakdown.tax,
                grandTotal: billingBreakdown.grandTotal
            },
            items: pos.cart.map((item) => ({
                id: item._id,
                orderNo: item.orderNo || pos.loadedOrder?.orderNo || "",
                roundNo: item.roundNo || 1,
                name: item.displayName || item.name || "Item",
                finalPrice: parseFloat(item.actualPrice) || 0,
                quantity: parseInt(item.quantity, 10) || 1,
                selectedSize: item.selectedSize,
                options: item.options || [],
                selections: item.selections || [],
                notes: item.notes || "",
                isCustom: Boolean(item.isCustom)
            }))
        };

        showReceiptModal(billOrderSnapshot, {
            paymentLabel: "unpaid",
            paymentMethod: "pay_later"
        });
    });

    $(document).on("click", "#clear-cart", function (e) {
        e.preventDefault();
        if (pos.cart.length > 0 || pos.loadedOrder) {
            pos.clearCart();
        }
    });

    // Timezone Clock Loop
    function updateClock() {
        $("#current-datetime").text(window.formatLocalizedDateTime());
    }
    updateClock();
    setInterval(updateClock, 1000);
});
// ============================================================
// 1. CONFIGURATION, CONSTANTS, BRIDGE & GLOBAL STATE
// ============================================================

var originalCategories = [];
var originalVouchers = [];
var globalMenu = [];
var globalVouchers = [];
var appName = form?.data?.appDetails?.name || "reward";
var host = form?.data?.host || window.location.origin;

let sessionTimer = null;
let orderMode = "dine_in";

window.cart = [];
window.xenditOnlineMethod = null;
window._xenditPendingSubmit = false;
window._orderSubmitting = false;
window.currentXenditQrString = "";
window.currentXenditQrSecondsLeft = 0;
window.pendingEdcOrderPayload = null;
window.pendingEdcType = null;

window._activeModalItem = null;
window._activeModalGroups = [];
window._activeModalSelections = [];
window._modalHtmlCache = {};

window.PAYMENT_CONFIG = {
    disableOnlinePayments: true,
    comingSoonBadgeText: "Coming Soon"
};

const MOBILE_CART_TIMEOUT_MS = 35 * 60 * 1000;
const INACTIVITY_THRESHOLD = 60 * 1000;
const WARNING_DURATION = 30;
const AUTO_UPDATE_CHECK_MS = 2 * 60 * 1000;
const OFFLINE_SNAPSHOT_KEY = "kiosk_menu_snapshot";

const ZERO_DECIMAL_CURRENCIES = ["IDR", "JPY", "VND", "KRW", "TWD", "THB", "HUF"];
const CURRENCY_SYMBOLS = {
    IDR: "Rp ",
    SGD: "S$",
    USD: "$",
    EUR: "€",
    GBP: "£",
    JPY: "¥",
    MYR: "RM ",
    THB: "฿",
    TWD: "NT$",
    VND: "₫",
    PHP: "₱",
    CNY: "¥"
};

const DIFY_API_URL = "https://api.dify.ai/v1";
const DIFY_API_KEY = (form?.data?.origin || window.location.origin).endsWith("glozic.dev")
    ? "app-3MdcZ7Yr2pZJq7xGB7vaMOVs"
    : "app-d8UMi1wakKUo4DCPwor4uvkg";

// Universal Native Bridge Wrapper (DualPosKiosk v1.4.2+ with method lookup & localStorage fallback)
const DualKiosk = {
    resolveMethod: (methodName) => {
        if (typeof window.androidKiosk?.[methodName] === "function") {
            return { bridge: window.androidKiosk, fn: window.androidKiosk[methodName] };
        }
        if (typeof window.posLauncher?.[methodName] === "function") {
            return { bridge: window.posLauncher, fn: window.posLauncher[methodName] };
        }
        return null;
    },

    isNative: () => Boolean(window.androidKiosk || window.posLauncher),

    isUpdatePending: () => {
        const resolved = DualKiosk.resolveMethod("isUpdatePending");
        if (!resolved) return false;
        try {
            return Boolean(resolved.fn.call(resolved.bridge));
        } catch (e) {
            return false;
        }
    },

    reload: () => {
        const resolved = DualKiosk.resolveMethod("reloadPage");
        if (resolved) {
            resolved.fn.call(resolved.bridge);
        } else {
            window.location.reload();
        }
    },

    saveSnapshot: (key, data) => {
        const jsonStr = typeof data === "string" ? data : JSON.stringify(data);
        const resolved = DualKiosk.resolveMethod("saveSnapshot");
        if (resolved) {
            try {
                return resolved.fn.call(resolved.bridge, key, jsonStr);
            } catch (e) {
                console.warn("⚠️ Native saveSnapshot failed, falling back to localStorage:", e);
            }
        }
        try {
            localStorage.setItem(`gz_offline_${key}`, jsonStr);
            return true;
        } catch (e) {
            return false;
        }
    },

    getSnapshot: (key) => {
        const resolved = DualKiosk.resolveMethod("getSnapshot");
        if (resolved) {
            try {
                const raw = resolved.fn.call(resolved.bridge, key);
                if (raw && raw !== "{}") return JSON.parse(raw);
            } catch (e) {
                console.warn("⚠️ Native getSnapshot failed:", e);
            }
        }
        try {
            const fallback = localStorage.getItem(`gz_offline_${key}`);
            return fallback ? JSON.parse(fallback) : null;
        } catch (e) {
            return null;
        }
    },

    enqueueOrder: (id, orderNo, payload) => {
        const jsonStr = typeof payload === "string" ? payload : JSON.stringify(payload);
        const resolved = DualKiosk.resolveMethod("enqueueOrder");
        if (resolved) {
            try {
                return Boolean(resolved.fn.call(resolved.bridge, id, orderNo, jsonStr));
            } catch (e) {
                console.error("❌ Native enqueueOrder failed, falling back to localStorage:", e);
            }
        }
        try {
            const q = JSON.parse(localStorage.getItem("gz_offline_order_queue") || "[]");
            q.push({ id, orderNo, payload: jsonStr, createdAt: Date.now() });
            localStorage.setItem("gz_offline_order_queue", JSON.stringify(q));
            return true;
        } catch (e) {
            return false;
        }
    },

    getPendingOrders: () => {
        const resolved = DualKiosk.resolveMethod("getPendingOrders");
        if (resolved) {
            try {
                const raw = resolved.fn.call(resolved.bridge);
                const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
                return Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                return [];
            }
        }
        try {
            return JSON.parse(localStorage.getItem("gz_offline_order_queue") || "[]");
        } catch (e) {
            return [];
        }
    },

    markOrderSynced: (id) => {
        const resolved = DualKiosk.resolveMethod("markOrderSynced");
        if (resolved) {
            try {
                return Boolean(resolved.fn.call(resolved.bridge, id));
            } catch (e) {
                return false;
            }
        }
        try {
            const q = JSON.parse(localStorage.getItem("gz_offline_order_queue") || "[]");
            const filtered = q.filter((item) => String(item.id) !== String(id));
            localStorage.setItem("gz_offline_order_queue", JSON.stringify(filtered));
            return true;
        } catch (e) {
            return false;
        }
    },

    getHubInfo: () => {
        const resolved = DualKiosk.resolveMethod("getHubInfo");
        if (resolved) {
            try {
                return JSON.parse(resolved.fn.call(resolved.bridge));
            } catch (e) {}
        }
        return { isHub: false, hubEndpoint: "" };
    },

    setAlarmLight: (color, mode = "solid", buzzer = false) => {
        const resolved = DualKiosk.resolveMethod("setAlarmLight");
        if (resolved) {
            try {
                resolved.fn.call(resolved.bridge, color, mode, buzzer);
            } catch (e) {}
        }
    }
};

window.DualKiosk = DualKiosk;

function isKioskIdleForUpdate() {
    if (window.isScanToOrderSession()) return false;
    if (window._orderSubmitting) return false;
    if (Array.isArray(window.cart) && window.cart.length > 0) return false;

    const hasOpenModal =
        $("#selection_modal").hasClass("is-active") ||
        $("#global_reset_modal").hasClass("is-active") ||
        $("#global_language_modal").hasClass("is-active") ||
        $("#payment_qr_modal").hasClass("is-open") ||
        $("#xendit_card_modal").hasClass("is-open") ||
        $("#edc_terminal_modal").hasClass("is-open") ||
        $("#gz_terms_modal").css("display") === "flex" ||
        $("#kiosk_table_modal").css("display") === "flex";

    if (hasOpenModal) return false;
    return $("#landing_screen").is(":visible");
}

function applyPendingUpdateIfIdle() {
    if (isKioskIdleForUpdate() && DualKiosk.isUpdatePending()) {
        console.log("🚀 [Auto-Update] New web release ready on disk. Reloading kiosk...");
        DualKiosk.reload();
        return true;
    }
    return false;
}

// ============================================================
// 2. CORE UTILITIES, CURRENCY, TAX & DEVICE CLASSIFIERS
// ============================================================
function escapeHtml(str) {
    return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function setLandingBackground(imagePath) {
    const landingScreen = document.getElementById("landing_screen");
    if (landingScreen) {
        landingScreen.style.setProperty("--landing-bg", `url('${imagePath}')`);
        landingScreen.style.backgroundImage = `url('${imagePath}')`;
    }
}

setLandingBackground(`${host}/assets/louis-hansel-restaurant.jpg`);

window.isKioskDevice = function () {
    if (window.location.pathname.includes("/menu-kiosk")) return true;

    const dev = String(window.form?.data?.device || "").trim().toLowerCase();
    if (dev) return dev.startsWith("k");
    return Boolean(DualKiosk.getSnapshot(OFFLINE_SNAPSHOT_KEY)?.menuItems?.length);
};

window.isScanToOrderSession = function () {
    if (window.isKioskDevice()) return false;
    const qrToken = window.form?.data?.qrToken;
    const dev = String(window.form?.data?.device || "").trim().toLowerCase();
    return dev.startsWith("m") || Boolean(typeof qrToken === "string" && qrToken.trim() !== "");
};

window.resolveCurrentTableNo = function () {
    if (window.form?.data?.tableNo && String(window.form.data.tableNo).trim() !== "") {
        return String(window.form.data.tableNo).trim();
    }
    if (window.form?.data?.table && String(window.form.data.table).trim() !== "") {
        return String(window.form.data.table).trim();
    }

    const tokenObj = window.form?.data?.qrTokenDecoded || window.qrTokenDecoded || {};
    if (tokenObj.tableNo) return String(tokenObj.tableNo).trim();
    if (tokenObj.table) return String(tokenObj.table).trim();

    const badgeText = $("#badge_table_display").text().replace(/Table/i, "").trim();
    if (badgeText && badgeText !== "Select Table") {
        return badgeText;
    }

    try {
        const params = new URLSearchParams(window.location.search);
        const urlTable = params.get("tableNo") || params.get("table");
        if (urlTable) return urlTable.trim();
    } catch (e) {}

    return "";
};

window.getAppCurrencyCode = function () {
    return (window.form?.data?.paymentDetails?.currency || "USD").toUpperCase();
};

window.getAppCurrencySymbol = function () {
    const code = window.getAppCurrencyCode();
    return CURRENCY_SYMBOLS[code] !== undefined ? CURRENCY_SYMBOLS[code] : code + " ";
};

window.isZeroDecimalCurrency = function () {
    return ZERO_DECIMAL_CURRENCIES.includes(window.getAppCurrencyCode());
};

window.formatCurrency = function (amount, includeSymbol = true) {
    const val = parseFloat(amount) || 0;
    const symbol = includeSymbol ? window.getAppCurrencySymbol() : "";

    if (window.isZeroDecimalCurrency()) {
        return `${symbol}${Math.round(val).toLocaleString("id-ID")}`;
    }
    const formatted = val.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
    return `${symbol}${formatted}`;
};

window.isTaxInclusive = function () {
    const pd = window.form?.data?.paymentDetails || {};
    const company = pd.company?.[0] || {};
    return Boolean(company.taxInclusivePrice ?? pd.taxInclusivePrice ?? false);
};

window.getServiceChargeRate = function () {
    const pd = window.form?.data?.paymentDetails || {};
    const company = pd.company?.[0] || {};
    return parseFloat(company.serviceChargeRate ?? pd.serviceChargeRate ?? 0) || 0;
};

window.getTaxRate = function () {
    const pd = window.form?.data?.paymentDetails || {};
    const company = pd.company?.[0] || {};
    return parseFloat(company.taxRate ?? pd.taxRate ?? 0) || 0;
};

window.getTaxLabel = function () {
    const pd = window.form?.data?.paymentDetails || {};
    const company = pd.company?.[0] || {};
    return company.taxLabel || pd.taxLabel || "Tax";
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
        subtotal = combinedMultiplier > 0 ? gross / combinedMultiplier : gross;
        serviceCharge = subtotal * rSc;
        tax = (subtotal + serviceCharge) * rTax;
    } else {
        subtotal = gross;
        serviceCharge = subtotal * rSc;
        tax = (subtotal + serviceCharge) * rTax;
        grandTotal = subtotal + serviceCharge + tax;
    }

    return {
        isTaxInclusive: isInclusive,
        grossItemsTotal: gross,
        subtotal: subtotal,
        serviceChargeRate: scRate,
        serviceCharge: serviceCharge,
        taxRate: taxRate,
        taxLabel: taxLabel,
        tax: tax,
        grandTotal: grandTotal
    };
};

window.isAiAssistantEnabled = function () {
    const pd = window.form?.data?.paymentDetails || window.form?.paymentDetails || {};
    const company = Array.isArray(pd.company) ? pd.company[0] || {} : {};
    const raw =
        company.aiAssistant !== undefined
            ? company.aiAssistant
            : pd.aiAssistant !== undefined
            ? pd.aiAssistant
            : window.form?.data?.aiAssistant;

    return raw === true || String(raw).trim().toLowerCase() === "true";
};

// ============================================================
// 3. THEME, LANGUAGE & TERMS ENGINES
// ============================================================
function hexToRgba(hex, alpha) {
    hex = hex.replace("#", "");
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function darkenColor(hex, percent) {
    hex = hex.replace("#", "");
    let r = parseInt(hex.substring(0, 2), 16);
    let g = parseInt(hex.substring(2, 4), 16);
    let b = parseInt(hex.substring(4, 6), 16);

    r = Math.max(0, Math.min(255, r - (r * percent) / 100));
    g = Math.max(0, Math.min(255, g - (g * percent) / 100));
    b = Math.max(0, Math.min(255, b - (b * percent) / 100));

    return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

window.applyThemeFromConfig = function () {
    try {
        const themeConfig = window.form?.data?.theme || {};
        if (!themeConfig || Object.keys(themeConfig).length === 0) return;

        const themeVars = {
            primary: "--theme-primary",
            primaryDark: "--theme-primary-dark",
            primaryLight: "--theme-primary-light",
            accent: "--theme-accent",
            background: "--theme-background",
            text: "--theme-text",
            textLight: "--theme-text-light",
            border: "--theme-border",
            borderDark: "--theme-border-dark",
            hover: "--theme-hover",
            white: "--theme-white"
        };

        const root = document.documentElement;
        Object.keys(themeVars).forEach((key) => {
            if (themeConfig[key]) {
                root.style.setProperty(themeVars[key], themeConfig[key]);
            }
        });

        if (!themeConfig.hover && themeConfig.primary) {
            root.style.setProperty("--theme-hover", hexToRgba(themeConfig.primary, 0.1));
        }
        if (!themeConfig.primaryDark && themeConfig.primary) {
            root.style.setProperty("--theme-primary-dark", darkenColor(themeConfig.primary, 20));
        }

        const wrapper = document.querySelector(".dynamo-wrapper");
        if (wrapper) wrapper.classList.add("theme-applied");

        if (typeof window.updateCartUI === "function") window.updateCartUI();
        if (typeof window.calculateTotals === "function") window.calculateTotals();
    } catch (error) {
        console.error("Failed to apply theme:", error);
    }
};

window.watchThemeChanges = function () {
    let lastThemeJSON = "";
    setInterval(() => {
        try {
            const currentTheme = window.form?.data?.theme || {};
            const currentThemeJSON = JSON.stringify(currentTheme);
            if (currentThemeJSON !== lastThemeJSON && currentThemeJSON !== "{}") {
                lastThemeJSON = currentThemeJSON;
                window.applyThemeFromConfig();
            }
        } catch (error) {}
    }, 2000);
};

function getLanguageDisplayName(langCode) {
    if (!langCode) return "";
    const code = String(langCode).toLowerCase();
    const nativeNames = {
        en: "English",
        zh: "中文",
        ja: "日本語",
        id: "Bahasa Indonesia",
        ms: "Bahasa Melayu",
        ko: "한국어",
        th: "ไทย",
        vi: "Tiếng Việt",
        fr: "Français",
        de: "Deutsch",
        es: "Español",
        it: "Italiano",
        pt: "Português",
        ru: "Русский",
        ar: "العربية",
        hi: "हिन्दी",
        tl: "Tagalog"
    };
    if (nativeNames[code]) return nativeNames[code];

    try {
        if (typeof Intl !== "undefined" && Intl.DisplayNames) {
            const displayNames = new Intl.DisplayNames([code], { type: "language" });
            const displayName = displayNames.of(code);
            if (displayName && displayName !== code) {
                return displayName.charAt(0).toUpperCase() + displayName.slice(1);
            }
        }
    } catch (e) {}

    return code.toUpperCase();
}

function getDefaultLanguage() {
    try {
        const company = window.form?.data?.paymentDetails?.company;
        if (Array.isArray(company) && company[0]?.language) {
            return String(company[0].language).toLowerCase();
        }
    } catch (e) {}
    return "en";
}

function getAvailableLanguages() {
    try {
        const company = window.form?.data?.paymentDetails?.company;
        if (Array.isArray(company) && company[0]?.languageTags) {
            const tags = company[0].languageTags;
            if (typeof tags === "string") {
                return tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
            }
            if (Array.isArray(tags)) {
                return tags.map((t) => String(t).toLowerCase());
            }
        }
    } catch (e) {}
    return ["en"];
}

function getTermsElementSelector(langCode) {
    const code = (langCode || "en").toLowerCase();
    const termsArray = window.form?.data?.paymentDetails?.company?.[0]?.terms || [];
    if (termsArray.some((t) => String(t.termLanguage).toLowerCase() === code)) {
        return ".lang-" + code;
    }
    if (termsArray.length > 0) {
        return ".lang-" + String(termsArray[0].termLanguage).toLowerCase();
    }
    return null;
}

function getUILabels(lang) {
    const code = (lang || "en").toLowerCase();
    const uiLabels = {
        en: {
            dineIn: "Eat In",
            takeOut: "Take Out",
            terms: "Terms of Use",
            termsTitle: "Terms of Use Agreement",
            closeAndAccept: "Close and Accept",
            pleaseSelect: "Please select your dining option to start ordering",
            searchPlaceholder: "Search menu..."
        },
        id: {
            dineIn: "Makan",
            takeOut: "Bungkus",
            terms: "Ketentuan Penggunaan",
            termsTitle: "Ketentuan Penggunaan",
            closeAndAccept: "Tutup dan Terima",
            pleaseSelect: "Silakan pilih opsi makan Anda untuk mulai memesan",
            searchPlaceholder: "Cari menu..."
        },
        zh: {
            dineIn: "堂食",
            takeOut: "外卖",
            terms: "使用条款",
            termsTitle: "使用条款协议",
            closeAndAccept: "关闭并接受",
            pleaseSelect: "请选择您的用餐方式以开始点餐",
            searchPlaceholder: "搜索菜单..."
        },
        ja: {
            dineIn: "店内",
            takeOut: "テイクアウト",
            terms: "利用規約",
            termsTitle: "利用規約",
            closeAndAccept: "同意して閉じる",
            pleaseSelect: "ご利用方法を選択してご注文を開始してください",
            searchPlaceholder: "メニューを検索..."
        }
    };
    return uiLabels[code] || uiLabels.en;
}

function renderLanguageButtons() {
    const buttons = document.querySelectorAll(".gz-lang-selector");
    if (!buttons.length) return;

    const enabledLangs = getAvailableLanguages();
    buttons.forEach((btn) => {
        const code = (btn.getAttribute("data-lang") || "").toLowerCase();
        if (enabledLangs.length && !enabledLangs.includes(code)) {
            btn.style.display = "none";
            return;
        }
        btn.style.display = "";
        btn.textContent = getLanguageDisplayName(code);
    });
}

function setActiveLanguageButton(langCode) {
    document.querySelectorAll(".gz-lang-selector").forEach((btn) => {
        const isMatch = btn.getAttribute("data-lang") === langCode;
        btn.classList.toggle("active", isMatch);
        btn.style.borderColor = isMatch ? "#002663" : "#e2e8f0";
    });
}

function renderLanguageModalRows() {
    const container = document.getElementById("global_language_modal_list");
    if (!container) return;

    const langs = getAvailableLanguages();
    container.innerHTML = "";

    langs.forEach((code) => {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "gz-lang-row-btn";
        row.setAttribute("data-lang", code);
        row.innerHTML = `
            <span class="gz-lang-row-label">${getLanguageDisplayName(code)}</span>
            <span class="material-icons check-icon" id="lang_check_${code}" style="display:none;">check</span>
        `;
        row.addEventListener("click", () => window.applyGlobalLanguage(code));
        container.appendChild(row);
    });
}

window.openLanguageModal = function () {
    renderLanguageModalRows();
    const currentLang = (window.form?.data?.language || getDefaultLanguage()).toLowerCase();

    $(".gz-lang-row-btn").removeClass("is-selected-lang");
    $(".check-icon").hide();

    const checkIcon = document.getElementById("lang_check_" + currentLang);
    if (checkIcon) {
        checkIcon.parentElement?.classList.add("is-selected-lang");
        $(checkIcon).show();
    }
    $("#global_language_modal").css("display", "flex").addClass("is-active");
};

window.closeLanguageModal = function () {
    $("#global_language_modal").removeClass("is-active").css("display", "none");
};

window.applyGlobalLanguage = function (targetLang) {
    if (!targetLang) return;
    window.applyLanguageToPage(targetLang);
    window.closeLanguageModal();
};

window.updateTermsModalContext = function (langCode) {
    const chosenLang = (langCode || "en").toLowerCase();
    const isMobileScan = window.innerWidth <= 768 || /Mobi|Android|iPhone/i.test(navigator.userAgent);

    $('#gz_terms_modal [class*="lang-"]').hide();
    const selector = getTermsElementSelector(chosenLang);
    if (selector) {
        $("#gz_terms_modal " + selector).show();
    }

    const labels = getUILabels(chosenLang);
    const titleEl = document.getElementById("terms_modal_title");
    if (titleEl) titleEl.textContent = labels.termsTitle || "Terms of Use";

    const closeLabelEl = document.getElementById("terms_close_label");
    if (closeLabelEl) closeLabelEl.textContent = labels.closeAndAccept || "Close and Accept";

    if (isMobileScan) {
        $("#gz_terms_modal .gz-terms-kiosk-text").hide();
        $("#gz_terms_modal .gz-terms-mobile-text").show();
    } else {
        $("#gz_terms_modal .gz-terms-mobile-text").hide();
        $("#gz_terms_modal .gz-terms-kiosk-text").show();
    }
};

window.applyLanguageToPage = function (chosenLang) {
    if (!chosenLang) chosenLang = getDefaultLanguage();
    if (window.form?.data) window.form.data.language = chosenLang;

    const labels = getUILabels(chosenLang);
    const welcomeText = document.querySelector(".gz-welcome-text");
    if (welcomeText) welcomeText.textContent = labels.pleaseSelect;

    const dineInBtn = document.querySelector('.gz-btn-mode[data-mode="dine_in"] b');
    if (dineInBtn) dineInBtn.textContent = labels.dineIn;

    const takeOutBtn = document.querySelector('.gz-btn-mode[data-mode="take_away"] b');
    if (takeOutBtn) takeOutBtn.textContent = labels.takeOut;

    const termsLink = document.getElementById("gz_trigger_terms");
    if (termsLink) termsLink.textContent = labels.terms;

    const searchInput = document.getElementById("menuSearchInput");
    if (searchInput) searchInput.placeholder = labels.searchPlaceholder || "Search menu...";

    setActiveLanguageButton(chosenLang);
    window.reRenderMenuWithLocalization(chosenLang);
    window.updateTermsModalContext(chosenLang);
};

// ============================================================
// 4. OFFLINE SNAPSHOT HYDRATION, SLIDER, TABLE MODAL & MENU
// ============================================================
window.persistMenuSnapshot = function () {
    const menuItems = window.form?.data?.menu || window.globalMenu || [];
    const categories = window.form?.data?.categories || window.originalCategories || [];
    if (!menuItems.length || !categories.length) return;

    DualKiosk.saveSnapshot(OFFLINE_SNAPSHOT_KEY, {
        categories,
        menuItems,
        memberVouchers: window.form?.data?.memberVouchers || window.originalVouchers || [],
        paymentDetails: window.form?.data?.paymentDetails || {},
        theme: window.form?.data?.theme || {},
        timestamp: Date.now()
    });
};

window.hydrateOfflineMenuSnapshot = function () {
    const cached = DualKiosk.getSnapshot(OFFLINE_SNAPSHOT_KEY);
    if (!cached || !Array.isArray(cached.menuItems) || !cached.menuItems.length) {
        return false;
    }

    if (!window.form) window.form = { data: {} };
    if (!window.form.data) window.form.data = {};

    window.form.data.menu = cached.menuItems;
    window.form.data.categories = cached.categories || [];
    window.form.data.memberVouchers = cached.memberVouchers || [];
    if (cached.paymentDetails && Object.keys(cached.paymentDetails).length > 0) {
        window.form.data.paymentDetails = cached.paymentDetails;
    }
    if (cached.theme && Object.keys(cached.theme).length > 0) {
        window.form.data.theme = cached.theme;
    }

    window.globalMenu = cached.menuItems;
    window.originalCategories = JSON.parse(JSON.stringify(cached.categories || []));
    window.originalVouchers = JSON.parse(JSON.stringify(cached.memberVouchers || []));
    originalCategories = window.originalCategories;
    originalVouchers = window.originalVouchers;
    window.globalCategories = window.originalCategories;
    window.globalVouchers = window.originalVouchers;

    return true;
};

let offlineRedirectGuardInstalled = false;

function blockOfflineProtectedRedirect() {
    if (navigator.onLine) return;
    window.onbeforeunload = null;
}

function renderOfflineKioskFallback() {
    if (!window.isKioskDevice() || navigator.onLine) return;
    if ($("#menu_container").is(":visible") || $("#checkout").is(":visible")) return;

    blockOfflineProtectedRedirect();

    const rootEl = document.getElementById("root");
    if (rootEl) {
        rootEl.style.removeProperty("display");
        rootEl.style.setProperty("display", "block", "important");
    }

    const hydrated = window.hydrateOfflineMenuSnapshot();
    const lang = window.form?.data?.language || getDefaultLanguage();
    window.applyThemeFromConfig();

    const $landing = $("#landing_screen");
    if ($landing.length) {
        $landing
            .attr("style", "display: flex !important; z-index: 99999 !important;")
            .closest('[ref="component"]')
            .attr("style", "display: block !important;");
        setLandingBackground(`${host}/assets/louis-hansel-restaurant.jpg`);
        if (hydrated && !$("#food_list .gz-food-card").length) {
            window.rebuildMenuWithData(lang);
        }
    }
}

setInterval(() => {
    if (!navigator.onLine && window.isKioskDevice()) {
        const hasProtectedMsg = (document.body?.textContent || "").toLowerCase().includes("this page is protected");
        if (hasProtectedMsg) {
            console.log("🛡️ [Offline Guard] Gray protected screen detected. Purging now...");
            renderOfflineKioskFallback();
        }
    }
}, 500);

if (!navigator.onLine) {
    blockOfflineProtectedRedirect();
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", renderOfflineKioskFallback);
    } else {
        setTimeout(renderOfflineKioskFallback, 100);
    }
}

function guardOfflineKioskNavigation() {
    if (!window.isKioskDevice() || navigator.onLine) return;
    blockOfflineProtectedRedirect();
    renderOfflineKioskFallback();
}

const sliderConfig = {
    interval: 4000,
    currentIndex: 0,
    slides: [],
    timer: null,
    isPaused: false
};

function initSlider() {
    const sliderImages = window.form?.data?.sliderBackground || [];
    const landingScreen = document.getElementById("landing_screen");
    if (!landingScreen) return;

    landingScreen.classList.remove("has-static-bg");
    if (sliderImages.length === 0) {
        landingScreen.classList.add("has-static-bg");
        return;
    }

    const container = document.getElementById("sliderContainer");
    const dotsContainer = document.getElementById("sliderDots");
    if (!container) return;

    container.innerHTML = '<div class="gz-slider-overlay"></div>';
    dotsContainer.innerHTML = "";
    sliderConfig.slides = [];

    sliderImages.forEach((imageUrl, index) => {
        const slide = document.createElement("div");
        slide.className = `gz-slider-slide ${index === 0 ? "active" : ""}`;
        slide.style.backgroundImage = `url('${imageUrl}')`;
        slide.dataset.index = index;
        container.appendChild(slide);
        sliderConfig.slides.push(slide);

        const dot = document.createElement("button");
        dot.className = `gz-slider-dot ${index === 0 ? "active" : ""}`;
        dot.dataset.index = index;
        dot.setAttribute("aria-label", `Slide ${index + 1}`);
        dot.addEventListener("click", function () {
            goToSlide(parseInt(this.dataset.index, 10));
        });
        dotsContainer.appendChild(dot);
    });

    sliderConfig.currentIndex = 0;
    startSlider();
}

function goToSlide(index) {
    const slides = sliderConfig.slides;
    const dots = document.querySelectorAll(".gz-slider-dot");
    if (!slides.length || index === sliderConfig.currentIndex) return;

    slides[sliderConfig.currentIndex]?.classList.remove("active");
    dots[sliderConfig.currentIndex]?.classList.remove("active");

    sliderConfig.currentIndex = index;

    slides[index]?.classList.add("active");
    dots[index]?.classList.add("active");
}

function nextSlide() {
    if (!sliderConfig.slides.length) return;
    goToSlide((sliderConfig.currentIndex + 1) % sliderConfig.slides.length);
}

function prevSlide() {
    if (!sliderConfig.slides.length) return;
    goToSlide((sliderConfig.currentIndex - 1 + sliderConfig.slides.length) % sliderConfig.slides.length);
}

function startSlider() {
    if (sliderConfig.timer) clearInterval(sliderConfig.timer);
    if (sliderConfig.slides.length <= 1) return;

    sliderConfig.timer = setInterval(() => {
        if (!sliderConfig.isPaused) nextSlide();
    }, sliderConfig.interval);
}

function stopSlider() {
    if (sliderConfig.timer) {
        clearInterval(sliderConfig.timer);
        sliderConfig.timer = null;
    }
}

function setupSwipeEvents() {
    const container = document.getElementById("sliderContainer");
    if (!container) return;

    let touchStartX = 0;
    container.addEventListener("touchstart", (e) => {
        touchStartX = e.changedTouches[0].screenX;
        sliderConfig.isPaused = true;
    }, { passive: true });

    container.addEventListener("touchend", (e) => {
        const diff = touchStartX - e.changedTouches[0].screenX;
        if (Math.abs(diff) > 50) {
            diff > 0 ? nextSlide() : prevSlide();
        }
        setTimeout(() => { sliderConfig.isPaused = false; }, 3000);
    }, { passive: true });
}

let kioskTableSuccessCallback = null;

window.openKioskTableModal = function (onSuccess) {
    kioskTableSuccessCallback = typeof onSuccess === "function" ? onSuccess : null;
    $("#kiosk_table_input").val(window.form?.data?.tableNo || "");
    $("#kiosk_table_modal").css("display", "flex");
    setTimeout(() => $("#kiosk_table_input").focus(), 100);
};

window.closeKioskTableModal = function () {
    $("#kiosk_table_modal").css("display", "none");
    kioskTableSuccessCallback = null;
};

window.appendTableKey = function (key) {
    const input = document.getElementById("kiosk_table_input");
    if (input && input.value.length < 8) input.value += key;
};

window.backspaceTableKey = function () {
    const input = document.getElementById("kiosk_table_input");
    if (input) input.value = input.value.slice(0, -1);
};

window.clearTableKey = function () {
    const input = document.getElementById("kiosk_table_input");
    if (input) input.value = "";
};

window.saveKioskTableNumber = async function () {
    const val = $("#kiosk_table_input").val().trim();
    if (!val) {
        alert("Please enter a valid table number.");
        return;
    }

    if (window.form?.data) window.form.data.tableNo = val;
    $("#badge_table_display").text("Table " + val);
    $("#kiosk_table_modal").css("display", "none");

    if (window.isScanToOrderSession()) {
        await window.fetchTableOpenBills(val);
    }

    if (typeof kioskTableSuccessCallback === "function") {
        const cb = kioskTableSuccessCallback;
        kioskTableSuccessCallback = null;
        cb();
        return;
    }

    if ($("#landing_screen").is(":visible")) {
        window.enterMenuOrderingView();
    }
};

window.refreshMenuData = async function () {
    const currentLang = window.form?.data?.language || "en";

    if (!navigator.onLine) {
        const hydrated = window.hydrateOfflineMenuSnapshot();
        if (hydrated) {
            $("#food_list").empty();
            window.rebuildMenuWithData(currentLang);
            setTimeout(() => window.rebindScrollSynchronization(), 100);
            return true;
        }
        return false;
    }

    try {
        const branch = window.form?.data?.branchCode || window.form?.data?.branch || "";
        const welcomeText = $(".gz-kiosk-welcome p");
        const originalText = welcomeText.text();
        welcomeText.html('Updating menu... <span class="refresh-spinner"></span>');
        $(".gz-kiosk-welcome").addClass("menu-refreshing");

        const response = await fetch(`${host}/endpoint/menu-data?branch=${encodeURIComponent(branch)}`, {
            method: "GET",
            headers: { tenant: "dynamo", "Content-Type": "application/json" }
        });

        if (!response.ok) throw new Error("Failed to fetch menu data: " + response.statusText);
        const data = await response.json();

        if (!data?.menu) throw new Error("Invalid data structure received");

        window.globalMenu = data.menu;

        if (window.form?.data) {
            window.form.data.menu = data.menu;
            if (window.originalCategories.length > 0) window.form.data.categories = window.originalCategories;
            if (window.originalVouchers.length > 0) window.form.data.memberVouchers = window.originalVouchers;
            window.form.data.language = currentLang;
        }

        window.persistMenuSnapshot();

        welcomeText.text(originalText);
        $(".gz-kiosk-welcome").removeClass("menu-refreshing");

        $("#food_list").empty();
        window.rebuildMenuWithData(currentLang);
        setTimeout(() => window.rebindScrollSynchronization(), 100);
        return true;
    } catch (error) {
        console.warn("⚠️ Online menu refresh failed, attempting snapshot fallback:", error);
        $(".gz-kiosk-welcome").removeClass("menu-refreshing");

        if (window.hydrateOfflineMenuSnapshot()) {
            $("#food_list").empty();
            window.rebuildMenuWithData(currentLang);
            setTimeout(() => window.rebindScrollSynchronization(), 100);
            return true;
        }
        return false;
    }
};

window.rebuildMenuWithData = function (lang) {
    const menuData = window.form?.data?.menu || window.globalMenu || [];
    const categoryData = window.form?.data?.categories || window.originalCategories || [];
    const vouchersData = window.form?.data?.memberVouchers || window.originalVouchers || [];

    const foodContainer = $("#food_list");
    foodContainer.empty();

    if (!categoryData.length) {
        foodContainer.html('<div style="padding: 40px; text-align: center; color: #666;">Menu is currently empty. Please try again later.</div>');
        return;
    }
    if (!menuData.length) {
        foodContainer.html('<div style="padding: 40px; text-align: center; color: #666;">No menu items available.</div>');
        return;
    }

    const categoryScroll = $(".gz-category-scroll");
    categoryScroll.empty();

    categoryData.forEach((cat, index) => {
        const localized = Array.isArray(cat.displayNames) ? cat.displayNames.find((d) => d.language === lang) : null;
        const catName = localized?.displayName || cat.name;
        const isActive = index === 0 ? "active" : "";
        categoryScroll.append(`
            <button class="gz-cat-tab ${isActive}" data-cat="${cat.sid}">
                <span class="gz-cat-tab-text">${catName}</span>
            </button>
        `);
    });

    let hasItems = false;

    categoryData.forEach((cat) => {
        const localizedCat = Array.isArray(cat.displayNames) ? cat.displayNames.find((d) => d.language === lang) : null;
        const catHeaderName = localizedCat?.displayName || cat.name;

        const filteredItems = menuData.filter(
            (item) => String(item.category?.value || item.category) === String(cat.sid)
        );
        if (!filteredItems.length) return;

        hasItems = true;
        let sectionHtml = `<div class="gz-category-section" id="cat_sec_${cat.sid}" data-cat-id="${cat.sid}"><h3 class="gz-category-heading">${catHeaderName}</h3><div class="gz-food-grid">`;

        filteredItems.forEach((item) => {
            const imgUrl = item.photo?.[0]?.url || "";
            let displayName = item.name;
            let displayShortDesc = item.shortDescription || "";
            const isAvailable = item.available > 0;

            if (Array.isArray(item.displayNames)) {
                const localizedItem = item.displayNames.find((d) => d.language === lang);
                if (localizedItem) {
                    displayName = localizedItem.displayName || displayName;
                    displayShortDesc = localizedItem.displayShortDescription || displayShortDesc;
                }
            }

            let subLanguageName = "";
            if (Array.isArray(item.displayNames)) {
                const secondaryLang = lang === "en" ? "zh" : "en";
                const secondaryTarget = item.displayNames.find((d) => d.language === secondaryLang);
                if (secondaryTarget?.displayName) {
                    subLanguageName = secondaryTarget.displayName;
                } else if (secondaryLang !== "en") {
                    subLanguageName = item.displayNames.find((d) => d.language === "en")?.displayName || "";
                }
            } else if (lang !== "en") {
                subLanguageName = item.name;
            }

            const subtitleMarkup = (subLanguageName && subLanguageName !== displayName)
                ? `<div class="gz-food-subtitle" style="font-size: 13px; font-weight: 500; color: #64748b; line-height: 1.1; margin-top: 2px;">${subLanguageName}</div>`
                : "";

            const hasVoucher = vouchersData.some(
                (mv) => mv.status === "active" && mv.remainingQuantity > 0 && mv.voucher?.[0]?.applicableItems.includes(item._id)
            );
            const voucherIconMarkup = hasVoucher
                ? '<span class="material-icons voucher-icon" style="font-size:16px; color:#FF6B35; vertical-align:middle;">confirmation_number</span>'
                : "";

            const unavailableBadge = !isAvailable
                ? '<span class="unavailable-badge" style="font-size:11px; background:#dc2626; color:#fff; padding:2px 10px; border-radius:12px; margin-left:8px; font-weight:700; display:inline-block; text-transform:uppercase; letter-spacing:0.5px;">Unavailable</span>'
                : "";

            const buttonText = isAvailable ? "Select" : "Unavailable";
            const buttonIcon = isAvailable ? "chevron_right" : "block";
            const buttonDisabled = !isAvailable ? "disabled" : "";

            sectionHtml +=
                `<div class="gz-food-card${!isAvailable ? " unavailable" : ""}">` +
                `<img src="${imgUrl}" class="gz-food-img" alt="${displayName}" decoding="async">` +
                `<div class="gz-food-content">` +
                `<div class="gz-food-name-wrapper" style="display: flex; flex-direction: column; gap: 2px;">` +
                `<div class="gz-food-name" style="font-size: 18px; font-weight: 800; color: #2d3748; line-height: 1.2;">${displayName} ${voucherIconMarkup} ${unavailableBadge}</div>` +
                subtitleMarkup +
                `</div>` +
                `<div class="gz-food-desc" style="font-size: 11px; color: #666; margin-bottom: 4px; height: 34px; overflow: hidden;">${displayShortDesc}</div>` +
                `<div class="gz-food-price">${window.formatCurrency(item.price)}</div>` +
                `<button class="gz-btn-add${!isAvailable ? " disabled" : ""}" data-id="${item._id}" ${buttonDisabled}>${buttonText} <span class="material-icons" style="font-size:18px; margin-left:4px;">${buttonIcon}</span></button>` +
                `</div></div>`;
        });

        sectionHtml += "</div></div>";
        foodContainer.append(sectionHtml);
    });

    if (!hasItems) {
        foodContainer.html('<div style="padding: 40px; text-align: center; color: #666;">No menu items available in any category.</div>');
    }

    $(".gz-cat-tab").removeClass("active").first().addClass("active");
    const scrollContainer = document.getElementById("food_list");
    if (scrollContainer) scrollContainer.scrollTop = 0;

    setTimeout(() => window.rebindScrollSynchronization(), 200);
    setTimeout(() => reinitSearch(), 100);
};

window.reRenderMenuWithLocalization = function (lang) {
    window.rebuildMenuWithData(lang);
    setTimeout(() => reinitSearch(), 100);
};

window.toggleMenuItemAvailability = function (menuIdOrMsg) {
    const menuId = (menuIdOrMsg && typeof menuIdOrMsg === "object")
        ? String(menuIdOrMsg._id || menuIdOrMsg.id || menuIdOrMsg.menuId || "")
        : String(menuIdOrMsg || "");
    if (!menuId) return;

    const lists = [];
    if (Array.isArray(window.globalMenu)) lists.push(window.globalMenu);
    if (Array.isArray(window.form?.data?.menu) && window.form.data.menu !== window.globalMenu) {
        lists.push(window.form.data.menu);
    }

    let newAvailable = null;
    lists.forEach((list) => {
        const item = list.find((m) => String(m._id) === menuId);
        if (!item) return;
        if (newAvailable === null) newAvailable = item.available > 0 ? 0 : 1;
        item.available = newAvailable;
    });

    const $btn = $('.gz-btn-add[data-id="' + menuId + '"]');
    if (!$btn.length) return;

    const $card = $btn.closest(".gz-food-card");
    const makeAvailable = newAvailable !== null ? newAvailable > 0 : $card.hasClass("unavailable");
    const $name = $card.find(".gz-food-name").first();

    if (makeAvailable) {
        $card.removeClass("unavailable");
        $name.find(".unavailable-badge").remove();
        $btn.removeClass("disabled").prop("disabled", false);
    } else {
        $card.addClass("unavailable");
        if (!$name.find(".unavailable-badge").length) {
            $name.append('<span class="unavailable-badge" style="font-size:11px; background:#dc2626; color:#fff; padding:2px 10px; border-radius:12px; margin-left:8px; font-weight:700; display:inline-block; text-transform:uppercase; letter-spacing:0.5px;">Unavailable</span>');
        }
        $btn.addClass("disabled").prop("disabled", true);
    }

    $btn.html(
        `${makeAvailable ? "Select" : "Unavailable"} <span class="material-icons" style="font-size:18px; margin-left:4px;">${makeAvailable ? "chevron_right" : "block"}</span>`
    );
};

// ============================================================
// 5. MENU SEARCH, SCROLL SYNC & MOBILE HEADER OBSERVER
// ============================================================
function highlightText(text, searchTerm) {
    const regex = new RegExp(`(${searchTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
    return text.replace(regex, '<span class="gz-search-highlight">$1</span>');
}

function searchMenuItems(searchTerm) {
    searchTerm = searchTerm.trim().toLowerCase();
    const foodCards = document.querySelectorAll(".gz-food-card");
    const categorySections = document.querySelectorAll(".gz-category-section");
    const searchResultsCount = document.querySelector(".gz-search-results-count");
    const searchEmpty = document.querySelector(".gz-search-empty");

    if (searchEmpty) searchEmpty.classList.remove("active");

    if (searchTerm === "") {
        foodCards.forEach((card) => {
            card.style.display = "";
            const nameElement = card.querySelector(".gz-food-name");
            const originalText = nameElement?.getAttribute("data-original-text");
            if (originalText) {
                nameElement.innerHTML = originalText;
                nameElement.removeAttribute("data-original-text");
            }
        });
        categorySections.forEach((section) => { section.style.display = ""; });
        if (searchResultsCount) {
            searchResultsCount.classList.remove("active");
            searchResultsCount.textContent = "";
        }
        return;
    }

    let visibleCount = 0;

    foodCards.forEach((card) => {
        const nameElement = card.querySelector(".gz-food-name");
        if (!nameElement) return;

        if (!nameElement.getAttribute("data-original-text")) {
            nameElement.setAttribute("data-original-text", nameElement.innerHTML);
        }

        const nameText = nameElement.textContent || "";
        const descText = card.querySelector(".gz-food-desc")?.textContent || "";
        const subtitleText = card.querySelector(".gz-food-subtitle")?.textContent || "";

        const nameMatch = nameText.toLowerCase().includes(searchTerm);
        const isMatch = nameMatch || descText.toLowerCase().includes(searchTerm) || subtitleText.toLowerCase().includes(searchTerm);

        if (isMatch) {
            card.style.display = "";
            visibleCount++;
            const originalText = nameElement.getAttribute("data-original-text");
            if (nameMatch && !nameElement.querySelector(".gz-search-highlight")) {
                nameElement.innerHTML = highlightText(originalText || nameText, searchTerm);
            } else if (!nameMatch && originalText) {
                nameElement.innerHTML = originalText;
            }
        } else {
            card.style.display = "none";
        }
    });

    categorySections.forEach((section) => {
        const hasVisibleCards = Array.from(section.querySelectorAll(".gz-food-card")).some((c) => c.style.display !== "none");
        section.style.display = hasVisibleCards ? "" : "none";
    });

    if (searchResultsCount) {
        if (visibleCount > 0) {
            searchResultsCount.textContent = `${visibleCount} item${visibleCount > 1 ? "s" : ""} found`;
            searchResultsCount.classList.add("active");
        } else {
            searchResultsCount.classList.remove("active");
            if (searchEmpty) {
                searchEmpty.classList.add("active");
                const emptyTitle = searchEmpty.querySelector("h4");
                const emptyDesc = searchEmpty.querySelector("p");
                if (emptyTitle) emptyTitle.textContent = "No items found";
                if (emptyDesc) emptyDesc.textContent = `No menu items match "${searchTerm}"`;
            }
        }
    }
}

function clearSearch() {
    document.querySelectorAll(".menuSearchInput").forEach((input) => { input.value = ""; });
    document.querySelectorAll(".menuSearchClear").forEach((btn) => { btn.style.display = "none"; });
    searchMenuItems("");
}

function initSearch() {
    const searchInputs = document.querySelectorAll(".menuSearchInput");
    const clearButtons = document.querySelectorAll(".menuSearchClear");
    if (!searchInputs.length) return;

    let searchTimeout = null;
    searchInputs.forEach((input) => {
        input.addEventListener("input", function () {
            const searchTerm = this.value;
            searchInputs.forEach((el) => { if (el !== input) el.value = searchTerm; });
            clearButtons.forEach((btn) => { btn.style.display = searchTerm.length > 0 ? "flex" : "none"; });

            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => searchMenuItems(searchTerm), 300);
        });

        input.addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                clearTimeout(searchTimeout);
                searchMenuItems(this.value);
            }
        });
    });

    clearButtons.forEach((btn) => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            clearSearch();
        });
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") clearSearch();
    });
}

function reinitSearch() {
    const searchInput = document.getElementById("menuSearchInput");
    if (searchInput && searchInput.value.length > 0) {
        searchMenuItems(searchInput.value);
    }
}

function initMobileHeaderScrollObserver() {
    const scrollContainer = document.getElementById("food_list");
    if (!scrollContainer) return;

    let lastScrollTop = 0;
    const threshold = 8;

    scrollContainer.addEventListener("scroll", function () {
        if (window.innerWidth > 768) return;

        const currentScroll = scrollContainer.scrollTop;
        const searchInput = document.getElementById("menuSearchInput");
        if (searchInput && searchInput.value.trim().length > 0) return;

        if (currentScroll <= 15) {
            document.body.classList.remove("header-collapsed");
            lastScrollTop = currentScroll;
            return;
        }
        if (Math.abs(currentScroll - lastScrollTop) <= threshold) return;

        if (currentScroll > lastScrollTop && currentScroll > 60) {
            document.body.classList.add("header-collapsed");
        } else if (currentScroll < lastScrollTop) {
            document.body.classList.remove("header-collapsed");
        }
        lastScrollTop = Math.max(0, currentScroll);
    }, { passive: true });
}

window.rebindScrollSynchronization = function () {
    const scrollContainer = document.getElementById("food_list");
    const sections = document.querySelectorAll(".gz-category-section");
    const sidebarTabsContainer = document.querySelector(".gz-category-scroll");
    if (!scrollContainer) return;

    let isManualScrolling = false;
    let scrollTimeout;

    $(document)
        .off("click", ".gz-cat-tab")
        .on("click", ".gz-cat-tab", function (e) {
            e.preventDefault();
            const buttonTarget = $(this).closest(".gz-cat-tab");
            const targetSection = document.getElementById("cat_sec_" + buttonTarget.attr("data-cat"));

            if (targetSection) {
                isManualScrolling = true;
                clearTimeout(scrollTimeout);

                $(".gz-cat-tab").removeClass("active");
                buttonTarget.addClass("active");

                let targetScrollTopPosition = targetSection.offsetTop;
                if (window.innerWidth <= 768) {
                    const offsetHeight = document.body.classList.contains("header-collapsed") ? 56 : 154;
                    targetScrollTopPosition -= offsetHeight;
                }

                scrollContainer.scrollTo({
                    top: Math.max(0, targetScrollTopPosition),
                    behavior: window.isKioskDevice() ? "auto" : "smooth"
                });

                scrollTimeout = setTimeout(() => { isManualScrolling = false; }, 800);
            }
        });

    const sectionObserver = new IntersectionObserver((entries) => {
        if (isManualScrolling) return;

        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                const activeCatId = entry.target.getAttribute("data-cat-id");
                const correspondingTab = $('.gz-cat-tab[data-cat="' + activeCatId + '"]');

                if (correspondingTab.length > 0 && !correspondingTab.hasClass("active")) {
                    $(".gz-cat-tab").removeClass("active");
                    correspondingTab.addClass("active");

                    if (correspondingTab[0] && sidebarTabsContainer) {
                        const tabElement = correspondingTab[0];
                        const scrollPosition = tabElement.offsetLeft - sidebarTabsContainer.offsetWidth / 2 + tabElement.offsetWidth / 2;
                        sidebarTabsContainer.scrollTo({ left: Math.max(0, scrollPosition), behavior: "smooth" });
                    }
                }
            }
        });
    }, { root: scrollContainer, rootMargin: "0px 0px -75% 0px", threshold: 0 });

    sections.forEach((section) => sectionObserver.observe(section));
};

// ============================================================
// 6. ITEM SELECTION MODAL, CART & CHECKOUT UI
// ============================================================
window.closeModal = function () {
    try {
        document.activeElement?.blur?.();
    } catch (err) {}
    const $modal = $("#selection_modal");
    $modal.removeClass("is-active").removeAttr("style").css("display", "none");
    if ($("#menu_container").is(":visible") && window.isAiAssistantEnabled()) {
        $("#chatbot-toggle-btn").show();
    }
};

function bindModalEvents(basePrice, item) {
    const calculateUnitTotal = () => {
        let extra = 0;
        $("#modal_content input:checked").each(function () {
            extra += parseFloat($(this).attr("data-price")) || 0;
        });
        return basePrice + extra;
    };

    const updateBtn = () => {
        const qty = parseInt($("#modal_qty_input").val(), 10) || 1;
        const total = calculateUnitTotal() * qty;
        $("#modal_add_btn").html(`
            <span>Add to Cart</span>
            <span class="gz-modal-add-price">${window.formatCurrency(total)}</span>
        `);
    };

    $(document).off("click", ".qty-btn-plus").on("click", ".qty-btn-plus", function () {
        const val = parseInt($("#modal_qty_input").val(), 10) || 1;
        if (val < 99) {
            $("#modal_qty_input").val(val + 1);
            $(".qty-btn-minus").prop("disabled", false);
            updateBtn();
        }
    });

    $(document).off("click", ".qty-btn-minus").on("click", ".qty-btn-minus", function () {
        const val = parseInt($("#modal_qty_input").val(), 10) || 1;
        if (val > 1) {
            $("#modal_qty_input").val(val - 1);
            if (val - 1 === 1) $(".qty-btn-minus").prop("disabled", true);
            updateBtn();
        }
    });

    $(document).off("change", "#modal_content input").on("change", "#modal_content input", function () {
        if ($(this).attr("type") === "radio") {
            const groupName = $(this).attr("name");
            $(`input[name="${groupName}"]`).closest(".gz-option-item").css({ "border-color": "#e2e8f0", background: "#ffffff" });
            $(this).closest(".gz-option-item").css({ "border-color": "#002663", background: "#f0f4ff" });
        }
        updateBtn();
    });

    updateBtn();

    $("#modal_add_btn").off("click").on("click", function (e) {
        e.preventDefault();
        let isValid = true;
        const selectedOptions = [];
        const selectedSelections = [];

        $(".gz-option-group").each(function () {
            const groupName = $(this).data("group-name");
            const required = parseInt($(this).data("required"), 10) || 0;
            const checked = $(this).find("input:checked");

            if (checked.length < required) {
                alert("Please select " + required + " option from " + groupName);
                isValid = false;
                return false;
            }
            checked.each(function () {
                const idx = parseInt($(this).attr("data-pool-idx"), 10);
                if (!isNaN(idx) && window._activeModalGroups[idx]) {
                    selectedOptions.push(window._activeModalGroups[idx]);
                }
            });
        });

        if (!isValid) return;

        $(".gz-selection-group:not(.gz-option-group)").each(function () {
            const groupName = $(this).data("group-name");
            const required = parseInt($(this).data("required"), 10) || 0;
            const checked = $(this).find("input:checked");

            if (checked.length < required) {
                alert("Please select " + required + " item(s) from " + groupName);
                isValid = false;
                return false;
            }
            checked.each(function () {
                const idx = parseInt($(this).attr("data-pool-idx"), 10);
                if (!isNaN(idx) && window._activeModalSelections[idx]) {
                    selectedSelections.push(window._activeModalSelections[idx]);
                }
            });
        });

        if (!isValid) return;

        const quantitySelected = parseInt($("#modal_qty_input").val(), 10) || 1;
        const noteInstructions = ($("#modal_notes_input").val() || "").trim();
        window.addToCart(item, [...selectedOptions, ...selectedSelections], calculateUnitTotal(), quantitySelected, noteInstructions);
        window.closeModal();
    });
}

window.openSelectionModal = function (item) {
    if (!item) return;

    window._activeModalItem = item;
    const lang = window.form?.data?.language || "en";
    const cacheKey = `${item._id}_${lang}`;

    const localized = Array.isArray(item.displayNames) ? item.displayNames.find((d) => d.language === lang) : null;
    $("#modal_title").text(localized?.displayName || item.name);

    const basePrice = parseFloat(item.price) || 0;
    const $content = $("#modal_content");

    if (window._modalHtmlCache[cacheKey]) {
        $content.html(window._modalHtmlCache[cacheKey].html);
        window._activeModalGroups = window._modalHtmlCache[cacheKey].groups;
        window._activeModalSelections = window._modalHtmlCache[cacheKey].selections;
        bindModalEvents(basePrice, item);
        $("#chatbot-toggle-btn").hide();
        $("#selection_modal").removeAttr("style").addClass("is-active");
        return;
    }

    const storedOptionGroups = {};
    const flatOptionsPool = [];
    const flatSelectionsPool = [];
    let fullHtml = "";

    if (item.optionGroups?.length > 0 && Array.isArray(item.options)) {
        const validOptions = item.options.filter((opt) =>
            (typeof opt.option === "string" && opt.option.trim() !== "") ||
            (typeof opt.size === "string" && opt.size.trim() !== "") ||
            (opt.optionPrice && parseFloat(opt.optionPrice) > 0) ||
            (opt.optionGroup && ((typeof opt.optionGroup === "string" && opt.optionGroup.trim() !== "") || opt.optionGroup?.optionGroupName))
        );

        if (validOptions.length > 0) {
            validOptions.forEach((opt) => {
                let gName = "Default";
                if (typeof opt.optionGroup === "string" && opt.optionGroup.trim() !== "") gName = opt.optionGroup;
                else if (opt.optionGroup?.optionGroupName) gName = opt.optionGroup.optionGroupName;

                if (!storedOptionGroups[gName]) storedOptionGroups[gName] = [];
                storedOptionGroups[gName].push(opt);
            });

            Object.keys(storedOptionGroups).forEach((groupName) => {
                const options = storedOptionGroups[groupName];
                let displayGroupName = groupName;

                if (Array.isArray(item.optionGroups)) {
                    const groupDef = item.optionGroups.find((g) => (g.optionGroupName || g.optionGroupDisplayName || "") === groupName);
                    const locGroup = groupDef?.optionGroupNames?.find((d) => d.optionGroupDisplayNameLanguage === lang || d.optionLanguage === lang);
                    if (locGroup?.optionGroupDisplayName) displayGroupName = locGroup.optionGroupDisplayName;
                }

                const isRequired = options.length === 1 || (Array.isArray(item.optionGroups) && item.optionGroups.some((g) => (g.optionGroupName || g.optionGroupDisplayName || "") === groupName && g.required));

                fullHtml += `
                    <div class="gz-selection-group gz-option-group" data-group-name="${escapeHtml(groupName)}" data-required="${isRequired ? 1 : 0}">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                            <h4 style="margin:0; font-size: 16px; font-weight: 700; color: #1e293b;">${escapeHtml(displayGroupName)}</h4>
                            <span class="gz-badge ${isRequired ? "req" : "opt"}" style="font-size: 11px; padding: 2px 10px; border-radius: 12px; font-weight: 600; ${isRequired ? "background: #dc2626; color: #fff;" : "background: #e2e8f0; color: #64748b;"}">${isRequired ? "Required" : "Optional"}</span>
                        </div>
                        <div class="gz-options-list" style="display: flex; flex-direction: column; gap: 8px;">
                `;

                options.forEach((opt, idx) => {
                    const poolIdx = flatOptionsPool.length;
                    const optName = opt.option || opt.size || opt.optionName || "Default";
                    const optPrice = parseFloat(opt.optionPrice ?? opt.sizePrice ?? opt.price ?? 0) || 0;

                    flatOptionsPool.push({ name: optName, price: optPrice, group: groupName, isOption: true });

                    const isSelected = idx === 0 ? "checked" : "";
                    const activeCardStyle = idx === 0 ? "border-color: #002663; background: #f0f4ff;" : "";
                    const priceBadgeText = optPrice > 0 ? "+" + window.formatCurrency(optPrice) : "Included";

                    fullHtml += `
                        <label class="gz-option-item" style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; border: 1px solid #e2e8f0; border-radius: 8px; cursor: pointer; ${activeCardStyle}">
                            <input type="radio" name="option_group_${escapeHtml(groupName)}" ${isSelected}
                                   data-pool-idx="${poolIdx}" data-price="${optPrice}" value="${poolIdx}"
                                   style="width: 18px; height: 18px; accent-color: #002663; cursor: pointer;">
                            <div class="gz-option-info" style="display: flex; justify-content: space-between; align-items: center; flex: 1;">
                                <span style="font-size: 14px; font-weight: 500; color: #1e293b;">${escapeHtml(optName)}</span>
                                <small style="font-size: 12px; font-weight: 600; ${optPrice > 0 ? "color: #dc2626;" : "color: #22c55e;"}">${priceBadgeText}</small>
                            </div>
                        </label>
                    `;
                });

                fullHtml += `</div></div>`;
            });
        }
    }

    if (item.groups?.length > 0 && Array.isArray(item.selections)) {
        const selectionGroups = {};
        item.selections.forEach((sel) => {
            const gName = sel.group?.value || sel.group || "Default";
            if (!selectionGroups[gName]) selectionGroups[gName] = [];
            selectionGroups[gName].push(sel);
        });

        item.groups.forEach((groupDef) => {
            const groupName = groupDef.selectionGroup;
            const required = parseInt(groupDef.required, 10) || 0;
            const selections = selectionGroups[groupName] || [];
            if (!selections.length) return;

            const localizedGroup = groupDef.selectionGroupNames?.find((d) => d.selectionGroupDisplayNameLanguage === lang);
            const displayGroupName = localizedGroup?.selectionGroupDisplayName || groupName;
            const isMultiple = required > 1;
            const inputType = isMultiple ? "checkbox" : "radio";

            fullHtml += `
                <div class="gz-selection-group gz-selection-group-${escapeHtml(groupName)}" data-group-name="${escapeHtml(groupName)}" data-required="${required}">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                        <h4 style="margin:0; font-size: 16px; font-weight: 700; color: #1e293b;">${escapeHtml(displayGroupName)}</h4>
                        <span class="gz-badge ${required > 0 ? "req" : "opt"}" style="font-size: 11px; padding: 2px 10px; border-radius: 12px; font-weight: 600; ${required > 0 ? "background: #dc2626; color: #fff;" : "background: #e2e8f0; color: #64748b;"}">
                            ${required > 0 ? `Select ${required}${isMultiple ? " items" : ""}` : "Optional"}
                        </span>
                    </div>
                    <div class="gz-options-list" style="display: flex; flex-direction: column; gap: 8px;">
            `;

            selections.forEach((sel) => {
                const selIdx = flatSelectionsPool.length;
                const selPrice = parseFloat(sel.itemPrice) || 0;

                flatSelectionsPool.push({
                    name: sel.name,
                    price: selPrice,
                    selectionId: sel.item || sel._id || "",
                    itemCode: sel.itemCode || "",
                    prepStatus: sel.prepStatus || "",
                    group: groupName
                });

                const priceBadgeText = selPrice > 0 ? "+" + window.formatCurrency(selPrice) : "FREE";

                fullHtml += `
                    <label class="gz-option-item" style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; border: 1px solid #e2e8f0; border-radius: 8px; cursor: pointer;">
                        <input type="${inputType}" name="selection_group_${escapeHtml(groupName)}"
                               data-pool-idx="${selIdx}" data-price="${selPrice}" value="${selIdx}"
                               style="width: 18px; height: 18px; accent-color: #002663; cursor: pointer;">
                        <div class="gz-option-info" style="display: flex; justify-content: space-between; align-items: center; flex: 1;">
                            <span style="font-size: 14px; font-weight: 500; color: #1e293b;">${escapeHtml(sel.name)}</span>
                            <small style="font-size: 12px; font-weight: 600; ${selPrice > 0 ? "color: #dc2626;" : "color: #22c55e;"}">${priceBadgeText}</small>
                        </div>
                    </label>
                `;
            });

            fullHtml += `</div></div>`;
        });
    }

    fullHtml += `
        <div class="gz-modal-section-divider"></div>
        <div class="gz-qty-row">
            <span class="gz-section-label">Quantity</span>
            <div class="gz-qty-pill">
                <button type="button" class="qty-btn-minus" disabled aria-label="Decrease quantity">
                    <span class="material-icons">remove</span>
                </button>
                <input type="number" id="modal_qty_input" value="1" min="1" max="99" readonly />
                <button type="button" class="qty-btn-plus" aria-label="Increase quantity">
                    <span class="material-icons">add</span>
                </button>
            </div>
        </div>
        <div class="gz-notes-wrap">
            <span class="gz-section-label">Special Notes / Instructions</span>
            <textarea id="modal_notes_input" class="gz-modal-textarea" placeholder="Example: No onions, extra spicy, sauce on the side..."></textarea>
        </div>
    `;

    window._modalHtmlCache[cacheKey] = { html: fullHtml, groups: flatOptionsPool, selections: flatSelectionsPool };
    window._activeModalGroups = flatOptionsPool;
    window._activeModalSelections = flatSelectionsPool;

    $content.html(fullHtml);
    bindModalEvents(basePrice, item);

    $("#chatbot-toggle-btn").hide();
    $("#selection_modal").removeAttr("style").addClass("is-active");
};

window.addToCart = function (item, selections = [], finalBasePrice = null, quantity = 1, notes = "") {
    if (!window.cart) window.cart = [];
    const singleItemPrice = finalBasePrice !== null ? parseFloat(finalBasePrice) : parseFloat(item.price || 0);
    const voucher = window.globalVouchers.find(
        (mv) => mv.status === "active" && mv.remainingQuantity > 0 && mv.voucher?.[0]?.applicableItems.includes(item._id)
    );

    for (let q = 0; q < quantity; q++) {
        window.cart.push({
            ...item,
            selections,
            actualPrice: singleItemPrice,
            notes,
            voucherId: voucher ? voucher._id : null,
            isVoucherApplied: false
        });
    }

    try {
        sessionStorage.setItem("gz_active_cart", JSON.stringify(window.cart));
    } catch (e) {}

    window.updateCartUI();
    window.recordCartTouch();
};

window.clearCartArray = function () {
    window.cart = [];
    try {
        sessionStorage.removeItem("gz_active_cart");
    } catch (e) {}
    window.updateCartUI();
};

window.updateCartUI = function () {
    if (!window.cart) window.cart = [];

    const subtotal = window.cart.reduce((sum, item) => {
        const itemPrice = parseFloat(item.actualPrice) || parseFloat(item.price) || 0;
        return sum + (item.isVoucherApplied ? 0 : itemPrice);
    }, 0);

    const cartCount = window.cart.length;
    $("#cart_count, .cart-count-badge").text(cartCount);

    const formattedTotal = window.formatCurrency(subtotal);
    $("#cart_total, #cart_bar_total, .gz-cart-total-amount").text(formattedTotal);

    if (cartCount > 0) {
        $("#cart_bar").addClass("active").attr("style", "display: flex !important");
    } else {
        $("#cart_bar").removeClass("active").attr("style", "display: none !important");
    }
};

window.enterMenuOrderingView = function () {
    $("#landing_screen").attr("style", "display: none !important;")
        .closest('[ref="component"]').attr("style", "display: none !important;");

    $(".rewards-header, #menu_container").attr("style", "display: flex !important;")
        .closest('[ref="component"]').attr("style", "display: block !important;");

    activateChatbotForMenu();
    $("#cart_bar").removeClass("active").attr("style", "display: none !important");
    window.resetInactivityTracker();
};

window.returnToMenu = function () {
    $("#checkout, #receipt_modal, .gz-checkout-footer").attr("style", "display: none !important");
    $("#checkout").closest('[ref="component"]').attr("style", "display: none !important;");

    $(".rewards-header, #menu_container").attr("style", "display: flex !important")
        .closest('[ref="component"]').attr("style", "display: block !important;");

    activateChatbotForMenu();
    window.updateCartUI();
    window.updateHeaderOpenTabBadge();
    window.location.hash = "#menu";
};

window.openCheckout = function () {
    window.location.hash = "checkout";
    closeCustomChatbot();
    $("#chatbot-toggle-btn, #custom-chatbot-container").attr("style", "display: none !important;");

    closePaymentQrModal();
    $(".gz-btn-place-order").removeAttr("style");
    $(".gz-btn-place-order").prop("disabled", false).removeClass("disabled").removeAttr("style");

    $(".rewards-header, #menu_container, #cart_bar, #landing_screen")
        .attr("style", "display: none !important;")
        .removeClass("active");
    $(".rewards-header, #menu_container, #landing_screen")
        .closest('[ref="component"]')
        .attr("style", "display: none !important;");

    $("#checkout").attr("style", "display: flex !important;")
        .closest('[ref="component"]').attr("style", "display: block !important;");
    $(".gz-checkout-footer").attr("style", "display: flex !important;");

    buildCheckoutSummary();
    window.calculateTotals();
};

function buildCheckoutSummary() {
    const isMobileTab = window.isScanToOrderSession();
    const container = $("#checkout_items_list");
    if (!container.length) return;
    container.empty();

    if (Array.isArray(window.cart) && window.cart.length > 0) {
        window.cart.forEach((item, i) => {
            const displayPrice = parseFloat(item.actualPrice) || parseFloat(item.price) || 0;
            const selectionSummary = item.selections?.length > 0 ? item.selections.map((sel) => sel.name).join(", ") : "";
            const choicesHtml = selectionSummary
                ? `<div style="font-size: 12px; color: #64748b; margin-top: 2px;">Choices: ${escapeHtml(selectionSummary)}</div>`
                : "";
            const notesHtml = item.notes
                ? `<div style="font-size: 11px; color: #FF6B35; font-style: italic; margin-top: 4px;">Note: "${escapeHtml(item.notes)}"</div>`
                : "";

            container.append(`
                <div class="gz-checkout-item-wrapper" style="padding:12px 0; border-bottom:1px solid #f2f2f2;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start;">
                        <div style="flex:1;">
                            <div style="display:flex; align-items:center; gap:8px;">
                                <b style="color:#1e293b;">${escapeHtml(item.name || "Menu Item")}</b>
                                <button type="button" class="remove-cart-item-btn" data-index="${i}" 
                                        style="background:none; border:none; color:#dc2626; font-size:11px; cursor:pointer; text-decoration:underline; padding:0;">Remove</button>
                            </div>
                            ${choicesHtml}
                            ${notesHtml}
                        </div>
                        <span id="price_row_${i}" style="font-weight:700; color:#002663;">${window.formatCurrency(displayPrice)}</span>
                    </div>
                </div>
            `);
        });
    } else {
        container.append('<div style="text-align:center; padding:30px 0; color:#94a3b8; font-weight:600;">Your cart is empty</div>');
    }

    if (isMobileTab) {
        const tabCtx = window.getMobileTabContext();
        if (tabCtx.hasOpenBills) {
            $("#current_round_badge").text("Round " + tabCtx.roundNo + " (New)");
            $("#current_round_title").text("ROUND " + tabCtx.roundNo + " ITEMS");
            window.renderOpenBillsSection();
        } else {
            $("#open_bills_card, #open_tab_banner").hide();
            $("#current_round_badge").text("Round 1");
            $("#current_round_title").text("ORDER DETAIL");
        }
    } else {
        $("#open_bills_card, #open_tab_banner").hide();
        $("#current_round_title").text("ORDER DETAIL");
        const tableVal = window.form?.data?.tableNo;
        $("#current_round_badge").text(orderMode === "take_away" ? "Take Away" : tableVal ? "Table " + tableVal : "Dine In");
    }

    const currentLang = (window.form?.data?.language || "en").toLowerCase();
    $("#checkout [class*='pay-title-']").hide();
    $("#checkout .pay-title-" + currentLang).show();

    window.applyPaymentMethodFlags();
}

window.calculateTotals = function () {
    const isMobileScan = window.isScanToOrderSession();
    const hasCartItems = window.cart && window.cart.length > 0;
    const tabCtx = window.getMobileTabContext();

    const rawCartTotal = (window.cart || []).reduce((sum, item) => {
        const itemPrice = parseFloat(item.actualPrice) || parseFloat(item.price) || 0;
        return sum + (item.isVoucherApplied ? 0 : itemPrice);
    }, 0);

    const billing = window.calculateOrderBilling(rawCartTotal);
    const totalPayableNow = billing.grandTotal;

    $("#bill_service_label").text(`Service Charge (${billing.serviceChargeRate}%)`);
    $("#bill_tax_label").text(`${billing.taxLabel} (${billing.taxRate}%)${billing.isTaxInclusive ? " (Included)" : ""}`);

    const subtotalLabelText = billing.isTaxInclusive ? "Net Subtotal (Before Tax/SC)" : "Subtotal";
    $("#bill_current_subtotal").prev("span").text(subtotalLabelText);

    if ($("#bill_current_subtotal").length > 0) {
        $("#bill_current_subtotal").text(window.formatCurrency(billing.subtotal));
    } else {
        $("#bill_subtotal").text(window.formatCurrency(billing.subtotal));
    }

    $("#bill_service").text(window.formatCurrency(billing.serviceCharge));
    $("#bill_tax").text(window.formatCurrency(billing.tax));
    $("#bill_total, #btn_total_display").text(window.formatCurrency(totalPayableNow));

    const $submitBtn = $(".gz-btn-place-order");
    const paymentChoice = $('input[name="gz_payment_choice"]:checked').val() || "CASHIER";
    const isEdcChoice = paymentChoice === "EDC_CARD" || paymentChoice === "EDC_QR";

    if (!hasCartItems) {
        $submitBtn.prop("disabled", true).addClass("disabled").css("opacity", "0.5");
        $("#gz_submit_order_text").text("No Items in Cart");
    } else {
        $submitBtn.prop("disabled", false).removeClass("disabled").css("opacity", "1");
        if (isEdcChoice) {
            $("#gz_submit_order_text").text("Pay at Terminal");
        } else if (isMobileScan && tabCtx.hasOpenBills) {
            $("#gz_submit_order_text").text(`Send ${tabCtx.roundNo ? `Round ${tabCtx.roundNo}` : "Order"} (Pay Later)`);
        } else {
            $("#gz_submit_order_text").text("Send Order (Pay Later)");
        }
    }
};

// ============================================================
// 7. MOBILE MULTI-ROUND TAB & SOCKET.IO SYNC
// ============================================================
window.getActiveTableOpenBills = function () {
    if (!window.isScanToOrderSession()) return [];

    const currentTable = String(window.form?.data?.tableNo || "").trim().toLowerCase();
    if (!currentTable || orderMode === "take_away") return [];

    const raw = window.form?.data?.openBills;
    if (!Array.isArray(raw)) return [];

    return raw.filter((b) => {
        const isPaid = String(b.paymentStatus || "").trim().toLowerCase() === "paid" ||
                       String(b.status || "").trim().toLowerCase() === "settled";
        const status = String(b.status || b.prepStatus || "").trim().toLowerCase();
        if (isPaid || status === "closed" || status === "cancelled") return false;
        if (!b.tabId || String(b.source || "").toLowerCase() === "kiosk") return false;

        return String(b.tableNo || "").trim().toLowerCase() === currentTable;
    });
};

window.fetchTabAllOrders = async function (tabId) {
    if (!tabId) return { tabOrders: [], maxRound: 0 };

    try {
        const response = await fetch(`${host}/endpoint/orders-by-tab?tab=${encodeURIComponent(tabId)}`, {
            method: "GET",
            headers: {
                "Content-Type": "application/json",
                tenant: "dynamo",
                Authorization: "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
            }
        });

        if (!response.ok) throw new Error("Failed to load orders by tab");
        const result = await response.json();
        const tabOrders = Array.isArray(result?.data) ? result.data : result?.orders || [];

        let maxRound = 0;
        tabOrders.forEach((o) => {
            const status = String(o.status || o.prepStatus || "").trim().toLowerCase();
            if (status === "cancelled") return;
            const r = parseInt(o.roundNo || o.orderRound || 0, 10);
            if (!isNaN(r) && r > maxRound) maxRound = r;
        });

        return { tabOrders, maxRound };
    } catch (err) {
        console.error("fetchTabAllOrders failed:", err);
        return { tabOrders: [], maxRound: 0 };
    }
};

window.getMobileTabContext = function () {
    if (!window.isScanToOrderSession() || orderMode === "take_away") {
        return {
            isCustomerMobile: false,
            hasOpenBills: false,
            roundNo: null,
            orderRound: null,
            isParentTab: false,
            tabId: null,
            parentOrderId: null
        };
    }

    const openBills = window.getActiveTableOpenBills();
    if (!openBills.length) {
        return {
            isCustomerMobile: true,
            hasOpenBills: false,
            roundNo: 1,
            orderRound: 1,
            isParentTab: true,
            tabId: null,
            parentOrderId: null
        };
    }

    const sortedBills = openBills.slice().sort((a, b) =>
        new Date(a.orderTime || a.createdTime || 0).getTime() - new Date(b.orderTime || b.createdTime || 0).getTime()
    );

    const rootParent = sortedBills[0];
    const trueTabId = window.form?.data?.activeTabId || rootParent.tabId || String(rootParent._id || rootParent.id || "");
    const parentOrderId = String(rootParent._id || rootParent.id || trueTabId);

    let maxExistingRound = parseInt(window.form?.data?.highestRoundNo || 0, 10);
    sortedBills.forEach((b) => {
        const r = parseInt(b.roundNo || b.orderRound || 0, 10);
        if (!isNaN(r) && r > maxExistingRound) maxExistingRound = r;
    });

    const nextRoundNo = maxExistingRound > 0 ? maxExistingRound + 1 : sortedBills.length + 1;

    return {
        isCustomerMobile: true,
        hasOpenBills: true,
        roundNo: nextRoundNo,
        orderRound: nextRoundNo,
        isParentTab: false,
        tabId: trueTabId,
        parentOrderId: parentOrderId
    };
};

window.fetchTableOpenBills = async function (tableNo) {
    if (!window.isScanToOrderSession()) return [];

    const resolvedTable = tableNo || window.form?.data?.tableNo || window.resolveCurrentTableNo();
    const targetTable = String(resolvedTable || "").trim().toLowerCase();
    if (!targetTable || orderMode === "take_away") return [];

    let branch = window.form?.data?.branchCode || window.form?.data?.branch || "";
    if (!branch) {
        const pathParts = window.location.pathname.split("/").filter(Boolean);
        branch = pathParts[pathParts.length - 1] || "kkdemo";
    }

    try {
        const response = await fetch(host + "/endpoint/open-bills", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                tenant: "dynamo",
                Authorization: "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
            },
            body: JSON.stringify({ branch, tableNo: targetTable })
        });

        if (!response.ok) throw new Error("HTTP " + response.status + ": " + response.statusText);
        const result = await response.json();
        const allBills = Array.isArray(result?.data) ? result.data : result?.bills || [];

        const targetInt = parseInt(targetTable, 10);
        const unpaidBills = allBills.filter((bill) => {
            const isPaid = String(bill.paymentStatus || "").trim().toLowerCase() === "paid" ||
                           String(bill.status || "").trim().toLowerCase() === "settled" ||
                           String(bill.status || "").trim().toLowerCase() === "closed";
            const status = String(bill.status || bill.prepStatus || "").trim().toLowerCase();
            if (isPaid || status === "closed" || status === "cancelled") return false;

            const bTableStr = String(bill.tableNo || "").trim().toLowerCase();
            const bTableInt = parseInt(bill.tableNo, 10);
            const tableMatch = bTableStr === targetTable || (!isNaN(targetInt) && bTableInt === targetInt);
            return tableMatch && String(bill.source || "").toLowerCase() !== "kiosk";
        });

        if (!unpaidBills.length) {
            if (window.form?.data) {
                window.form.data.openBills = [];
                window.form.data.highestRoundNo = 0;
                window.form.data.activeTabId = null;
            }
            window.updateHeaderOpenTabBadge();
            return [];
        }

        let authoritativeTabId = unpaidBills.find((b) => b.tabId && String(b.tabId).trim() !== "")?.tabId || "";
        authoritativeTabId = String(authoritativeTabId).trim() || String(unpaidBills[0]._id || unpaidBills[0].id || "");
        unpaidBills.forEach((b) => { b.tabId = authoritativeTabId; });

        const { maxRound } = await window.fetchTabAllOrders(authoritativeTabId);
        let absoluteMaxRound = maxRound;
        unpaidBills.forEach((b) => {
            const r = parseInt(b.roundNo || b.orderRound || 0, 10);
            if (!isNaN(r) && r > absoluteMaxRound) absoluteMaxRound = r;
        });

        if (window.form?.data) {
            window.form.data.openBills = unpaidBills;
            window.form.data.highestRoundNo = absoluteMaxRound;
            window.form.data.activeTabId = authoritativeTabId;
        }

        window.updateHeaderOpenTabBadge();
        if ($("#checkout").is(":visible")) {
            buildCheckoutSummary();
            window.calculateTotals();
        }
        return unpaidBills;
    } catch (err) {
        console.error("❌ [Tab Sync] Open bills fetch failed:", err);
        return [];
    }
};

window.updateHeaderOpenTabBadge = function () {
    const isCustomerMobile = window.isScanToOrderSession();
    const openBills = window.getActiveTableOpenBills();
    const $badge = $("#header_open_tab_pill");

    if (isCustomerMobile && openBills.length > 0) {
        const totalOpenAmount = openBills.reduce((acc, b) => acc + (parseFloat(b.billing?.grandTotal) || 0), 0);
        const nextRound = window.getMobileTabContext().roundNo || openBills.length + 1;

        const badgeHtml = `
            <span class="gz-meta-pill open-tab-pill" id="header_open_tab_pill" onclick="openCheckout()" 
                  title="Running Tab: Round ${nextRound}" 
                  style="background: #fef3c7; border: 1px solid #fde68a; color: #92400e; padding: 4px 10px; border-radius: 14px; font-weight: 700; font-size: 11px; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; margin-left: 8px; vertical-align: middle;">
                <span class="material-icons" style="font-size: 14px; color: #b45309;">receipt_long</span>
                <span>Tab: ${window.formatCurrency(totalOpenAmount)} (R${nextRound})</span>
            </span>
        `;

        if ($badge.length === 0) {
            if ($("#badge_table_display").length > 0) $("#badge_table_display").after(badgeHtml);
            else if ($("#header_order_meta").length > 0) $("#header_order_meta").append(badgeHtml);
            else if ($(".rewards-header").length > 0) $(".rewards-header").append(badgeHtml);
        } else {
            $badge.replaceWith(badgeHtml);
        }
    } else {
        $("#header_open_tab_pill").remove();
    }
};

window.renderOpenBillsSection = function () {
    const openBills = window.getActiveTableOpenBills();
    const $container = $("#open_bills_accordion_list");
    const $card = $("#open_bills_card");
    const $banner = $("#open_tab_banner");

    if (!openBills.length) {
        $card.hide();
        $banner.hide();
        $("#current_round_badge").text("Round 1");
        $("#current_round_title").text("ORDER DETAIL");
        return;
    }

    const nextRound = window.getMobileTabContext().roundNo || openBills.length + 1;
    $("#current_round_num").text(nextRound);
    $("#current_round_badge").text("Round " + nextRound);
    $("#current_round_title").text("ROUND " + nextRound + " ITEMS (NEW)");
    $banner.show();
    $card.show();
    $container.empty();

    $("#chk_select_all_open_bills").closest(".gz-toggle-all, .gz-open-bills-toggle, label, div").hide();
    $("#chk_select_all_open_bills, .gz-toggle-all-label").hide();
    $(".gz-open-bills-hint").text("Orders already submitted and cooking on your table tab.");

    openBills.forEach((bill, idx) => {
        const roundNum = bill.roundNo || bill.orderRound || idx + 1;
        const rawGrandTotal = parseFloat(bill.billing?.grandTotal || 0);
        const timeStr = bill.orderTime ? new Date(bill.orderTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
        const items = bill.items || [];
        const orderLabel = bill.orderNo || `Round ${roundNum}`;

        const itemsHtml = items.map((it) => {
            const selHtml = it.selections?.length > 0
                ? ` <small style="color:#64748b;">(${it.selections.map((s) => escapeHtml(s.name)).join(", ")})</small>`
                : "";
            return `
                <div class="gz-open-bill-item-row" style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; padding:4px 0; font-size:12px; color:#475569;">
                    <span style="flex:1; min-width:0; word-break:break-word;">${it.quantity || 1}x ${escapeHtml(it.name)}${selHtml}</span>
                    <span style="font-weight:600; white-space:nowrap; flex-shrink:0;">${window.formatCurrency(it.finalPrice * (it.quantity || 1))}</span>
                </div>
            `;
        }).join("");

        $container.append(`
            <div class="gz-open-bill-accordion" data-bill-id="${bill._id}" data-amount="${rawGrandTotal}" 
                 style="border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 8px; background: #ffffff; overflow: hidden; transition: all 0.2s;">
                <div class="gz-open-bill-summary" 
                     style="display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 12px; cursor: pointer; background: #f8fafc;">
                    <div class="gz-open-bill-summary-left" style="display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1;">
                        <span style="background: #e2e8f0; color: #334155; font-size: 11px; font-weight: 800; padding: 3px 7px; border-radius: 6px; flex-shrink: 0;">R${roundNum}</span>
                        <div style="min-width: 0; flex: 1;">
                            <div class="gz-bill-round-title" style="font-weight: 800; font-size: 14px; color: #1e293b; white-space: nowrap; overflow: visible;">${escapeHtml(orderLabel)}</div>
                            <div class="gz-bill-meta-time" style="font-size: 11px; color: #64748b; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${timeStr} • ${items.length} item(s) • In Kitchen</div>
                        </div>
                    </div>
                    <div class="gz-open-bill-summary-right" style="display: flex; align-items: center; gap: 4px; flex-shrink: 0;">
                        <span class="gz-bill-round-amount" style="font-weight: 800; color: #002663; font-size: 13px; white-space: nowrap;">${window.formatCurrency(rawGrandTotal)}</span>
                        <span class="material-icons gz-accordion-chevron" style="color: #94a3b8; font-size: 20px;">expand_more</span>
                    </div>
                </div>
                <div class="gz-open-bill-details" style="display: none; padding: 10px 14px; background: #ffffff; border-top: 1px dashed #e2e8f0;">${itemsHtml}</div>
            </div>
        `);
    });

    $(".gz-open-bill-summary").off("click").on("click", function () {
        const $acc = $(this).closest(".gz-open-bill-accordion");
        $acc.toggleClass("expanded");
        const isExpanded = $acc.hasClass("expanded");
        $acc.find(".gz-open-bill-details")[isExpanded ? "slideDown" : "slideUp"](150);
        $acc.find(".gz-accordion-chevron").text(isExpanded ? "expand_less" : "expand_more");
    });

    window.calculateTotals();
};

let activeSocket = null;
let subscribedTableTopic = null;

window.bindTableSocketTopic = function (tableNo) {
    if (!activeSocket || !tableNo) return;
    const branch = window.form?.data?.branchCode || "";
    const topic = `${branch}_${tableNo}`;
    if (subscribedTableTopic === topic) return;

    if (subscribedTableTopic) activeSocket.off(subscribedTableTopic);
    subscribedTableTopic = topic;
    activeSocket.on(topic, handleTableSocketUpdate);
};

async function handleTableSocketUpdate(payload) {
    const msg = payload.message || payload;
    if (!msg || typeof msg !== "object" || !window.isScanToOrderSession()) return;

    const currentTable = String(window.form?.data?.tableNo || "").trim().toLowerCase();
    const incomingTable = String(msg.tableNo || "").trim().toLowerCase();
    if (incomingTable && currentTable && incomingTable !== currentTable) return;

    const incomingId = String(msg._id || msg.id || "");
    const incomingOrderNo = String(msg.orderNo || "");

    if (!Array.isArray(window.form.data.openBills)) {
        window.form.data.openBills = [];
    }

    const payStat = String(msg.paymentStatus || "").trim().toLowerCase();
    const ordStat = String(msg.status || "").trim().toLowerCase();
    const isSettledOrClosed = payStat === "paid" || ["settled", "closed", "cancelled"].includes(ordStat);

    if (isSettledOrClosed) {
        window.form.data.openBills = window.form.data.openBills.filter((b) => {
            const matchesId = incomingId && String(b._id || b.id || "") === incomingId;
            const matchesOrderNo = incomingOrderNo && String(b.orderNo || "") === incomingOrderNo;
            return !(matchesId || matchesOrderNo);
        });

        if (window.form?.data?.tableNo) {
            await window.fetchTableOpenBills(window.form.data.tableNo);
        }

        if (!window.form.data.openBills.length) {
            $("#header_open_tab_pill").remove();
        }
        window.updateHeaderOpenTabBadge();

        if ($("#checkout").is(":visible")) {
            const tabContext = window.getMobileTabContext();
            $("#current_round_num").text(tabContext.roundNo || 1);
            $("#current_round_badge").text(tabContext.roundNo ? "Round " + tabContext.roundNo : "Round 1");
            $("#current_round_title").text(tabContext.roundNo > 1 ? "ROUND " + tabContext.roundNo + " ITEMS (NEW)" : "ORDER DETAIL");
            buildCheckoutSummary();
            window.calculateTotals();
        }
        return;
    }

    const sanitizedBill = Object.assign({
        _id: incomingId || "temp_" + Date.now(),
        orderNo: incomingOrderNo && !incomingOrderNo.includes("Cannot read")
            ? incomingOrderNo
            : "Order R" + (msg.roundNo || window.form.data.openBills.length + 1),
        orderTime: msg.orderTime || new Date().toISOString(),
        items: Array.isArray(msg.items) ? msg.items : [],
        billing: msg.billing || { grandTotal: parseFloat(msg.grandTotal) || 0 }
    }, msg);

    const existingIdx = window.form.data.openBills.findIndex((b) =>
        (incomingId && String(b._id || b.id || "") === incomingId) ||
        (sanitizedBill.orderNo && String(b.orderNo || "") === String(sanitizedBill.orderNo))
    );

    if (existingIdx === -1) {
        window.form.data.openBills.push(sanitizedBill);
    } else {
        window.form.data.openBills[existingIdx] = Object.assign({}, window.form.data.openBills[existingIdx], sanitizedBill);
    }

    window.updateHeaderOpenTabBadge();
    if ($("#checkout").is(":visible")) {
        const tabContext = window.getMobileTabContext();
        $("#current_round_num").text(tabContext.roundNo || 1);
        $("#current_round_badge").text(tabContext.roundNo ? "Round " + tabContext.roundNo : "Round 1");
        $("#current_round_title").text(tabContext.roundNo > 1 ? "ROUND " + tabContext.roundNo + " ITEMS (NEW)" : "ORDER DETAIL");
        buildCheckoutSummary();
        window.calculateTotals();
    }
}

function setupSocket() {
    if (typeof io === "undefined") return;

    activeSocket = io(window.location.origin, {
        transports: ["websocket"],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        timeout: 20000
    });

    activeSocket.on("reconnect", () => {
        if (window.isScanToOrderSession() && window.form?.data?.tableNo) {
            window.fetchTableOpenBills(window.form.data.tableNo);
        }
    });

    activeSocket.on("menu_update_v4", (msg) => window.toggleMenuItemAvailability(msg));
    activeSocket.on("order_update", handleTableSocketUpdate);

    if (window.form?.data?.tableNo) {
        window.bindTableSocketTopic(window.form.data.tableNo);
    }
}

// ============================================================
// 8. PAYMENT FLAGS, EDC BRIDGE, GATEWAYS & ORDER SUBMISSION
// ============================================================
window.isOnlinePaymentDisabled = function () {
    if (window.form?.data?.paymentDetails?.disableOnlinePayments !== undefined) {
        return window.form.data.paymentDetails.disableOnlinePayments === true ||
               window.form.data.paymentDetails.disableOnlinePayments === "true";
    }
    return window.PAYMENT_CONFIG ? window.PAYMENT_CONFIG.disableOnlinePayments !== false : true;
};

window.getEdcBridge = function () {
    if (window.androidKiosk && typeof window.androidKiosk.getEdcStatus === "function") return window.androidKiosk;
    if (window.posLauncher && typeof window.posLauncher.getEdcStatus === "function") return window.posLauncher;
    return null;
};

window.isEdcReady = function () {
    if (!window.isKioskDevice()) return false;
    try {
        const bridge = window.getEdcBridge();
        if (!bridge) return false;

        const rawStatus = bridge.getEdcStatus();
        if (!rawStatus) return false;

        const statusObj = typeof rawStatus === "string" ? JSON.parse(rawStatus) : rawStatus;
        const isEnabled = statusObj.enabled === true || String(statusObj.enabled).toLowerCase() === "true";
        const isReady = String(statusObj.status || "").trim().toUpperCase() === "READY";
        return isEnabled && isReady;
    } catch (err) {
        console.warn("⚠️ Failed to read EDC status:", err);
        return false;
    }
};

window.applyPaymentMethodFlags = function () {
    const disableOnline = window.isOnlinePaymentDisabled();
    const comingSoonText = window.PAYMENT_CONFIG?.comingSoonBadgeText || "Coming Soon";
    const edcAvailable = window.isEdcReady();

    const $card = $("#gz_pay_card");
    const $qr = $("#gz_pay_qr");
    const $cashier = $("#gz_pay_cashier");

    if (edcAvailable) {
        $card.removeClass("disabled").attr("data-pay-method", "EDC_CARD");
        $card.find('input[name="gz_payment_choice"]').val("EDC_CARD").prop("disabled", false);
        $card.find(".pay-badge-coming-soon").hide();

        $qr.removeClass("disabled").attr("data-pay-method", "EDC_QR");
        $qr.find('input[name="gz_payment_choice"]').val("EDC_QR").prop("disabled", false);
        $qr.find(".pay-badge-coming-soon").hide();

        if ($('input[name="gz_payment_choice"]:checked').length === 0) {
            $cashier.addClass("active").css("border-color", "#002663");
            $cashier.find(".material-icons").css("color", "#002663");
            $cashier.find('input[name="gz_payment_choice"]').prop("checked", true);
        }
    } else if (disableOnline) {
        $card.addClass("disabled").attr("data-pay-method", "ONLINE");
        $card.find('input[name="gz_payment_choice"]').val("ONLINE").prop("disabled", true).prop("checked", false);

        $qr.addClass("disabled").attr("data-pay-method", "ONLINE");
        $qr.find('input[name="gz_payment_choice"]').val("ONLINE").prop("disabled", true).prop("checked", false);

        [$card, $qr].forEach(($el) => {
            if (!$el.find(".pay-badge-coming-soon").length) {
                $el.append(`<span class="pay-badge-coming-soon">${comingSoonText}</span>`);
            } else {
                $el.find(".pay-badge-coming-soon").text(comingSoonText).show();
            }
        });

        $cashier.removeClass("disabled");
        $cashier.find('input[name="gz_payment_choice"]').prop("disabled", false).prop("checked", true);

        $(".gz-pay-card").not("#gz_pay_cashier").removeClass("active").css("border-color", "#e2e8f0");
        $(".gz-pay-card").not("#gz_pay_cashier").find(".material-icons").css("color", "#64748b");

        $cashier.addClass("active").css("border-color", "#002663");
        $cashier.find(".material-icons").css("color", "#002663");

        window.xenditOnlineMethod = null;
        window._xenditPendingSubmit = false;
    } else {
        $card.removeClass("disabled").attr("data-pay-method", "ONLINE");
        $card.find('input[name="gz_payment_choice"]').val("ONLINE").prop("disabled", false);
        $card.find(".pay-badge-coming-soon").hide();

        $qr.removeClass("disabled").attr("data-pay-method", "ONLINE");
        $qr.find('input[name="gz_payment_choice"]').val("ONLINE").prop("disabled", false);
        $qr.find(".pay-badge-coming-soon").hide();
    }
};

function getPaymentGatewayPreference() {
    const details = window.form?.data?.paymentDetails || window.form?.paymentDetails || {};
    return String(details.payment_gateway_preference || "").toLowerCase();
}

function isXenditGateway() {
    return getPaymentGatewayPreference() === "xendit";
}

function openPaymentQrModal() {
    document.body.classList.add("gz-qr-payment-open");
    $("#checkout").attr("style", "display: none !important;");
    $(".gz-checkout-footer, .gz-btn-place-order").attr("style", "display: none !important;");
    $("#xendit_method_modal, #xendit_card_modal").removeClass("is-open").css("display", "none");
    $("#payment_qr_modal").removeAttr("style").addClass("is-open")
        .closest('[ref="component"]').attr("style", "display: block !important;");
}

function closePaymentQrModal() {
    document.body.classList.remove("gz-qr-payment-open");
    $("#payment_qr_modal").removeClass("is-open").removeAttr("style");
}

function showCheckoutAfterQr() {
    closePaymentQrModal();
    $("#checkout").attr("style", "display: flex !important;")
        .closest('[ref="component"]').attr("style", "display: block !important;");
    $(".gz-checkout-footer").attr("style", "display: flex !important;");
    $(".gz-btn-place-order").attr("style", "");
}

function clearPaymentQrImage() {
    $("#payment_qr_image").hide().attr("src", "");
    const local = document.getElementById("payment_qr_local");
    if (local) local.innerHTML = "";
}

function setPaymentQrFromImageUrl(url) {
    const local = document.getElementById("payment_qr_local");
    if (local) local.innerHTML = "";
    $("#payment_qr_image").show().attr("src", url || "");
}

function setPaymentQrFromString(qrString) {
    const value = String(qrString || "");
    const local = document.getElementById("payment_qr_local");
    $("#payment_qr_image").hide().attr("src", "");
    if (local) local.innerHTML = "";

    if (typeof QRCode !== "undefined" && local && value) {
        try {
            new QRCode(local, {
                text: value,
                width: 168,
                height: 168,
                colorDark: "#000000",
                colorLight: "#ffffff",
                correctLevel: QRCode.CorrectLevel.M
            });
            return;
        } catch (err) {}
    }

    $("#payment_qr_image").show().attr(
        "src",
        "https://api.qrserver.com/v1/create-qr-code/?size=168x168&data=" + encodeURIComponent(value)
    );
}

function startQrCountdown() {
    let remainingSeconds = 300;
    $("#qr_timer").text("5:00");
    const interval = setInterval(() => {
        remainingSeconds--;
        $("#qr_timer").text(Math.floor(remainingSeconds / 60) + ":" + String(remainingSeconds % 60).padStart(2, "0"));
        if (remainingSeconds <= 0) {
            clearInterval(interval);
            $("#payment_status_text").html("⌛ QR Code Expired");
            setTimeout(() => showCheckoutAfterQr(), 2000);
        }
    }, 1000);
    return interval;
}

window.startEdcTerminalPayment = function (edcType, orderPayload) {
    const bridge = window.getEdcBridge();
    if (!bridge || typeof bridge.initEdcPayment !== "function") {
        alert("EDC terminal is not connected. Please select Pay at Cashier.");
        window._orderSubmitting = false;
        return;
    }

    const amount = Math.round(Number(orderPayload.billing?.grandTotal) || 0);
    const invoiceNo = "INV-" + String(Date.now()).slice(-6);
    const isQr = edcType === "EDC_QR";

    window.pendingEdcOrderPayload = orderPayload;
    window.pendingEdcType = edcType;

    if (isQr) {
        $("#edc_modal_icon").text("qr_code_scanner");
        $("#edc_modal_title").text("Scan QR on EDC Terminal");
        $("#edc_modal_instruction").html("A QR code is now displayed on the <b>EDC terminal screen</b>.<br>Please scan and pay using your mobile banking or e-wallet app.");
    } else {
        $("#edc_modal_icon").text("credit_card");
        $("#edc_modal_title").text("Tap or Insert Card");
        $("#edc_modal_instruction").html("Please <b>tap, insert, or swipe</b> your credit/debit card on the EDC terminal and enter your PIN if prompted.");
    }

    $("#edc_modal_amount").text(window.formatCurrency(amount));
    $("#edc_modal_spinner").show();
    $("#edc_modal_status").css("color", "var(--theme-primary, #002663)").text("Waiting for payment on terminal...");
    $("#btn_edc_cancel").prop("disabled", false).show();

    $("#checkout, .gz-checkout-footer").attr("style", "display: none !important;");
    $("#edc_terminal_modal").css("display", "flex").addClass("is-open");

    try {
        bridge.initEdcPayment({
            amount,
            transType: isQr ? "QRIS" : "SALE",
            paymentMethod: isQr ? "QR" : "CARD",
            invoiceNo
        });
    } catch (err) {
        console.error("❌ initEdcPayment threw an error:", err);
        window.onEdcPaymentResult({ success: false, message: "Unable to communicate with EDC terminal." });
    }
};

window.onEdcPaymentResult = async function (resultJson) {
    let res = resultJson;
    if (typeof res === "string") {
        try {
            res = JSON.parse(res);
        } catch (e) {
            res = { success: false, message: "Invalid EDC response" };
        }
    }

    const isSuccess = res && (res.success === true || String(res.responseCode) === "00");
    const pendingPayload = window.pendingEdcOrderPayload;
    const edcType = window.pendingEdcType;

    if (!isSuccess) {
        $("#edc_modal_spinner").hide();
        $("#btn_edc_cancel").prop("disabled", true);
        const failMsg = res?.message || (res?.responseCode ? `Declined (Code: ${res.responseCode})` : "Payment Cancelled or Declined");
        $("#edc_modal_status").css("color", "#dc2626").text("❌ " + failMsg);

        setTimeout(() => {
            window.pendingEdcOrderPayload = null;
            window.pendingEdcType = null;
            window._orderSubmitting = false;
            $("#edc_terminal_modal").removeClass("is-open").css("display", "none");
            showCheckoutAfterQr();
        }, 2500);
        return;
    }

    $("#edc_modal_spinner").hide();
    $("#btn_edc_cancel").hide();
    $("#edc_modal_status").css("color", "#16a34a").text("✅ Payment Approved! Finalizing order...");

    if (!pendingPayload) {
        window._orderSubmitting = false;
        return;
    }

    try {
        const finalMethod = edcType === "EDC_QR" ? "edc_qr" : "edc_card";
        const paidAmount = parseFloat(res.amount) || pendingPayload.billing?.grandTotal || 0;

        const finalizedOrderPayload = Object.assign({}, pendingPayload, {
            paymentMethod: finalMethod,
            paymentStatus: "Paid",
            payment: Object.assign({}, pendingPayload.payment, {
                isSettlement: true,
                method: finalMethod,
                status: "Paid",
                paidAmount,
                settledAt: new Date().toISOString(),
                edcDetails: {
                    responseCode: res.responseCode || "00",
                    approvalCode: res.approvalCode || "",
                    cardPan: res.cardPan || "",
                    cardType: res.cardType || "",
                    bankName: res.bankName || ""
                }
            })
        });

        const orderResult = await window.finalizeOrderSubmission(finalizedOrderPayload);
        window.pendingEdcOrderPayload = null;
        window.pendingEdcType = null;
        window._orderSubmitting = false;

        $("#edc_terminal_modal").removeClass("is-open").css("display", "none");
        window.clearCartArray();
        window.renderReceipt(orderResult);
    } catch (err) {
        console.error("❌ Failed to save order after EDC approval:", err);
        window._orderSubmitting = false;
        alert("Payment was approved on the terminal (Approval: " + (res.approvalCode || "OK") + "), but order saving failed. Please notify staff.");
    }
};

// ============================================================
// 8B. OFFLINE QUEUE, MASTER HUB DISPATCH & BACKGROUND SYNC
// ============================================================
function buildOfflineOrderRecord(orderPayload) {
    const timestamp = Date.now();
    const stationRaw = String(window.form?.data?.terminal || (window.isKioskDevice() ? "K1" : "M1"));
    const stationTag = stationRaw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 4) || "K1";
    const timeSuffix = String(timestamp).slice(-4);
    const offlineOrderNo = `OFF-${stationTag}-${timeSuffix}`;
    const offlineId = `local_${timestamp}`;

    return Object.assign({}, orderPayload, {
        _id: offlineId,
        id: offlineId,
        orderNo: offlineOrderNo,
        offlineOrderNo: offlineOrderNo,
        isOffline: true,
        orderTime: orderPayload.orderTime || new Date(timestamp).toISOString()
    });
}

window.enqueueAndDispatchOfflineOrder = function (orderPayload) {
    const offlineOrder = buildOfflineOrderRecord(orderPayload);
    console.log("📥 [Offline Queue] Enqueuing order:", offlineOrder.orderNo, offlineOrder.id);

    DualKiosk.enqueueOrder(offlineOrder.id, offlineOrder.orderNo, offlineOrder);

    const hub = DualKiosk.getHubInfo();
    const isSelf = hub.isHub || (hub.hubEndpoint && hub.localIp && hub.hubEndpoint.includes(hub.localIp));
    if (!isSelf && hub.hubEndpoint) {
        fetch(`${hub.hubEndpoint}/hub/order`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(offlineOrder)
        }).catch(() => console.log("ℹ️ Master Hub unreachable; order safely queued locally."));
    }

    DualKiosk.setAlarmLight("green", "slow", false);
    return offlineOrder;
};

window.finalizeOrderSubmission = async function (orderPayload) {
    const isKiosk = window.isKioskDevice();

    if (!navigator.onLine && isKiosk) {
        return window.enqueueAndDispatchOfflineOrder(orderPayload);
    }

    try {
        return await window.submitOrderApi(orderPayload);
    } catch (err) {
        if (isKiosk) {
            console.warn("⚠️ Cloud /endpoint/order unreachable, falling back to offline queue:", err);
            return window.enqueueAndDispatchOfflineOrder(orderPayload);
        }
        throw err;
    }
};

let isSyncingOfflineQueue = false;

window.syncOfflineQueue = async function () {
    if (!navigator.onLine || isSyncingOfflineQueue) return;

    const pendingOrders = DualKiosk.getPendingOrders();
    if (!pendingOrders.length) return;

    isSyncingOfflineQueue = true;
    console.log(`🔄 [Offline Sync] Replaying ${pendingOrders.length} queued order(s) to cloud...`);

    for (const item of pendingOrders) {
        try {
            const payload = typeof item.payload === "string" ? JSON.parse(item.payload) : item.payload;

            const offlineRef = payload.offlineOrderNo || payload.orderNo || item.orderNo;
            delete payload.isOffline;
            if (payload._id && String(payload._id).startsWith("local_")) delete payload._id;
            if (payload.id && String(payload.id).startsWith("local_")) delete payload.id;

            if (offlineRef) {
                payload.offlineOrderNo = offlineRef;
                if (payload.tabSettlement?.pendingNewRound) {
                    payload.tabSettlement.pendingNewRound.offlineOrderNo = offlineRef;
                    delete payload.tabSettlement.pendingNewRound.orderNo;
                }
            }

            if (payload.orderNo && String(payload.orderNo).startsWith("OFF-")) {
                delete payload.orderNo;
            }

            const response = await fetch(host + "/endpoint/order", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    tenant: "dynamo",
                    Authorization: "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
                },
                body: JSON.stringify(payload)
            });

            if (response.ok) {
                DualKiosk.markOrderSynced(item.id);
                console.log(`✅ [Offline Sync] Synced ${offlineRef} successfully.`);
            } else {
                console.warn(`⚠️ [Offline Sync] Server returned HTTP ${response.status} for ${offlineRef}, pausing FIFO queue.`);
                break;
            }
        } catch (err) {
            console.warn("⚠️ [Offline Sync] Network error during replay, will retry:", err);
            break;
        }
    }

    isSyncingOfflineQueue = false;
};

window.submitOrderApi = async function (orderPayload) {
    const response = await fetch(host + "/endpoint/order", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            tenant: "dynamo",
            Authorization: "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
        },
        body: JSON.stringify(orderPayload)
    });

    if (!response.ok) {
        throw new Error("Server Error (" + response.status + "): " + response.statusText);
    }

    const result = await response.json();
    let orderData = result.order || result.data;
    if (Array.isArray(orderData)) orderData = orderData[0];
    if (orderData?.order) orderData = orderData.order;

    if (!orderData || typeof orderData !== "object" || Object.keys(orderData).length === 0) {
        const clientDocId = String(orderPayload._id || Date.now());
        orderData = Object.assign({}, orderPayload, {
            _id: clientDocId,
            orderNo: "OR" + clientDocId.slice(-4).toUpperCase(),
            orderTime: orderPayload.orderTime || new Date().toISOString()
        });
    }

    if (!orderData.items?.length) orderData.items = orderPayload.items || [];
    if (!orderData.billing?.grandTotal) orderData.billing = orderPayload.billing || {};

    return orderData;
};

// --- Xendit / Omise / Midtrans / LinePay Helpers ---
function clearXenditPaymentTimers() {
    ["_xenditPaymentInterval", "_xenditQrCountdown", "_xenditCardRedirectCountdown"].forEach((k) => {
        if (window[k]) { clearInterval(window[k]); window[k] = null; }
    });
    ["_xenditQrTimeout", "_xenditCardRedirectTimeout"].forEach((k) => {
        if (window[k]) { clearTimeout(window[k]); window[k] = null; }
    });
}

function getXenditCardPaymentSources(payResult) {
    if (!payResult || typeof payResult !== "object") return [];
    return [payResult, payResult.res, payResult.data, payResult.data?.res].filter((i) => i && typeof i === "object");
}

function getXenditCardPaymentPayload(payResult) {
    const payload = {};
    getXenditCardPaymentSources(payResult).forEach((item) => {
        Object.keys(item).forEach((key) => {
            if (payload[key] === undefined || payload[key] === null || payload[key] === "") {
                payload[key] = item[key];
            }
        });
    });
    return payload;
}

function isXenditCardDemoModeOff(payload) {
    return getXenditCardPaymentSources(payload).some(
        (s) => s.demoMode === false || String(s.demoMode).toLowerCase() === "false"
    );
}

function getXenditCardPaymentLink(payload) {
    for (const s of getXenditCardPaymentSources(payload)) {
        const url = s.paymentLinkUrl || s.payment_link_url || "";
        if (String(url).trim()) return String(url).trim();
    }
    return "";
}

function setXenditCardUatButtonsVisible(visible) {
    $("#xendit_card_modal").toggleClass("is-live-redirect", !visible);
    $(".gz-xendit-card-actions").css("display", visible ? "flex" : "none");
    $("#btn_xendit_card_cancel").css("display", visible ? "block" : "none");
}

function scheduleXenditCardLiveRedirect(paymentLinkUrl) {
    let remainingSeconds = 5;
    $("#xendit_card_hint").text("You will be redirected to complete your card payment.");
    $("#xendit_card_status").text(`Order placed successfully. Redirecting in ${remainingSeconds} seconds...`);

    if (window._xenditCardRedirectCountdown) clearInterval(window._xenditCardRedirectCountdown);
    if (window._xenditCardRedirectTimeout) clearTimeout(window._xenditCardRedirectTimeout);

    window._xenditCardRedirectCountdown = setInterval(() => {
        remainingSeconds -= 1;
        if (remainingSeconds > 0) {
            $("#xendit_card_status").text(`Order placed successfully. Redirecting in ${remainingSeconds} seconds...`);
        }
    }, 1000);

    window._xenditCardRedirectTimeout = setTimeout(() => {
        clearInterval(window._xenditCardRedirectCountdown);
        window._xenditCardRedirectCountdown = null;
        $("#xendit_card_status").text("Redirecting to card payment...");
        window.location.href = paymentLinkUrl;
    }, 5000);
}

function returnToCheckoutFromXendit(opts = {}) {
    clearXenditPaymentTimers();
    window.currentXenditCardPaymentLink = "";
    window.currentXenditCardDemoMode = null;
    window.pendingQrOrderPayload = null;
    window.qrOrderDeferred = false;
    setXenditCardUatButtonsVisible(true);
    $("#xendit_card_hint").text("Please wait while we start your card payment.");
    $("#xendit_card_modal").removeClass("is-open is-live-redirect").css("display", "none");
    $("#btn_mark_paid, #btn_mark_failed").prop("disabled", false);
    window._orderSubmitting = false;
    window._xenditPendingSubmit = false;
    window.xenditOnlineMethod = null;
    updateXenditMethodHint();
    if (opts.clearQr) {
        window.currentXenditQrString = "";
        window.currentXenditQrSecondsLeft = 0;
        clearPaymentQrImage();
    }
    showCheckoutAfterQr();
}

function updateXenditMethodHint() {
    const hint = $("#gz_xendit_method_hint");
    if (!isXenditGateway() || !window.xenditOnlineMethod) {
        hint.hide().text("");
        return;
    }
    const lang = (window.form?.data?.language || "en").toLowerCase();
    const labels = {
        en: { card: "Card Payment", qr: "QR Payment" },
        id: { card: "Pembayaran Kartu", qr: "Pembayaran QR" },
        zh: { card: "银行卡支付", qr: "二维码支付" },
        ja: { card: "カード決済", qr: "QR決済" }
    };
    hint.text((labels[lang] || labels.en)[window.xenditOnlineMethod] || "").show();
}

window.openXenditMethodModal = function () {
    if (!isXenditGateway() || window.isOnlinePaymentDisabled()) return;
    const lang = (window.form?.data?.language || "en").toLowerCase();
    const copy = {
        en: { title: "Select Payment Method", subtitle: "Choose how you want to pay online", card: "Card Payment", qr: "QR Payment" },
        id: { title: "Pilih Metode Pembayaran", subtitle: "Pilih cara pembayaran online", card: "Pembayaran Kartu", qr: "Pembayaran QR" },
        zh: { title: "选择支付方式", subtitle: "请选择线上支付方式", card: "银行卡支付", qr: "二维码支付" },
        ja: { title: "お支払い方法を選択", subtitle: "オンライン決済方法を選択してください", card: "カード決済", qr: "QR決済" }
    };
    const t = copy[lang] || copy.en;
    $("#xendit_method_title").text(t.title);
    $("#xendit_method_subtitle").text(t.subtitle);
    $("#xendit_opt_card_label").text(t.card);
    $("#xendit_opt_qr_label").text(t.qr);

    $("#xendit_opt_card, #xendit_opt_qr").prop("disabled", false).css("display", "flex").removeClass("is-selected");
    if (window.xenditOnlineMethod) {
        $('.gz-xendit-option[data-xendit-method="' + window.xenditOnlineMethod + '"]').addClass("is-selected");
    }
    $("#xendit_method_modal").addClass("is-open").css("display", "flex");
};

window.closeXenditMethodModal = function () {
    $("#xendit_method_modal").removeClass("is-open").css("display", "none");
};

window.selectXenditOnlineMethod = function (method) {
    window.xenditOnlineMethod = method === "card" ? "card" : "qr";
    $(".gz-xendit-option").removeClass("is-selected");
    $('.gz-xendit-option[data-xendit-method="' + window.xenditOnlineMethod + '"]').addClass("is-selected");
    updateXenditMethodHint();
    window.closeXenditMethodModal();
    window._xenditPendingSubmit = false;
    window._orderSubmitting = false;

    const pending = window.pendingPaymentOrder;
    if (pending && isXenditGateway()) {
        const amount = Number(pending.billing?.grandTotal) || 0;
        if (window.xenditOnlineMethod === "card") {
            window.startXenditCardPayment(amount, pending);
        } else if (window.currentXenditQrString) {
            const secondsLeft = window.currentXenditQrSecondsLeft || 600;
            showXenditQrOnModal(window.currentXenditQrString, secondsLeft);
            startXenditQrPolling(window.currentXenditOrderId, pending, secondsLeft);
        } else {
            window.startXenditQrPayment(amount, pending);
        }
        return;
    }

    window.processOrder();
};

window.finalizeDeferredQrOrder = async function (paymentStatus) {
    const payload = window.pendingQrOrderPayload;
    if (!payload) return window.pendingPaymentOrder || null;
    const order = await window.submitOrderApi(
        Object.assign({}, payload, { paymentMethod: "xendit", paymentStatus: paymentStatus || "Paid" })
    );
    window.pendingPaymentOrder = order;
    window.currentOrderId = order._id || order.id || null;
    window.pendingQrOrderPayload = null;
    window.qrOrderDeferred = false;
    return order;
};

function showXenditQrOnModal(qrString, secondsLeft) {
    $("#xendit_card_modal").removeClass("is-open").css("display", "none");
    $("#payment_status_text").html("Waiting for payment...");
    $("#payment_qr_hint").text("Please scan the QR code using your banking application to complete your transaction.");
    openPaymentQrModal();
    $("#midtrans_qr_url_section").hide();
    $("#btn_mark_paid, #btn_mark_failed").prop("disabled", false);
    setPaymentQrFromString(qrString);

    let remainingSeconds = secondsLeft || 600;
    window.currentXenditQrSecondsLeft = remainingSeconds;
    const fmt = (s) => Math.floor(Math.max(s, 0) / 60) + ":" + String(Math.max(s, 0) % 60).padStart(2, "0");
    $("#qr_timer").text(fmt(remainingSeconds));

    if (window._xenditQrCountdown) clearInterval(window._xenditQrCountdown);
    window._xenditQrCountdown = setInterval(() => {
        remainingSeconds--;
        window.currentXenditQrSecondsLeft = remainingSeconds;
        $("#qr_timer").text(fmt(remainingSeconds));
        if (remainingSeconds <= 0) {
            clearInterval(window._xenditQrCountdown);
            window._xenditQrCountdown = null;
        }
    }, 1000);
}

function startXenditQrPolling(orderId, orderDetails, secondsLeft) {
    if (window._xenditPaymentInterval) clearInterval(window._xenditPaymentInterval);
    if (window._xenditQrTimeout) clearTimeout(window._xenditQrTimeout);

    window._xenditQrTimeout = setTimeout(() => {
        clearXenditPaymentTimers();
        $("#payment_status_text").html("⌛ QR Code Expired<br>Returning to checkout...");
        setTimeout(() => returnToCheckoutFromXendit({ clearQr: true }), 2000);
    }, (secondsLeft || 600) * 1000);

    window._xenditPaymentInterval = setInterval(async () => {
        try {
            const response = await fetch(host + "/endpoint/xendit-payment-status", {
                method: "POST",
                headers: { tenant: "dynamo", "Content-Type": "application/json" },
                body: JSON.stringify({ order_id: orderId })
            });
            const result = await response.json();
            const paymentStatus = result?.data?.paymentStatus || result?.data?.status || result?.paymentStatus;

            if (["Paid", "SUCCEEDED", "paid", "Success"].includes(paymentStatus)) {
                clearXenditPaymentTimers();
                $("#payment_status_text").html("✅ Payment Success");
                $("#btn_mark_paid, #btn_mark_failed").prop("disabled", true);
                try {
                    const finalOrder = (await window.finalizeDeferredQrOrder("Paid")) || orderDetails;
                    setTimeout(() => {
                        closePaymentQrModal();
                        if (finalOrder) window.renderReceipt(finalOrder);
                    }, 800);
                } catch (err) {
                    $("#btn_mark_paid, #btn_mark_failed").prop("disabled", false);
                    alert(err.message || "Unable to place order after payment");
                }
            } else if (["Failed", "FAILED", "failed"].includes(paymentStatus)) {
                clearXenditPaymentTimers();
                let countdown = 10;
                $("#payment_status_text").html(`❌ Payment Failed<br>Returning to checkout in ${countdown} seconds...`);
                window._xenditQrCountdown = setInterval(() => {
                    countdown--;
                    if (countdown <= 0) {
                        returnToCheckoutFromXendit({ clearQr: true });
                        return;
                    }
                    $("#payment_status_text").html(`❌ Payment Failed<br>Returning to checkout in ${countdown} seconds...`);
                }, 1000);
            }
        } catch (err) {
            console.error("Xendit payment status check failed:", err);
        }
    }, 5000);
}

window.startXenditQrPayment = async function (amount, orderDetails) {
    try {
        const xenditPayDetails = window.form?.data?.paymentDetails || window.form?.paymentDetails || {};
        const orderId = orderDetails.orderNo || "Order" + String(orderDetails._id || Date.now()).slice(-4);

        window.currentPaymentGateway = "xendit";
        window.currentOrderId = orderDetails._id || orderDetails.id || null;
        window.pendingPaymentOrder = orderDetails;
        window.currentXenditOrderId = orderId;

        $("#payment_status_text").html("Generating QR...");
        clearPaymentQrImage();
        $("#xendit_card_modal").removeClass("is-open").css("display", "none");
        openPaymentQrModal();

        const response = await fetch(host + "/endpoint/xendit-payment", {
            method: "POST",
            headers: { "Content-Type": "application/json", tenant: "dynamo" },
            body: JSON.stringify({ order_id: orderId, amount: Math.round(Number(amount)), key: xenditPayDetails.xenditSecretKey })
        });

        const payResult = await response.json();
        if (!payResult.status || !payResult.data) throw new Error("Unable to generate Xendit QR");

        const qrAction = (payResult.data.actions || []).find((a) => a.descriptor === "QR_STRING" || a.type === "PRESENT_TO_CUSTOMER");
        const qrString = qrAction?.value || orderId;
        const expiresAt = payResult.data.channel_properties?.expires_at;
        const expiryMs = expiresAt ? Date.parse(String(expiresAt)) : NaN;
        const secondsLeft = !Number.isNaN(expiryMs) ? Math.max(Math.floor((expiryMs - Date.now()) / 1000), 60) : 600;

        window.currentXenditQrString = qrString;
        window.currentXenditPaymentRequestId = payResult.data.payment_request_id || payResult.data.id || "";
        showXenditQrOnModal(qrString, secondsLeft);
        startXenditQrPolling(orderId, orderDetails, secondsLeft);
    } catch (err) {
        alert(err.message || "Unable to start QR payment");
        returnToCheckoutFromXendit({ clearQr: true });
    }
};

window.startXenditCardPayment = async function (amount, orderDetails) {
    try {
        const cardPayDetails = window.form?.data?.paymentDetails || window.form?.paymentDetails || {};
        const orderNo = orderDetails.orderNo || "Order" + String(orderDetails._id || Date.now()).slice(-4);

        window.currentPaymentGateway = "xendit";
        window.currentOrderId = orderDetails._id || orderDetails.id || null;
        window.pendingPaymentOrder = orderDetails;
        window.currentXenditOrderId = orderNo;
        window.currentXenditCardPaymentLink = "";
        window.currentXenditCardDemoMode = null;

        $("#checkout, .gz-checkout-footer, .gz-btn-place-order").hide();
        $("#xendit_card_hint").text("Please wait while we start your card payment.");
        $("#xendit_card_status").text("Starting card payment...");
        $("#xendit_card_modal").addClass("is-open").css("display", "flex");
        $("#btn_xendit_card_paid, #btn_xendit_card_failed").prop("disabled", false);
        setXenditCardUatButtonsVisible(false);

        const response = await fetch(host + "/endpoint/xendit-creadit-card", {
            method: "POST",
            headers: { "Content-Type": "application/json", tenant: "dynamo" },
            body: JSON.stringify({
                amount: Math.round(Number(amount)) || 0,
                currency: "SGD",
                name: cardPayDetails.name || orderNo || "Customer",
                email: cardPayDetails.email || "kkgan@glozic.com",
                orderNo,
                key: cardPayDetails.xenditSecretKey || ""
            })
        });

        if (!response.ok) throw new Error("Server Error: " + response.statusText);
        const payResult = await response.json();
        if (payResult?.status === false) throw new Error(payResult.message || "Unable to start credit card payment");

        const cardPayload = getXenditCardPaymentPayload(payResult);
        const paymentLinkUrl = getXenditCardPaymentLink(cardPayload);
        window.currentXenditCardDemoMode = cardPayload.demoMode;
        window.currentXenditCardPaymentLink = paymentLinkUrl;

        if (isXenditCardDemoModeOff(cardPayload) && paymentLinkUrl) {
            setXenditCardUatButtonsVisible(false);
            scheduleXenditCardLiveRedirect(paymentLinkUrl);
            return;
        }

        setXenditCardUatButtonsVisible(true);
        $("#xendit_card_status").text("Order placed successfully");
    } catch (err) {
        setXenditCardUatButtonsVisible(true);
        $("#xendit_card_status").text(err.message || "Unable to start payment");
        alert(err.message || "Unable to start credit card payment");
    }
};

window.completeXenditUatPayment = async function (status) {
    const orderDetails = window.pendingPaymentOrder;
    const isPaid = status === "paid" || status === "success";
    clearXenditPaymentTimers();

    if (window.xenditOnlineMethod === "card") {
        const paymentLinkUrl = String(window.currentXenditCardPaymentLink || "").trim();
        if (isPaid && isXenditCardDemoModeOff({ demoMode: window.currentXenditCardDemoMode }) && paymentLinkUrl) {
            $("#btn_xendit_card_paid, #btn_xendit_card_failed").prop("disabled", true);
            $("#xendit_card_status").text("Redirecting to card payment...");
            window.location.href = paymentLinkUrl;
            return;
        }

        const orderNo = orderDetails?.orderNo || window.currentXenditOrderId;
        $("#xendit_card_status").text(isPaid ? "Confirming payment..." : "Payment failed");
        $("#btn_xendit_card_paid, #btn_xendit_card_failed").prop("disabled", true);

        try {
            await fetch(host + "/endpoint/xendit-creadit-card-simulate", {
                method: "POST",
                headers: { "Content-Type": "application/json", tenant: "dynamo" },
                body: JSON.stringify({ status: isPaid ? "success" : "failure", orderNo })
            });
        } catch (err) {}

        if (isPaid) {
            $("#xendit_card_status").text("✅ Payment Success");
            setTimeout(() => {
                $("#xendit_card_modal").removeClass("is-open").css("display", "none");
                if (orderDetails) window.renderReceipt(orderDetails);
            }, 600);
        } else {
            $("#xendit_card_status").text("❌ Payment Failed");
            setTimeout(() => returnToCheckoutFromXendit({ clearQr: true }), 1500);
        }
        return;
    }

    $("#btn_mark_paid, #btn_mark_failed").prop("disabled", true);
    $("#payment_status_text").html(isPaid ? "Confirming payment..." : "Payment failed");

    if (isPaid) {
        try {
            const finalOrder = (await window.finalizeDeferredQrOrder("Paid")) || orderDetails;
            $("#payment_status_text").html("✅ Payment Marked Paid");
            setTimeout(() => {
                closePaymentQrModal();
                if (finalOrder) window.renderReceipt(finalOrder);
            }, 800);
        } catch (err) {
            $("#btn_mark_paid, #btn_mark_failed").prop("disabled", false);
            $("#payment_status_text").html("Waiting for payment...");
            alert(err.message || "Unable to place order");
        }
        return;
    }

    $("#payment_status_text").html("❌ Payment Marked Failed");
    setTimeout(() => returnToCheckoutFromXendit({ clearQr: true }), 1500);
};

window.updateOmisePayment = async function (status) {
    try {
        const response = await fetch(host + "/endpoint/update-payment-status-omise", {
            method: "POST",
            headers: { tenant: "dynamo", "Content-Type": "application/json" },
            body: JSON.stringify({ status, orderId: window.currentOrderId })
        });
        const result = await response.json();
        if (result.status) {
            $("#payment_status_text").html(status === "paid" ? "✅ Payment Marked Paid" : "❌ Payment Marked Failed");
            $("#btn_mark_paid, #btn_mark_failed").prop("disabled", true);
            setTimeout(() => closePaymentQrModal(), 2000);
        } else {
            alert(result.message || "Update failed");
        }
    } catch (err) {
        alert("Unable to update payment status");
    }
};

window.startOmisePayment = async function (amount, orderDetails) {
    try {
        window.currentPaymentGateway = "omise";
        window.currentOrderId = orderDetails._id;

        const response = await fetch(host + "/endpoint/omise-paynow", {
            method: "POST",
            headers: { "Content-Type": "application/json", tenant: "dynamo" },
            body: JSON.stringify({ amount, orderId: orderDetails._id })
        });
        const result = await response.json();
        if (!result.status || !result.data?.chargeId || !result.data?.qrCodeUrl) {
            throw new Error(result.data?.error || "Unable to generate QR");
        }

        const { chargeId, qrCodeUrl } = result.data;
        window.currentChargeId = chargeId;

        $("#payment_status_text").html("Waiting for payment...");
        openPaymentQrModal();
        setPaymentQrFromImageUrl(qrCodeUrl);
        $("#midtrans_qr_url_section").hide();

        const qrCountdownInterval = startQrCountdown();
        const qrTimeout = setTimeout(() => {
            clearInterval(paymentInterval);
            clearInterval(qrCountdownInterval);
            $("#payment_status_text").html("⌛ QR Code Expired<br>Returning to checkout...");
            setTimeout(() => showCheckoutAfterQr(), 2000);
        }, 5 * 60 * 1000);

        const paymentInterval = setInterval(async () => {
            try {
                const res = await fetch(`${host}/endpoint/omise-payment-status?chargeId=${chargeId}`, {
                    method: "GET",
                    headers: { tenant: "dynamo", "Content-Type": "application/json" }
                });
                const statusRes = await res.json();
                const paymentStatus = statusRes?.paymentStatus || statusRes?.data?.paymentStatus || statusRes?.status;

                if (paymentStatus === "Success") {
                    clearInterval(paymentInterval);
                    clearInterval(qrCountdownInterval);
                    clearTimeout(qrTimeout);
                    $("#payment_status_text").html("✅ Payment Success<br>Charge ID: " + chargeId);
                    closePaymentQrModal();
                    window.renderReceipt(orderDetails);
                } else if (paymentStatus === "Failed") {
                    clearInterval(paymentInterval);
                    clearInterval(qrCountdownInterval);
                    clearTimeout(qrTimeout);
                    let countdown = 10;
                    $("#payment_status_text").html(`❌ Payment Failed<br>Returning to checkout in ${countdown} seconds...`);
                    const cd = setInterval(() => {
                        countdown--;
                        $("#payment_status_text").html(`❌ Payment Failed<br>Returning to checkout in ${countdown} seconds...`);
                        if (countdown <= 0) { clearInterval(cd); showCheckoutAfterQr(); }
                    }, 1000);
                }
            } catch (err) {}
        }, 5000);
    } catch (err) {
        alert(err.message || "Payment initialization failed");
    }
};

window.cancelMidtransPayment = async function () {
    try {
        if (!window.currentMidtransOrderId || !window.currentMidtransKey) return;
        const response = await fetch(host + "/endpoint/midtrans-payment-cancel", {
            method: "POST",
            headers: { tenant: "dynamo", "Content-Type": "application/json" },
            body: JSON.stringify({ order_id: window.currentMidtransOrderId, key: window.currentMidtransKey })
        });
        const result = await response.json();
        if (result.status) {
            $("#payment_status_text").html("❌ Payment Marked Failed");
            $("#btn_mark_paid, #btn_mark_failed").prop("disabled", true);
            setTimeout(() => showCheckoutAfterQr(), 2000);
        }
    } catch (err) {
        alert("Unable to cancel payment");
    }
};

window.startMidtransPayment = async function (amount, orderDetails) {
    try {
        const midtransPayDetails = window.form?.data?.paymentDetails || window.form?.paymentDetails || {};
        const midtransKey = midtransPayDetails.midtransServerKey;
        const orderId = orderDetails._id;

        window.currentPaymentGateway = "midtrans";
        window.currentOrderId = orderId;
        window.currentMidtransOrderId = orderId;
        window.currentMidtransKey = midtransKey;

        const response = await fetch(host + "/endpoint/midtrans-payment", {
            method: "POST",
            headers: { tenant: "dynamo", "Content-Type": "application/json" },
            body: JSON.stringify({
                webhookUrl: midtransPayDetails.notificationMidtransUrl,
                key: midtransKey,
                order_id: orderId,
                amount: Math.round(amount * 1000),
                first_name: midtransPayDetails.name,
                last_name: midtransPayDetails.appName,
                email: "kkgan@dynamo.glozic.com",
                phone: "+6583327738"
            })
        });

        const result = await response.json();
        if (!result.status) throw new Error(result.message || "Unable to generate QR");

        const midtransOrderId = result.data?.order_id || orderId;
        window.currentMidtransOrderId = midtransOrderId;
        const qrCodeUrl = (result.data?.actions || []).find((a) => a.name === "generate-qr-code")?.url;
        if (!qrCodeUrl) throw new Error("QR URL missing");

        $("#payment_status_text").html("Waiting for payment...");
        openPaymentQrModal();
        setPaymentQrFromImageUrl(qrCodeUrl);
        $("#midtrans_qr_url_input").val(qrCodeUrl);
        $("#midtrans_qr_url_section").show();
        $("#btn_mark_paid, #btn_mark_failed").prop("disabled", false);

        const qrCountdownInterval = startQrCountdown();
        const qrTimeout = setTimeout(() => {
            clearInterval(paymentInterval);
            clearInterval(qrCountdownInterval);
            $("#payment_status_text").html("⌛ QR Code Expired<br>Returning to checkout...");
            setTimeout(() => showCheckoutAfterQr(), 2000);
        }, 5 * 60 * 1000);

        const paymentInterval = setInterval(async () => {
            try {
                const res = await fetch(host + "/endpoint/midtrans-payment-status", {
                    method: "POST",
                    headers: { tenant: "dynamo", "Content-Type": "application/json" },
                    body: JSON.stringify({ order_id: midtransOrderId, key: midtransKey })
                });
                const statusRes = await res.json();
                const txStatus = statusRes?.data?.transaction_status;

                if (txStatus === "settlement") {
                    clearInterval(paymentInterval);
                    clearInterval(qrCountdownInterval);
                    clearTimeout(qrTimeout);
                    $("#payment_status_text").html("✅ Payment Success<br>Order ID: " + midtransOrderId);
                    $("#btn_mark_paid, #btn_mark_failed").prop("disabled", true);
                    setTimeout(() => {
                        closePaymentQrModal();
                        window.renderReceipt(orderDetails);
                    }, 1500);
                } else if (txStatus === "cancelled") {
                    clearInterval(paymentInterval);
                    clearInterval(qrCountdownInterval);
                    clearTimeout(qrTimeout);
                    let countdown = 10;
                    $("#payment_status_text").html(`❌ Payment Failed<br>Returning to checkout in ${countdown} seconds...`);
                    const cd = setInterval(() => {
                        countdown--;
                        $("#payment_status_text").html(`❌ Payment Failed<br>Returning to checkout in ${countdown} seconds...`);
                        if (countdown <= 0) { clearInterval(cd); showCheckoutAfterQr(); }
                    }, 1000);
                }
            } catch (err) {}
        }, 5000);
    } catch (err) {
        alert("Payment initialization failed");
    }
};

window.startLinePayPayment = async function (amount, orderDetails) {
    try {
        const response = await fetch(host + "/endpoint/line-paynow", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ amount: amount * 100, orderId: orderDetails._id })
        });
        const result = await response.json();
        const paymentUrl = result?.data?.info?.paymentUrl?.web;
        const transactionId = result?.data?.info?.transactionId;
        if (!paymentUrl) throw new Error("Line Pay URL missing");

        $("#payment_status_text").html("Waiting for payment...");
        openPaymentQrModal();
        setPaymentQrFromString(paymentUrl);
        $("#midtrans_qr_url_section").hide();
        startQrCountdown();

        const interval = setInterval(async () => {
            try {
                const res = await fetch(`${host}/endpoint/line-pay-status?transactionId=${transactionId}`, {
                    method: "GET",
                    headers: { tenant: "dynamo", "Content-Type": "application/json" }
                });
                const statusRes = await res.json();
                if (statusRes.paymentStatus === "Success") {
                    clearInterval(interval);
                    $("#payment_status_text").html("✅ Payment Success");
                    closePaymentQrModal();
                    window.renderReceipt(orderDetails);
                } else if (statusRes.paymentStatus === "Failed") {
                    clearInterval(interval);
                    $("#payment_status_text").html("❌ Payment Failed");
                    setTimeout(() => showCheckoutAfterQr(), 3000);
                }
            } catch (err) {}
        }, 5000);
    } catch (err) {
        alert("Line Pay initialization failed");
    }
};

function recoverCartFromCheckoutDom() {
    const rows = document.querySelectorAll("#checkout_items_list .gz-checkout-item-wrapper");
    if (!rows.length) return [];

    const items = [];
    rows.forEach((row, idx) => {
        const name = (row.querySelector("b")?.textContent || "Menu Item").trim();
        const priceEl = row.querySelector(`#price_row_${idx}`) || row.querySelector('[id^="price_row_"]');
        const price = parseFloat((priceEl?.textContent || "0").replace(/[^0-9.]/g, "")) || 0;
        const noteMatch = (row.textContent || "").match(/Note:\s*"([^"]*)"/i);

        items.push({
            _id: `recovered_${idx}_${Date.now()}`,
            name,
            price,
            actualPrice: price,
            quantity: 1,
            notes: noteMatch ? noteMatch[1] : "",
            selections: [],
            options: []
        });
    });
    return items;
}

window.processOrder = async function () {
    const now = Date.now();
    if (window._orderSubmitting || (window._lastOrderSubmitAt && (now - window._lastOrderSubmitAt) < 5000)) {
        console.warn("⚠️ Blocked duplicate processOrder call within 5s window");
        return;
    }
    if (window._orderSubmitting) return;
    window._orderSubmitting = now;
    
    $(".gz-btn-place-order").prop("disabled", true).addClass("disabled").css("pointer-events", "none");

    try {
        // ONLY mobile scan-to-order tables expire — KIOSKS NEVER EXPIRE
        if (window.isScanToOrderSession() && !window.location.pathname.includes("/menu-kiosk")) {
            if (window.isCartStale() || (!window.form?.data?.tableNo && orderMode === "dine_in")) {
                window.expireTableSession();
                return;
            }
        }
        
        // 1. Try restoring full cart objects from sessionStorage first
        if (!Array.isArray(window.cart) || window.cart.length === 0) {
            try {
                const savedCart = sessionStorage.getItem("gz_active_cart");
                if (savedCart) {
                    const parsedCart = JSON.parse(savedCart);
                    if (Array.isArray(parsedCart) && parsedCart.length > 0) {
                        window.cart = parsedCart;
                        console.log("📦 Restored cart from sessionStorage, items:", window.cart.length);
                    }
                }
            } catch (e) {}
        }

        // 2. Fallback to visible checkout DOM rows if memory & sessionStorage were both empty
        if (!Array.isArray(window.cart) || window.cart.length === 0) {
            const recovered = recoverCartFromCheckoutDom();
            if (recovered.length > 0) {
                window.cart = recovered;
                console.log("📦 Recovered cart from checkout DOM, items:", window.cart.length);
            }
        }

        window.recordCartTouch();

        const isKiosk = window.isKioskDevice();
        const isMobileScan = window.isScanToOrderSession();
        const isOnline = navigator.onLine;

        const company = window.form?.data?.paymentDetails?.company?.[0] || {};
        const kioskAllowedTable = company.kioskAllowedTableNo === true || company.kioskAllowedTableNo === "true";
        if (orderMode === "dine_in" && isKiosk && kioskAllowedTable && !window.form?.data?.tableNo) {
            window.openKioskTableModal();
            return;
        }

        const paymentChoice = $('input[name="gz_payment_choice"]:checked').val() || "CASHIER";
        const isCashier = paymentChoice === "CASHIER";
        const hasCartItems = Array.isArray(window.cart) && window.cart.length > 0;

        if (!isOnline && paymentChoice === "ONLINE") {
            alert("Online QR/Card payment requires an internet connection. Please select Pay at Cashier or External EDC.");
            return;
        }

        const tabCtx = window.getMobileTabContext();
        const openBills = window.getActiveTableOpenBills();

        const selectedOpenBills = [];
        const selectedOpenBillIds = [];
        let previousBillsTotal = 0;

        if (isMobileScan) {
            $(".chk-open-bill:checked").each(function () {
                const billId = String($(this).val());
                const matchedBill = openBills.find((b) => String(b._id || b.id) === billId);
                if (matchedBill) {
                    const billedAmount = parseFloat(matchedBill.billing?.grandTotal || 0);
                    selectedOpenBills.push({
                        _id: matchedBill._id || matchedBill.id,
                        orderNo: matchedBill.orderNo || "",
                        roundNo: matchedBill.roundNo || matchedBill.orderRound || 1,
                        grandTotal: billedAmount,
                        billing: matchedBill.billing || {},
                        items: matchedBill.items || []
                    });
                    selectedOpenBillIds.push(matchedBill._id || matchedBill.id);
                    previousBillsTotal += billedAmount;
                }
            });
        }

        if (!hasCartItems && !selectedOpenBills.length) {
            alert("There are no items or open rounds selected.");
            return;
        }

        const activeXenditCard = $(".gz-pay-card.active").attr("data-xendit-method");
        if (activeXenditCard && isXenditGateway()) {
            window.xenditOnlineMethod = activeXenditCard;
        }

        if (paymentChoice === "ONLINE" && isXenditGateway() && !window.xenditOnlineMethod) {
            window._xenditPendingSubmit = true;
            window.openXenditMethodModal();
            return;
        }

        const resolvedTableNo = orderMode === "take_away"
            ? ""
            : window.form?.data?.tableNo || (isMobileScan && openBills.length > 0 ? openBills[0].tableNo : "");

        const rawCartTotal = (window.cart || []).reduce((sum, item) => {
            const itemPrice = parseFloat(item.actualPrice) || parseFloat(item.price) || 0;
            return sum + (item.isVoucherApplied ? 0 : itemPrice);
        }, 0);

        const billing = window.calculateOrderBilling(rawCartTotal);
        const timestampNow = new Date().toISOString();

        let processMode = "create_order";
        if (!isKiosk && isMobileScan) {
            if (hasCartItems) {
                processMode = tabCtx.hasOpenBills || tabCtx.roundNo > 1 ? "create_round" : "create_order";
            } else if (tabCtx.hasOpenBills) {
                processMode = "settle_tab";
            }
        }

        const grandTotalPayableNow = processMode === "settle_tab"
            ? billing.grandTotal + previousBillsTotal
            : billing.grandTotal;

        const mappedItems = (window.cart || []).map((item) => ({
            id: item._id || item.id,
            name: item.name,
            itemCode: item.itemCode || "",
            prepStation: item.prepStation || "",
            notes: item.notes || "",
            finalPrice: item.isVoucherApplied ? 0 : parseFloat(item.actualPrice) || 0,
            quantity: parseInt(item.quantity, 10) || 1,
            isVoucher: Boolean(item.isVoucherApplied),
            voucherId: item.voucherId || null,
            isCustom: Boolean(item.isCustom),
            isNewAddition: true,
            roundNo: isKiosk ? null : tabCtx.roundNo || 1,
            selections: (item.selections || []).map((sel) => ({
                selectionId: sel.selectionId || "",
                name: sel.name,
                itemCode: sel.itemCode || "",
                prepStatus: sel.prepStatus || "",
                addPrice: parseFloat(sel.price || sel.itemPrice || sel.addPrice) || 0
            })),
            options: (item.options || []).filter((opt) => opt.name || opt.optionId || opt._id).map((opt) => ({
                optionId: opt.optionId || opt._id || "",
                name: opt.name,
                group: opt.group || "",
                addPrice: parseFloat(opt.price || opt.itemPrice || opt.addPrice) || 0
            }))
        }));

        let paymentMethod = "cash";
        const paymentStatus = isCashier ? "unpaid" : "Pending";

        if (paymentChoice === "ONLINE") {
            if (isXenditGateway() && window.xenditOnlineMethod === "card") paymentMethod = "credit_card";
            else if (isXenditGateway()) paymentMethod = "xendit";
            else paymentMethod = getPaymentGatewayPreference() || "omise";
        }

        const paymentObject = {
            isSettlement: !isCashier && selectedOpenBillIds.length > 0,
            method: paymentMethod,
            status: isCashier ? "unpaid" : paymentStatus,
            paidAmount: isCashier ? 0 : grandTotalPayableNow,
            changeAmount: 0,
            settledAt: isCashier ? null : timestampNow,
            isTabSettlement: processMode === "settle_tab",
            settledBillCount: selectedOpenBillIds.length + (hasCartItems ? 1 : 0)
        };

        let orderPayload = null;

        if (processMode === "settle_tab") {
            const pendingNewRound = hasCartItems ? {
                hasNewRound: true,
                roundNo: tabCtx.roundNo,
                orderRound: tabCtx.roundNo,
                orderTime: timestampNow,
                orderMode,
                source: "mobile",
                device: window.form?.data?.device || "m",
                language: (window.form?.data?.language || "en").toUpperCase(),
                isParentTab: false,
                isAdditionalRound: true,
                tabId: tabCtx.tabId,
                paymentStatus: isCashier ? "unpaid" : paymentStatus,
                paymentMethod,
                billing,
                items: mappedItems
            } : null;

            orderPayload = {
                processMode: "settle_tab",
                requestType: "settleTab",
                tabId: tabCtx.tabId,
                tableNo: resolvedTableNo,
                branch: window.form?.data?.branchCode || "",
                terminal: window.form?.data?.terminal || "Mobile",
                device: window.form?.data?.device || "m",
                orderTime: timestampNow,
                orderMode,
                settledTime: isCashier ? null : timestampNow,
                paymentMethod,
                paymentStatus: isCashier ? "unpaid" : paymentStatus,
                payment: paymentObject,
                settledOpenBillIds: isCashier ? [] : selectedOpenBillIds,
                isTabSettlementOnly: !hasCartItems && selectedOpenBillIds.length > 0,
                tabSettlement: {
                    isTabSettlement: !isCashier,
                    totalRoundsSettled: selectedOpenBills.length + (pendingNewRound ? 1 : 0),
                    summaryBilling: {
                        grandTotal: grandTotalPayableNow,
                        previousBillsTotal,
                        currentRoundTotal: billing.grandTotal
                    },
                    settledBills: selectedOpenBills,
                    settledRoundIds: isCashier ? [] : selectedOpenBillIds,
                    pendingNewRound
                },
                billing: {
                    taxInclusivePrice: billing.isTaxInclusive,
                    grossItemsTotal: billing.grossItemsTotal,
                    subtotal: billing.subtotal,
                    serviceChargeRate: billing.serviceChargeRate,
                    serviceCharge: billing.serviceCharge,
                    taxRate: billing.taxRate,
                    taxLabel: billing.taxLabel,
                    tax: billing.tax,
                    currentRoundTotal: billing.grandTotal,
                    previousBillsTotal,
                    previousBills: selectedOpenBills,
                    grandTotal: grandTotalPayableNow
                },
                items: mappedItems
            };
        } else if (processMode === "create_round") {
            orderPayload = {
                processMode: "create_round",
                requestType: "createRound",
                branch: window.form?.data?.branchCode || "",
                terminal: window.form?.data?.terminal || "Mobile",
                device: window.form?.data?.device || "m",
                tableNo: resolvedTableNo,
                orderTime: timestampNow,
                orderMode,
                source: "mobile",
                tabId: tabCtx.tabId,
                roundNo: tabCtx.roundNo,
                orderRound: tabCtx.roundNo,
                isParentTab: false,
                isAdditionalRound: true,
                parentOrderId: tabCtx.parentOrderId,
                paymentMethod,
                paymentStatus: "unpaid",
                payment: {
                    isSettlement: false,
                    method: paymentMethod,
                    status: "unpaid",
                    paidAmount: 0,
                    changeAmount: 0,
                    settledAt: null,
                    isTabSettlement: false,
                    settledBillCount: 0
                },
                settledOpenBillIds: [],
                isTabSettlementOnly: false,
                items: mappedItems,
                billing: {
                    taxInclusivePrice: billing.isTaxInclusive,
                    grossItemsTotal: billing.grossItemsTotal,
                    subtotal: billing.subtotal,
                    serviceChargeRate: billing.serviceChargeRate,
                    serviceCharge: billing.serviceCharge,
                    taxRate: billing.taxRate,
                    taxLabel: billing.taxLabel,
                    tax: billing.tax,
                    currentRoundTotal: billing.grandTotal,
                    previousBillsTotal: 0,
                    previousBills: [],
                    grandTotal: billing.grandTotal
                }
            };
        } else {
            orderPayload = {
                processMode: "create_order",
                requestType: "create",
                branch: window.form?.data?.branchCode || "",
                tableNo: resolvedTableNo,
                terminal: window.form?.data?.terminal || (isKiosk ? "Kiosk" : "Mobile"),
                device: window.form?.data?.device,
                orderTime: timestampNow,
                orderMode,
                source: isKiosk ? "kiosk" : "mobile",
                tabId: null,
                roundNo: isKiosk ? null : 1,
                orderRound: isKiosk ? null : 1,
                isParentTab: !isKiosk,
                parentOrderId: null,
                isAdditionalRound: false,
                settledOpenBillIds: [],
                isTabSettlementOnly: false,
                paymentMethod,
                paymentStatus,
                payment: paymentObject,
                items: mappedItems,
                billing: {
                    taxInclusivePrice: billing.isTaxInclusive,
                    grossItemsTotal: billing.grossItemsTotal,
                    subtotal: billing.subtotal,
                    serviceChargeRate: billing.serviceChargeRate,
                    serviceCharge: billing.serviceCharge,
                    taxRate: billing.taxRate,
                    taxLabel: billing.taxLabel,
                    tax: billing.tax,
                    currentRoundTotal: billing.grandTotal,
                    previousBillsTotal: 0,
                    previousBills: [],
                    grandTotal: billing.grandTotal
                }
            };
        }

        if (paymentChoice === "ONLINE" && isXenditGateway() && window.xenditOnlineMethod === "qr") {
            const tempOrderNo = "Order" + String(Date.now()).slice(-6);
            window.pendingQrOrderPayload = orderPayload;
            window.qrOrderDeferred = true;
            window.pendingPaymentOrder = { orderNo: tempOrderNo, billing: orderPayload.billing, items: orderPayload.items };
            window._orderSubmitting = false;
            window.startXenditQrPayment(orderPayload.billing.grandTotal, window.pendingPaymentOrder);
            return;
        }

        if (isKiosk && (paymentChoice === "EDC_CARD" || paymentChoice === "EDC_QR")) {
            window.startEdcTerminalPayment(paymentChoice, orderPayload);
            return;
        }

        const orderResult = await window.finalizeOrderSubmission(orderPayload);
        const trueDatabaseOrderId = String(orderResult._id || orderResult.id || "");
        const assignedTabId = String(orderResult.tabId || trueDatabaseOrderId);

        if (isMobileScan && assignedTabId) {
            if (!window.form.data) window.form.data = {};
            window.form.data.activeTabId = assignedTabId;
            window.form.data.highestRoundNo = Math.max(
                parseInt(window.form.data.highestRoundNo || 0, 10),
                parseInt(orderResult.roundNo || tabCtx.roundNo || 1, 10)
            );
        }

        if (paymentChoice === "CASHIER") {
            if (isMobileScan) {
                if (!Array.isArray(window.form.data.openBills)) window.form.data.openBills = [];

                orderResult.tabId = assignedTabId;
                orderResult.roundNo = parseInt(orderResult.roundNo || tabCtx.roundNo || 1, 10);
                orderResult.tableNo = orderResult.tableNo || resolvedTableNo;

                if (processMode === "settle_tab") {
                    window.form.data.openBills = window.form.data.openBills.filter(
                        (b) => !selectedOpenBillIds.includes(String(b._id || b.id))
                    );
                }

                if (hasCartItems && !window.form.data.openBills.some((b) => String(b._id || b.id) === trueDatabaseOrderId)) {
                    window.form.data.openBills.push(orderResult);
                }

                window.updateHeaderOpenTabBadge();
            }

            window.clearCartArray();
            window.renderReceipt(orderResult);
            return;
        }

        const grandTotal = orderResult.billing.grandTotal;
        const gatewayType = getPaymentGatewayPreference();

        if (isXenditGateway()) {
            window.xenditOnlineMethod === "card"
                ? window.startXenditCardPayment(grandTotal, orderResult)
                : window.startXenditQrPayment(grandTotal, orderResult);
        } else if (gatewayType === "omise") {
            window.startOmisePayment(grandTotal, orderResult);
        } else if (gatewayType === "midtrans") {
            window.startMidtransPayment(grandTotal, orderResult);
        } else if (gatewayType === "line_pay") {
            window.startLinePayPayment(grandTotal, orderResult);
        }
    } catch (error) {
        console.error("Submission failed:", error);
        $(".gz-btn-place-order").prop("disabled", false).removeClass("disabled");
        alert(error.message || "There was an error placing your order. Please try again.");
    } finally {
      /*
        if (!window.pendingEdcOrderPayload) {
            window._orderSubmitting = false;
        }
        */
        // Keep _orderSubmitting true for at least 3 seconds so no bubbling event can re-enter
        setTimeout(() => {
            window._orderSubmitting = false;
            $(".gz-btn-place-order").css("pointer-events", "auto");
        }, 3000);
    }
};

// ============================================================
// 9. RECEIPT, THERMAL PRINTING, SESSION & INACTIVITY ENGINE
// ============================================================
window.renderReceipt = function (order) {
    if (!order) return;
    window.activePrintOrderPayload = order;

    const resolvedOrderNo = order.orderNo || order.order_no || order.orderNumber ||
        (order._id ? "OR-" + String(order._id).slice(-4).toUpperCase() : "Confirmed");
    $("#receipt_order_no").text(resolvedOrderNo);

    const listContainer = $("#receipt_items_list");
    if (!listContainer.length) return;
    listContainer.empty();

    const items = order.items || [];
    items.forEach((item) => {
        const selectionSummary = item.selections?.length > 0 ? item.selections.map((s) => s.name).join(", ") : "";
        const quantity = parseInt(item.quantity, 10) || 1;
        const lineTotal = (parseFloat(item.finalPrice) || 0) * quantity;

        const voucherBadge = item.isVoucher
            ? '<span style="margin-left:8px; color:#FF6B35; font-size:10px; border:1px solid #FF6B35; padding:1px 4px; border-radius:4px; font-weight:700;">VOUCHER</span>'
            : "";
        const choiceSummaryHtml = selectionSummary
            ? `<div style="font-size:12px; color:#64748b; margin-top:4px; font-weight:500; line-height:1.4;">Choices: ${escapeHtml(selectionSummary)}</div>`
            : "";
        const noteHtml = item.notes && String(item.notes).trim() !== ""
            ? `<div style="font-size:12px; color:#FF6B35; font-style:italic; margin-top:3px;">Note: "${escapeHtml(item.notes)}"</div>`
            : "";

        listContainer.append(
            `<div class="gz-checkout-item" style="padding: 12px 0; border-bottom: 1px dashed #e2e8f0; display: flex; justify-content: space-between; align-items: flex-start; width: 100%;">` +
            `<div style="flex: 1; text-align: left;"><span style="color:#64748b; margin-right:5px; font-weight:700;">${quantity} x</span> ` +
            `<b style="color: #1e293b; font-size:15px; font-weight:800;">${escapeHtml(item.name || "Menu Item")}</b>${voucherBadge}${choiceSummaryHtml}${noteHtml}</div>` +
            `<span style="font-weight:800; color: #002663; font-size:15px; flex-shrink:0;">${window.formatCurrency(lineTotal)}</span></div>`
        );
    });

    const bill = order.billing || window.calculateOrderBilling(
        items.reduce((sum, i) => sum + (parseFloat(i.finalPrice) || 0) * (parseInt(i.quantity, 10) || 1), 0)
    );
    const isInclusive = Boolean(bill.taxInclusivePrice);
    const taxRate = parseFloat(bill.taxRate ?? window.getTaxRate()) || 0;
    const taxLabel = bill.taxLabel || window.getTaxLabel();
    const serviceRate = parseFloat(bill.serviceChargeRate ?? window.getServiceChargeRate()) || 0;

    const subtotalLabelEl = document.getElementById("receipt_subtotal")?.parentElement?.querySelector("span:first-child");
    if (subtotalLabelEl) subtotalLabelEl.textContent = isInclusive ? "Net Subtotal (Pre-tax/SC)" : "Subtotal";

    $("#receipt_service_label").text(`Service Charge (${serviceRate}%)`);
    $("#receipt_tax_label").text(`${taxLabel} (${taxRate}%)${isInclusive ? " (Included)" : ""}`);
    $("#receipt_subtotal").text(window.formatCurrency(bill.subtotal));
    $("#receipt_service").text(window.formatCurrency(bill.serviceCharge));
    $("#receipt_tax").text(window.formatCurrency(bill.tax));
    $("#receipt_total").text(window.formatCurrency(bill.grandTotal));

    $("#btn_receipt_back").text(window.isScanToOrderSession() ? "Continue Ordering" : "Back to Main Menu");

    $("#checkout, .gz-checkout-footer").attr("style", "display: none !important")
        .closest('[ref="component"]').attr("style", "display: none !important;");

    $("#receipt_modal").addClass("is-open").css("display", "flex")
        .closest('[ref="component"]').attr("style", "display: block !important;");

    window.scrollTo(0, 0);
};

function getThermalIframeCss() {
    return `
@page { size: 80mm auto; margin: 0; }
- { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
html, body { width: 80mm; max-width: 80mm; margin: 0; padding: 0; background: #fff; color: #000; font-family: Arial, Helvetica, sans-serif; text-align: left; }
#ticket { width: 72mm; max-width: 72mm; margin: 0; padding: 2mm 3mm 4mm; font-size: 10pt; font-weight: 700; line-height: 1.35; color: #000; }
#ticket, #ticket * { color: #000 !important; font-family: Arial, Helvetica, sans-serif !important; max-width: 100%; }
#ticket div { display: block; }
#ticket span { display: inline; }
#ticket table { width: 100% !important; border-collapse: collapse !important; table-layout: fixed !important; display: table !important; }
#ticket tr { display: table-row !important; }
#ticket td { display: table-cell !important; padding: 1px 0; vertical-align: top; font-size: 10pt; font-weight: 700; word-wrap: break-word; }
#ticket td.price, #ticket .gz-price, #ticket #print_subtotal, #ticket #print_service, #ticket #print_tax, #ticket #print_total { text-align: right !important; white-space: nowrap !important; font-weight: 900 !important; }
#ticket .mod td { font-size: 9pt; padding-left: 3mm; }
#ticket h3, #ticket .gz-print-title { display: block; text-align: center; font-size: 14pt; font-weight: 900; letter-spacing: 1px; margin: 0 0 2mm 0; }
#ticket .gz-print-meta-text, #ticket .gz-print-meta-text * { font-size: 9pt !important; font-weight: 700 !important; text-align: center; }
#ticket .gz-print-header { text-align: center; }
#ticket div[style*="display: flex"], #ticket div[style*="display:flex"], #ticket .gz-row { display: flex !important; justify-content: space-between !important; align-items: flex-start !important; width: 100% !important; gap: 2mm; }
#ticket .gz-print-grand-total, #ticket .gz-print-grand-total * { font-size: 13pt !important; font-weight: 900 !important; }
#print_qr_container { display: flex !important; justify-content: center !important; width: 100% !important; margin: 3mm 0 !important; }
#print_qr_container img { display: block !important; width: 120px !important; height: 120px !important; }
@media print { html, body, #ticket { width: 80mm !important; max-width: 80mm !important; margin: 0 !important; } #ticket { width: 72mm !important; max-width: 72mm !important; } }
`;
}

function printReceiptViaIframe(opts = {}) {
    const $canvas = $("#gz_thermal_print_canvas");
    if (!$canvas.length) {
        alert("Print error: #gz_thermal_print_canvas not found.");
        return null;
    }

    $canvas.find("#receipt_qr").each(function () {
        const qrHost = this;
        let dataUrl = "";
        const canvasEl = qrHost.querySelector("canvas");
        if (canvasEl) {
            try { dataUrl = canvasEl.toDataURL("image/png"); } catch (err) {}
        }
        if (!dataUrl) {
            const existingImg = qrHost.querySelector("img");
            if (existingImg?.src) dataUrl = existingImg.src;
        }
        qrHost.innerHTML = "";
        if (dataUrl) {
            const img = document.createElement("img");
            img.src = dataUrl;
            img.width = 120;
            img.height = 120;
            img.alt = "QR";
            img.style.cssText = "width:120px;height:120px;display:block;";
            qrHost.appendChild(img);
        }
    });

    const ticketHtml = $canvas.html();
    let iframe = document.getElementById("kiosk-thermal-print-frame");
    if (iframe) iframe.remove();

    iframe = document.createElement("iframe");
    iframe.id = "kiosk-thermal-print-frame";
    iframe.setAttribute("name", "kiosk-thermal-print-frame");
    iframe.style.cssText = "position:fixed;left:0;top:0;width:80mm;height:1px;border:0;opacity:0;pointer-events:none;z-index:-1;";
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow.document;
    doc.open();
    doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Receipt</title><style>${getThermalIframeCss()}</style></head><body><div id="ticket">${ticketHtml}</div></body></html>`);
    doc.close();

    const finish = () => {
        if (typeof opts.onIframeReady === "function") opts.onIframeReady(iframe, doc);
        if (opts.dryRun) return;

        const htmlContent = doc.documentElement.outerHTML;
        const electronPrint = typeof window.posLauncher?.silentPrint === "function" ? window.posLauncher.silentPrint : null;
        const androidPrint = typeof window.androidKiosk?.silentPrint === "function" ? window.androidKiosk.silentPrint : null;

        if (electronPrint) electronPrint(htmlContent);
        else if (androidPrint) androidPrint(htmlContent);
        else {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } finally {
                if (!opts.keepIframe) setTimeout(() => iframe?.remove(), 1500);
            }
        }

        if ((electronPrint || androidPrint) && !opts.keepIframe) {
            setTimeout(() => iframe?.remove(), 1500);
        }
    };

    if (doc.readyState === "complete") setTimeout(finish, 120);
    else iframe.onload = () => setTimeout(finish, 120);

    return iframe;
}

function printHardwareReceipt(opts = {}) {
    const order = window.activePrintOrderPayload;
    if (!order) {
        alert("Print error: Active order sequence cache not found.");
        return;
    }
    
    const resolvedTable = String(
        order.tableNo || (order.orderMode !== "take_away" ? window.resolveCurrentTableNo() : "") || ""
    ).trim();

    const $tableEl = $("#print_order_table");
    if ($tableEl.length) {
        if (resolvedTable) {
            $tableEl
                .text(`TABLE: ${resolvedTable}`)
                .attr("style", "display: block !important; font-size: 11pt !important; font-weight: 900 !important; margin: 2px 0;");
        } else {
            $tableEl
                .text("")
                .attr("style", "display: none !important;");
        }
    }

    $("#print_order_no").text(order.orderNo || "N/A");
    $("#print_order_mode").text(String(order.orderMode || "dine_in").replace(/_/g, " ").toUpperCase());
    $("#print_order_date").text(new Date(order.orderTime || Date.now()).toLocaleString());

    if (typeof JsBarcode !== "undefined") {
        JsBarcode("#print_order_barcode", String(order.orderNo || ""), {
            format: "CODE128", width: 2, height: 40, displayValue: true, fontSize: 12, margin: 4, textMargin: 2
        });
    }

    const printPaymentDetails = window.form?.data?.paymentDetails || {};
    const address = printPaymentDetails.addresses?.[0] || {};
    const addressText = [address.address1, address.address2, address.city, address.addressCountry].filter(Boolean).join(", ");

    $("#print_order_branch").text(address.branch || "");
    $("#print_order_address").html(addressText.replace(/, /g, "<br>"));
    $("#gz_thermal_print_canvas > div:first-child").addClass("gz-print-meta-text");

    const printItemsList = $("#print_items_container").empty();
    (order.items || []).forEach((item) => {
        const selectionsHtml = item.selections?.length > 0
            ? `<tr class="mod"><td colspan="2">+ ${item.selections.map((s) => escapeHtml(s.name)).join(", ")}</td></tr>`
            : "";
        const notesHtml = item.notes && String(item.notes).trim() !== ""
            ? `<tr class="mod"><td colspan="2" style="font-style:italic;">* Note: ${escapeHtml(item.notes)}</td></tr>`
            : "";

        printItemsList.append(
            `<table class="gz-lines" style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 3px 0;">` +
            `<tr><td style="padding:2px 4px 2px 0;vertical-align:top;word-wrap:break-word;">1 x ${escapeHtml(item.name || "Item")}</td>` +
            `<td class="price" style="width:36%;padding:2px 0;text-align:right;white-space:nowrap;font-weight:900;vertical-align:top;">${window.formatCurrency(parseFloat(item.finalPrice) || 0)}</td></tr>` +
            `${selectionsHtml}${notesHtml}</table>`
        );
    });

    const bill = order.billing || window.calculateOrderBilling(
        (order.items || []).reduce((sum, i) => sum + (parseFloat(i.finalPrice) || 0), 0)
    );
    $("#print_subtotal").text(window.formatCurrency(bill.subtotal));
    $("#print_service").text(window.formatCurrency(bill.serviceCharge));
    $("#print_tax").text(window.formatCurrency(bill.tax) + (bill.taxInclusivePrice ? " (Inc)" : ""));
    $("#print_total").text(window.formatCurrency(bill.grandTotal));

    const minSpend = parseFloat(printPaymentDetails.minimumSpend || 0);
    let qrContainer = $("#print_qr_container");

    if (minSpend > 0 && !order.isOffline) {
        const currentAppName = window.form?.data?.appDetails?.name;
        const origin = window.form?.data?.origin || "";
        const currentHost = window.form?.data?.host || "";
        const targetUrl = currentAppName === "gamalan"
            ? (String(origin).endsWith("dalemao.com")
                ? "https://liff.line.me/2010172855-P9Gl3uLu/" + order.orderNo
                : "https://liff.line.me/2010172855-bfittIFZ/" + order.orderNo)
            : `${currentHost}/page/public/liff-reward/${order.orderNo}`;

        if (!qrContainer.length) {
            qrContainer = $('<div id="print_qr_container"></div>');
            $("#gz_thermal_print_canvas").append(qrContainer);
        } else {
            qrContainer.empty();
        }

        qrContainer.append(
            '<div style="text-align:center; margin:10px auto;">' +
            '<div style="position:relative;width:120px;height:120px;margin:0 auto;"><div id="receipt_qr"></div></div>' +
            '<div style="margin-top:8px;font-size:12px;font-weight:bold;line-height:1.4;">Scan above QR code to collect Reward!</div></div>'
        );

        if (typeof QRCode !== "undefined") {
            new QRCode(document.getElementById("receipt_qr"), {
                text: targetUrl || String(order.orderNo || "receipt"),
                width: 120, height: 120, colorDark: "#000000", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.H
            });
        }
    } else if (qrContainer.length > 0) {
        qrContainer.remove();
    }

    if (typeof opts.onReady === "function") opts.onReady();
    if (!opts.skipPrint) setTimeout(() => printReceiptViaIframe(opts), 350);
}

// --- Stale Cart & Inactivity Trackers ---
window.recordCartTouch = function () {
    if (!window.isScanToOrderSession()) return;
    try {
        localStorage.setItem("gz_cart_touch_meta", JSON.stringify({
            timestamp: Date.now(),
            tableNo: window.form?.data?.tableNo || ""
        }));
    } catch (e) {}
};

window.isCartStale = function () {
    if (!window.isScanToOrderSession()) return false;
    try {
        const raw = localStorage.getItem("gz_cart_touch_meta");
        if (!raw) {
            window.recordCartTouch();
            return false;
        }
        const meta = JSON.parse(raw);
        const currentTable = String(window.form?.data?.tableNo || "").trim();
        const storedTable = String(meta.tableNo || "").trim();
        if (storedTable && currentTable && storedTable !== currentTable) return true;
        return Date.now() - (parseInt(meta.timestamp, 10) || 0) > MOBILE_CART_TIMEOUT_MS;
    } catch (e) {
        return false;
    }
};

window.expireTableSession = function () {
    window.clearCartArray();
    if (window.form?.data) {
        window.form.data.tableNo = "";
        window.form.data.qrToken = "";
    }
    sessionStorage.clear();
    localStorage.removeItem("gz_cart_touch_meta");

    if (window.history?.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    $("#menu_container, #checkout, #cart_bar, .rewards-header").attr("style", "display: none !important;");
    let $lock = $("#session_expired_lock");
    if (!$lock.length) {
        $lock = $(`
            <div id="session_expired_lock" style="position:fixed;inset:0;background:#ffffff;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;">
                <span class="material-icons" style="font-size:64px;color:#002663;margin-bottom:16px;">qr_code_scanner</span>
                <h2 style="font-size:22px;font-weight:800;color:#1e293b;margin:0 0 8px;">Session Expired</h2>
                <p style="font-size:15px;color:#64748b;max-width:320px;line-height:1.5;margin:0 0 24px;">For your security, table sessions automatically expire after a period of inactivity.</p>
                <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px 20px;font-size:14px;font-weight:600;color:#334155;">Please scan the QR code on your table to continue ordering.</div>
            </div>
        `);
        $("body").append($lock);
    } else {
        $lock.show();
    }
};

let inactivityTimer = null;
let warningCountdownInterval = null;
let warningSecondsRemaining = WARNING_DURATION;

function isUserInOrderSession() {
    return $("#menu_container").is(":visible") || $("#checkout").is(":visible") || $("#receipt_modal").is(":visible");
}

window.resetInactivityTracker = function () {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    if (window.isScanToOrderSession() || !isUserInOrderSession()) return;

    inactivityTimer = setTimeout(() => window.triggerTimeoutWarning(), INACTIVITY_THRESHOLD);
};

window.triggerTimeoutWarning = function () {
    if (window.isScanToOrderSession()) return;
    if (warningCountdownInterval) clearInterval(warningCountdownInterval);

    const currentLang = window.form?.data?.language || "en";
    warningSecondsRemaining = WARNING_DURATION;

    const titles = {
        zh: ["您还在火热点餐中吗？", "继续点餐", "返回首页"],
        ja: ["ご注文を続けますか？", "注文を続ける", "最初からやり直す"],
        en: ["Are you still there?", "Continue Ordering", "Start Over"],
        id: ["Apakah kamu masih di sana?", "Lanjutkan Pemesanan", "Mulai dari Awal"]
    };
    const [t, c, ok] = titles[currentLang] || titles.id;
    $("#reset_modal_title").text(t);
    $("#reset_cancel_text").text(c);
    $("#reset_confirm_text").text(ok);

    const updateWarningText = () => {
        const msgs = {
            zh: `由于系统长时间未收到操作指令，点餐系统将在 <b style="color:#dc2626; font-size:20px;">${warningSecondsRemaining}</b> 秒后自动返回首页。`,
            ja: `一定時間操作がなかったため、あと <b style="color:#dc2626; font-size:20px;">${warningSecondsRemaining}</b> 秒後に自動でトップページに戻ります。`,
            en: `Your session will automatically restart in <b style="color:#dc2626; font-size:20px;">${warningSecondsRemaining}</b> seconds due to inactivity.`,
            id: `Sesi Anda akan otomatis dimulai ulang dalam <b style="color:#dc2626; font-size:20px;">${warningSecondsRemaining}</b> detik karena tidak aktif.`
        };
        $("#reset_modal_message").html(msgs[currentLang] || msgs.id);
    };

    updateWarningText();
    $("#btn_reset_modal_cancel").show();
    $("#global_reset_modal").css("display", "flex").addClass("is-active");

    warningCountdownInterval = setInterval(() => {
        warningSecondsRemaining--;
        updateWarningText();
        if (warningSecondsRemaining <= 0) {
            clearInterval(warningCountdownInterval);
            window.confirmResetFlow();
        }
    }, 1000);
};

window.resetOrderFlow = function () {
    if (window.isScanToOrderSession()) return;
    if (warningCountdownInterval) clearInterval(warningCountdownInterval);
    if (inactivityTimer) clearTimeout(inactivityTimer);

    const currentLang = window.form?.data?.language || "en";
    const copy = {
        zh: ["取消订单？", "您确认要清空当前的购物车商品并返回首页吗？", "继续点餐", "确认取消"],
        ja: ["注文を取り消しますか？", "カートを空にして、最初の画面に戻ってもよろしいですか？", "注文を続ける", "取り消す"],
        en: ["Start Over?", "Are you sure you want to clear your current selection and start over?", "Continue Ordering", "Clear & Restart"],
        id: ["Mulai dari Awal?", "Apakah Anda yakin ingin menghapus pilihan Anda saat ini dan memulai dari awal?", "Lanjutkan Pemesanan", "Bersihkan dan Mulai Ulang"]
    };
    const [t, m, c, ok] = copy[currentLang] || copy.id;
    $("#reset_modal_title").text(t);
    $("#reset_modal_message").text(m);
    $("#reset_cancel_text").text(c);
    $("#reset_confirm_text").text(ok);

    $("#btn_reset_modal_cancel").show();
    $("#global_reset_modal").css("display", "flex").addClass("is-active");
};

window.cancelResetFlow = function () {
    if (warningCountdownInterval) clearInterval(warningCountdownInterval);
    $("#global_reset_modal").removeClass("is-active").css("display", "none");
    window.resetInactivityTracker();
};

window.confirmResetFlow = async function () {
    if (warningCountdownInterval) clearInterval(warningCountdownInterval);
    if (inactivityTimer) clearTimeout(inactivityTimer);
    $("#global_reset_modal, #selection_modal").removeClass("is-active").css("display", "none");
    $("#modal_content").empty();
    await window.resetKioskApplicationCache();
};

window.resetKioskApplicationCache = async function () {
    const isMobileSession = window.isScanToOrderSession();

    if (!isMobileSession) {
        if (window.form?.data) {
            window.form.data.tableNo = "";
            window.form.data.openBills = [];
        }
        $("#kiosk_table_input").val("");
    }

    const company = window.form?.data?.paymentDetails?.company?.[0] || {};
    const kioskAllowedTable = company.kioskAllowedTableNo === true || company.kioskAllowedTableNo === "true";

    if (!isMobileSession) {
        $("#badge_table_display").text(kioskAllowedTable ? "Select Table" : "");
    }

    window.closeModal();
    $("#global_reset_modal").removeClass("is-active").css("display", "none");
    $("#print_qr_container").remove();

    window.clearCartArray();
    if (window.sessionStorage && !isMobileSession) window.sessionStorage.clear();
    if (window.localStorage) {
        localStorage.removeItem("active_member_vouchers");
        localStorage.removeItem("current_invoice_totals");
        localStorage.removeItem("chatbot_shown");
    }

    window.location.hash = isMobileSession ? "#menu" : "";

    closePaymentQrModal();
    clearPaymentQrImage();

    $("#completed_screen, #menu_container, #checkout, #receipt_modal, #xendit_method_modal, #xendit_card_modal, .rewards-header")
        .attr("style", "display: none !important;");
    $("#xendit_method_modal, #xendit_card_modal").removeClass("is-open");

    window.xenditOnlineMethod = null;
    window._xenditPendingSubmit = false;
    window._orderSubmitting = false;
    window.pendingPaymentOrder = null;
    window.currentXenditQrString = "";
    window.currentXenditQrSecondsLeft = 0;
    clearXenditPaymentTimers();
    window.currentXenditCardPaymentLink = "";
    window.currentXenditCardDemoMode = null;

    window.applyPaymentMethodFlags();

    $(".gz-checkout-footer").attr("style", "display: none !important;");
    $("#cart_bar").removeClass("active").attr("style", "display: none !important");
    $("#completed_screen, #menu_container, #checkout, #receipt_modal, .rewards-header")
        .closest('[ref="component"]').attr("style", "display: none !important;");

    deactivateChatbotForLanding();

    const defaultLang = getDefaultLanguage();
    if (window.form?.data) window.form.data.language = defaultLang;

    renderLanguageButtons();
    renderLanguageModalRows();
    window.applyLanguageToPage(defaultLang);

    if (isMobileSession) {
        window.enterMenuOrderingView();
        if (window.form?.data?.tableNo) {
            await window.fetchTableOpenBills(window.form.data.tableNo);
        }
        return;
    }

    $("#landing_screen").attr("style", "display: flex !important;")
        .closest('[ref="component"]').attr("style", "display: block !important;");
    setLandingBackground(`${host}/assets/louis-hansel-restaurant.jpg`);
    window.scrollTo(0, 0);

    if (applyPendingUpdateIfIdle()) {
        return;
    }

    await window.refreshMenuData();

    setTimeout(() => {
        if ($("#landing_screen").is(":visible")) {
            sliderConfig.slides = [];
            initSlider();
            setupSwipeEvents();
        }
    }, 300);
};

window.triggerOrderCompletion = function () {
    $("#menu_container, .rewards-header, #checkout, #receipt_modal")
        .attr("style", "display: none !important;")
        .closest('[ref="component"]').attr("style", "display: none !important;");

    $("#cart_bar").removeClass("active").attr("style", "display: none !important");
    $("#completed_screen").attr("style", "display: flex !important;")
        .closest('[ref="component"]').attr("style", "display: block !important;");

    let timeRemaining = 10;
    $("#reset_countdown").text(timeRemaining);
    if (sessionTimer) clearInterval(sessionTimer);

    sessionTimer = setInterval(() => {
        timeRemaining--;
        $("#reset_countdown").text(timeRemaining);
        if (timeRemaining <= 0) {
            clearInterval(sessionTimer);
            window.resetKioskApplicationCache();
        }
    }, 1000);
};

// ============================================================
// 10. CUSTOM AI CHATBOT ENGINE
// ============================================================
let chatbotVisible = false;
let isProcessingMessage = false;
let chatSessionId = null;

function toggleCustomChatbot() {
    const container = document.getElementById("custom-chatbot-container");
    const toggleBtn = document.getElementById("chatbot-toggle-btn");
    if (!container) return;

    chatbotVisible = !chatbotVisible;
    if (chatbotVisible) {
        container.style.display = "flex";
        container.classList.add("active");
        if (toggleBtn) {
            toggleBtn.innerHTML = '<span class="material-icons">close</span>';
            toggleBtn.classList.add("active");
        }
        setTimeout(() => document.getElementById("custom-chat-input")?.focus(), 300);
    } else {
        container.style.display = "none";
        container.classList.remove("active");
        if (toggleBtn) {
            toggleBtn.innerHTML = '<span class="material-icons">chat</span>';
            toggleBtn.classList.remove("active");
        }
    }
}

function openCustomChatbot() {
    if (!chatbotVisible) toggleCustomChatbot();
}

function closeCustomChatbot() {
    if (chatbotVisible) {
        chatbotVisible = false;
        const container = document.getElementById("custom-chatbot-container");
        const toggleBtn = document.getElementById("chatbot-toggle-btn");
        if (container) {
            container.style.display = "none";
            container.classList.remove("active");
        }
        if (toggleBtn) {
            toggleBtn.innerHTML = '<span class="material-icons">chat</span>';
            toggleBtn.classList.remove("active");
        }
    }
}

function showChatbotToggle() {
    const toggleBtn = document.getElementById("chatbot-toggle-btn");
    if (!toggleBtn) return;
    Object.assign(toggleBtn.style, {
        display: "flex", position: "fixed", bottom: "30px", right: "30px", zIndex: "999999",
        width: "60px", height: "60px", borderRadius: "50%", border: "none",
        background: "var(--theme-primary, #002663)", color: "var(--theme-white, #ffffff)",
        cursor: "pointer", boxShadow: "0 4px 20px rgba(0, 0, 0, 0.3)",
        alignItems: "center", justifyContent: "center"
    });
    toggleBtn.innerHTML = '<span class="material-icons" style="font-size: 28px;">chat</span>';
    toggleBtn.classList.remove("active");
}

function activateChatbotForMenu() {
    const container = document.getElementById("custom-chatbot-container");
    if (container) {
        container.style.display = "none";
        container.classList.remove("active");
    }
    chatSessionId = null;

    if (window.isAiAssistantEnabled()) {
        showChatbotToggle();
    } else {
        const toggleBtn = document.getElementById("chatbot-toggle-btn");
        if (toggleBtn) toggleBtn.style.display = "none";
    }
}

function deactivateChatbotForLanding() {
    closeCustomChatbot();
    const toggleBtn = document.getElementById("chatbot-toggle-btn");
    if (toggleBtn) toggleBtn.style.display = "none";
    const container = document.getElementById("custom-chatbot-container");
    if (container) {
        container.style.display = "none";
        container.classList.remove("active");
    }
}

function renderMarkdown(text) {
    if (!text) return "";
    let html = text
        .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
        .replace(/\*(.*?)\*/g, "<em>$1</em>")
        .replace(/^### (.*?)$/gm, "<h4>$1</h4>")
        .replace(/^## (.*?)$/gm, "<h3>$1</h3>")
        .replace(/^# (.*?)$/gm, "<h2>$1</h2>");

    html = html.split(/\n\n/).map((p) => {
        if (!p.trim()) return "";
        if (p.trim().match(/^[\d]+\.\s/)) {
            const items = p.split(/\n/).map((item) =>
                item.trim().match(/^[\d]+\.\s/) ? `<li>${item.replace(/^[\d]+\.\s/, "")}</li>` : item
            );
            return `<ol>${items.join("")}</ol>`;
        }
        if (p.trim().match(/^[-*]\s/)) {
            const items = p.split(/\n/).map((item) =>
                item.trim().match(/^[-*]\s/) ? `<li>${item.replace(/^[-*]\s/, "")}</li>` : item
            );
            return `<ul>${items.join("")}</ul>`;
        }
        return `<p>${p}</p>`;
    }).join("");

    return html.replace(/\n/g, "<br>");
}

function scrollToBottom() {
    const messages = document.getElementById("custom-chat-messages");
    if (messages) setTimeout(() => { messages.scrollTop = messages.scrollHeight; }, 50);
}

function addMessageToChat(type, text) {
    const messages = document.getElementById("custom-chat-messages");
    if (!messages) return;
    const messageDiv = document.createElement("div");
    messageDiv.className = `custom-chat-message ${type}`;
    messageDiv.textContent = text;
    messages.appendChild(messageDiv);
    scrollToBottom();
}

async function sendCustomMessage() {
    const input = document.getElementById("custom-chat-input");
    const messages = document.getElementById("custom-chat-messages");
    const message = input.value.trim();
    if (!message || isProcessingMessage) return;

    input.value = "";
    isProcessingMessage = true;
    addMessageToChat("user", message);

    const thinkingId = "thinking-indicator-" + Date.now();
    const thinkingDiv = document.createElement("div");
    thinkingDiv.className = "custom-chat-message bot thinking";
    thinkingDiv.id = thinkingId;
    thinkingDiv.innerHTML = '🤔 Thinking<span class="thinking-dots"></span>';
    messages.appendChild(thinkingDiv);
    scrollToBottom();

    try {
        const response = await fetch(DIFY_API_URL + "/chat-messages", {
            method: "POST",
            headers: {
                Authorization: "Bearer " + DIFY_API_KEY,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                inputs: {
                    origin: form?.data?.origin || "https://dynamo.glozic.dev",
                    appName: form?.data?.paymentDetails?.appName || "reward"
                },
                query: message,
                response_mode: "streaming",
                user: "kiosk-user",
                conversation_id: chatSessionId || undefined
            })
        });

        document.getElementById(thinkingId)?.remove();

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            addMessageToChat("bot", "⚠️ " + (errorData.message || "Sorry, I encountered an error."));
            isProcessingMessage = false;
            return;
        }

        const botMessageDiv = document.createElement("div");
        botMessageDiv.className = "custom-chat-message bot";
        messages.appendChild(botMessageDiv);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullAnswer = "";
        let buffer = "";

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (const line of lines) {
                if (!line.startsWith("data: ")) continue;
                const data = line.slice(6).trim();
                if (data === "[DONE]") continue;

                try {
                    const parsed = JSON.parse(data);
                    if (parsed.event === "message" || parsed.event === "agent_message") {
                        const content = parsed.answer || parsed.content || "";
                        if (content) {
                            fullAnswer += content;
                            botMessageDiv.innerHTML = renderMarkdown(fullAnswer);
                            scrollToBottom();
                        }
                    } else if (parsed.event === "message_end") {
                        if (parsed.conversation_id) chatSessionId = parsed.conversation_id;
                        const cleanAnswer = fullAnswer.replace(/<<<MENU_IDS:.*?>>>/, "").trim();
                        botMessageDiv.innerHTML = renderMarkdown(cleanAnswer);
                    }
                } catch (e) {}
            }
        }

        if (!fullAnswer) botMessageDiv.innerHTML = "⚠️ Sorry, I could not process your request.";
        scrollToBottom();
    } catch (error) {
        document.getElementById(thinkingId)?.remove();
        addMessageToChat("bot", "⚠️ Sorry, I encountered a network error. Please try again.");
    }

    isProcessingMessage = false;
    scrollToBottom();
}

function resetChatbotSession() {
    chatSessionId = null;
    const messages = document.getElementById("custom-chat-messages");
    if (messages) {
        messages.innerHTML = '<div class="custom-chat-message bot">👋 Hello! How can I help you with your order today?</div>';
    }
    closeCustomChatbot();
}

window.toggleCustomChatbot = toggleCustomChatbot;
window.openCustomChatbot = openCustomChatbot;
window.closeCustomChatbot = closeCustomChatbot;
window.sendCustomMessage = sendCustomMessage;
window.resetChatbotSession = resetChatbotSession;
window.activateChatbotForMenu = activateChatbotForMenu;
window.deactivateChatbotForLanding = deactivateChatbotForLanding;
window.showChatbotToggle = showChatbotToggle;

// ============================================================
// 11. UNIFIED DOM READY MOUNT & DELEGATED EVENT BINDINGS
// ============================================================
function handleViewportChange() {
    const modal = document.getElementById("selection_modal");
    if (modal?.classList.contains("is-active")) {
        modal.style.removeProperty("display");
    }
}

if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", handleViewportChange);
    window.visualViewport.addEventListener("scroll", handleViewportChange);
}
window.addEventListener("orientationchange", () => setTimeout(handleViewportChange, 300));

$(document).ready(function () {
    if (!window.isScanToOrderSession() && window.location.hash) {
        history.replaceState(null, "", window.location.pathname);
    }

    // --- A. Hydrate Live or Offline Snapshot Data ---
    const hasLiveMenu = Array.isArray(window.form?.data?.menu) && window.form.data.menu.length > 0;

    if (hasLiveMenu) {
        window.originalCategories = window.form?.data?.categories ? JSON.parse(JSON.stringify(window.form.data.categories)) : [];
        window.originalVouchers = window.form?.data?.memberVouchers ? JSON.parse(JSON.stringify(window.form.data.memberVouchers)) : [];
        originalCategories = window.originalCategories;
        originalVouchers = window.originalVouchers;

        window.globalMenu = window.form.data.menu;
        window.globalVouchers = window.originalVouchers;
        window.globalCategories = window.originalCategories;

        window.persistMenuSnapshot();
    } else if (window.hydrateOfflineMenuSnapshot()) {
        console.log("📦 [Offline Boot] Hydrated menu & categories from snapshot.");
        window.rebuildMenuWithData(getDefaultLanguage());
    }

    appName = window.form?.data?.appDetails?.name || "reward";

    // --- B. Initialize Theme, Language, Socket & Observers ---
    window.applyThemeFromConfig();
    window.watchThemeChanges();
    setupSocket();
    renderLanguageButtons();
    renderLanguageModalRows();
    initMobileHeaderScrollObserver();
    window.applyPaymentMethodFlags();

    const defaultLang = getDefaultLanguage();
    if (window.form?.data) window.form.data.language = defaultLang;
    setActiveLanguageButton(defaultLang);
    window.updateTermsModalContext(defaultLang);

    // --- C. Set Initial Landing View Visibility ---
    $("#landing_screen").attr("style", "display: flex !important;")
        .closest('[ref="component"]').attr("style", "display: block !important;");
    setLandingBackground(`${host}/assets/louis-hansel-restaurant.jpg`);

    $("#menu_container, .rewards-header, #checkout, #receipt_modal, #completed_screen")
        .attr("style", "display: none !important;")
        .closest('[ref="component"]').attr("style", "display: none !important;");

    deactivateChatbotForLanding();
    window.rebindScrollSynchronization();

    setTimeout(() => { initSlider(); setupSwipeEvents(); }, 100);
    setTimeout(() => initSearch(), 500);

    // --- D. Staggered Menu Image Pre-Decoding ---
    setTimeout(() => {
        const menuItems = window.form?.data?.menu || window.globalMenu || [];
        let idx = 0;
        function decodeNextBatch() {
            const batchEnd = Math.min(idx + 3, menuItems.length);
            for (; idx < batchEnd; idx++) {
                const url = menuItems[idx]?.photo?.[0]?.url;
                if (url) {
                    const img = new Image();
                    img.decoding = "async";
                    img.src = url;
                }
            }
            if (idx < menuItems.length) setTimeout(decodeNextBatch, 120);
        }
        decodeNextBatch();
    }, 1000);

    // --- E. Mobile Session Validation & Open Tab Sync ---
    if (window.isScanToOrderSession()) {
        if (window.isCartStale()) {
            window.expireTableSession();
            return;
        }
        window.recordCartTouch();

        (async function initMobileTabSync() {
            let detectedTable = window.resolveCurrentTableNo();
            if (!detectedTable) {
                for (let i = 0; i < 10; i++) {
                    await new Promise((r) => setTimeout(r, 200));
                    detectedTable = window.resolveCurrentTableNo();
                    if (detectedTable) break;
                }
            }
            if (detectedTable) {
                if (window.form?.data) window.form.data.tableNo = detectedTable;
                window.bindTableSocketTopic(detectedTable);
                await window.fetchTableOpenBills(detectedTable);
            }
        })();
    }

    window.updateHeaderOpenTabBadge();

    // --- F. Background Offline Queue Sync Worker, Root Guard & Auto-Update Loop ---
    function keepKioskRootVisible() {
        if (!window.isKioskDevice()) return;

        const rootEl = document.getElementById("root");
        if (rootEl && rootEl.style.display === "none") {
            rootEl.style.removeProperty("display");
        }

        document.querySelectorAll("body > div:not(#root), div, section").forEach((el) => {
            if (
                el.id !== "root" &&
                el.id !== "session_expired_lock" &&
                el.textContent &&
                (
                    el.textContent.includes("LOOKS LIKE YOU ARE OFFLINE") ||
                    (!navigator.onLine && el.textContent.includes("Site Is Under Maintenance"))
                )
            ) {
                el.style.setProperty("display", "none", "important");
                el.style.setProperty("pointer-events", "none", "important");
            }
        });
    }

    const rootEl = document.getElementById("root");
    if (rootEl) {
        new MutationObserver(() => {
            if (window.isKioskDevice() && rootEl.style.display === "none") {
                keepKioskRootVisible();
            }
        }).observe(rootEl, { attributes: true, attributeFilter: ["style"] });
    }

    new MutationObserver(() => {
        if (!navigator.onLine && window.isKioskDevice()) {
            keepKioskRootVisible();
            renderOfflineKioskFallback();
        }
    }).observe(document.body, { childList: true });

    window.addEventListener("online", () => {
        keepKioskRootVisible();
        window.applyPaymentMethodFlags();
        window.syncOfflineQueue();
    });

    window.addEventListener("offline", () => {
        window.applyPaymentMethodFlags();
        keepKioskRootVisible();
        guardOfflineKioskNavigation();
        setTimeout(() => {
            keepKioskRootVisible();
            guardOfflineKioskNavigation();
        }, 150);
    });

    if (!navigator.onLine) {
        keepKioskRootVisible();
        guardOfflineKioskNavigation();
        setTimeout(guardOfflineKioskNavigation, 300);
        setTimeout(guardOfflineKioskNavigation, 1200);
    }

    setTimeout(() => window.syncOfflineQueue(), 3000);
    setInterval(() => window.syncOfflineQueue(), 20000);
    setInterval(() => applyPendingUpdateIfIdle(), AUTO_UPDATE_CHECK_MS);

    // --- G. All Delegated Global Event Listeners (Single Mount) ---
    $(".gz-btn-place-order").removeAttr("onclick");
    
    let isModeTransitioning = false;
    let modeTouchStartY = 0;

    $(document)
        .off("touchstart mousedown", ".gz-btn-mode")
        .on("touchstart mousedown", ".gz-btn-mode", function (e) {
            const touch = e.originalEvent?.touches?.[0] || e;
            modeTouchStartY = touch.clientY || 0;
            $(this).addClass("is-pressed");
        })
        .off("touchend touchcancel click", ".gz-btn-mode")
        .on("touchend touchcancel click", ".gz-btn-mode", function (e) {
            const $btn = $(this).closest(".gz-btn-mode");
            $btn.removeClass("is-pressed");

            if (e.type === "touchcancel") return;
            if (e.type === "touchend") {
                const touch = e.originalEvent?.changedTouches?.[0];
                if (touch && Math.abs((touch.clientY || 0) - modeTouchStartY) > 30) return;
            }

            e.preventDefault();
            e.stopPropagation();

            if (isModeTransitioning) return;
            isModeTransitioning = true;
            orderMode = $btn.attr("data-mode") || "dine_in";

            const isKiosk = !window.isScanToOrderSession();
            const company = window.form?.data?.paymentDetails?.company?.[0] || {};
            const kioskAllowedTable = company.kioskAllowedTableNo === true || company.kioskAllowedTableNo === "true";

            requestAnimationFrame(() => {
                stopSlider();
                if (orderMode === "dine_in" && isKiosk && kioskAllowedTable) {
                    window.openKioskTableModal(() => window.enterMenuOrderingView());
                } else {
                    window.enterMenuOrderingView();
                }
                setTimeout(() => { isModeTransitioning = false; }, 500);
            });
        })
        .off("click", ".gz-lang-selector")
        .on("click", ".gz-lang-selector", function (e) {
            e.preventDefault();
            window.applyLanguageToPage($(this).attr("data-lang") || getDefaultLanguage());
        })
        .off("click", "#gz_trigger_terms")
        .on("click", "#gz_trigger_terms", function (e) {
            e.preventDefault();
            window.updateTermsModalContext(window.form?.data?.language || getDefaultLanguage());
            $("#gz_terms_modal").css("display", "flex");
        })
        .off("click", "#gz_close_terms_x, #gz_close_terms_btn")
        .on("click", "#gz_close_terms_x, #gz_close_terms_btn", function (e) {
            e.preventDefault();
            $("#gz_terms_modal").css("display", "none");
        })
        .off("click", "#gz_terms_modal")
        .on("click", "#gz_terms_modal", function (e) {
            if (e.target === this) $("#gz_terms_modal").css("display", "none");
        })
        .off("click", ".gz-btn-add")
        .on("click", ".gz-btn-add", function (e) {
            e.preventDefault();
            e.stopPropagation();
            const buttonTarget = $(this).closest(".gz-btn-add");
            if (buttonTarget.hasClass("disabled") || buttonTarget.prop("disabled")) return;

            buttonTarget.css("transform", "scale(0.95)");
            setTimeout(() => buttonTarget.css("transform", ""), 120);

            const itemId = String(buttonTarget.attr("data-id") || buttonTarget.data("id") || "").trim();
            const menuPool = window.globalMenu?.length > 0 ? window.globalMenu : window.form?.data?.menu || [];
            const item = menuPool.find((m) => String(m._id || m.id) === itemId);

            if (item) {
                requestAnimationFrame(() => window.openSelectionModal(item));
            }
        })
        .off("click", "#selection_modal .gz-btn-back, #global_language_modal .gz-btn-back")
        .on("click", "#selection_modal .gz-btn-back, #global_language_modal .gz-btn-back", function (e) {
            e.preventDefault();
            e.stopPropagation();
            if ($(this).closest("#selection_modal").length > 0) window.closeModal();
            else window.closeLanguageModal();
        })
        .off("click", "#cart_bar, .gz-btn-checkout")
        .on("click", "#cart_bar, .gz-btn-checkout", function (e) {
            e.preventDefault();
            if (window.cart?.length > 0) window.openCheckout();
            else alert("Your cart is empty!");
        })
        .off("click", "#btn_checkout_back, #btn_checkout_back_nav, .gz-checkout-header-back, .gz-btn-back-checkout")
        .on("click", "#btn_checkout_back, #btn_checkout_back_nav, .gz-checkout-header-back, .gz-btn-back-checkout", function (e) {
            e.preventDefault();
            e.stopPropagation();
            window.returnToMenu();
        })
        .off("click", "#checkout")
        .on("click", "#checkout", function (e) {
            if (e.target === this && window.innerWidth > 768) window.returnToMenu();
        })
        .off("click", ".remove-cart-item-btn")
        .on("click", ".remove-cart-item-btn", function (e) {
            e.preventDefault();
            const targetIdx = parseInt($(this).attr("data-index"), 10);
            if (!isNaN(targetIdx) && window.cart) {
                window.cart.splice(targetIdx, 1);
                try {
                    sessionStorage.setItem("gz_active_cart", JSON.stringify(window.cart));
                } catch (err) {}
                buildCheckoutSummary();
                window.calculateTotals();
                window.updateCartUI();
                if (!window.cart.length) window.returnToMenu();
            }
            window.recordCartTouch();
        })
        .off("change", ".use-voucher-chk")
        .on("change", ".use-voucher-chk", function () {
            const i = $(this).data("index");
            const checked = $(this).is(":checked");
            window.cart[i].isVoucherApplied = checked;
            const baselinePrice = parseFloat(window.cart[i].actualPrice) || parseFloat(window.cart[i].price) || 0;
            $(`#price_row_${i}`).html(checked ? `<strike>$${baselinePrice.toFixed(2)}</strike> $0.00` : `$${baselinePrice.toFixed(2)}`);
            window.calculateTotals();
        })
        .off("click", ".gz-pay-card.disabled, .gz-pay-card:has(input:disabled)")
        .on("click", ".gz-pay-card.disabled, .gz-pay-card:has(input:disabled)", function (e) {
            e.preventDefault();
            e.stopPropagation();
            return false;
        })
        .off("change", 'input[name="gz_payment_choice"]')
        .on("change", 'input[name="gz_payment_choice"]', function (e) {
            if ($(this).is(":disabled") || $(this).closest(".gz-pay-card").hasClass("disabled")) {
                e.preventDefault();
                return false;
            }
            const selectedMethod = $(this).val();
            const isEdc = selectedMethod === "EDC_CARD" || selectedMethod === "EDC_QR";

            $(".gz-pay-card").not(".disabled").css("border-color", "#e2e8f0").removeClass("active");
            $(".gz-pay-card").not(".disabled").find(".material-icons").css("color", "#64748b");

            const activeCard = $(this).closest(".gz-pay-card");
            activeCard.css("border-color", "#002663").addClass("active");
            activeCard.find(".material-icons").css("color", "#002663");

            const xenditMethod = activeCard.attr("data-xendit-method");
            if (!isEdc && xenditMethod && isXenditGateway()) {
                window.xenditOnlineMethod = xenditMethod;
            } else {
                window.xenditOnlineMethod = null;
                window._xenditPendingSubmit = false;
                window.closeXenditMethodModal();
            }

            updateXenditMethodHint();
            window.calculateTotals();
        })
        .off("change", 'input[name="gateway_type"]')
        .on("change", 'input[name="gateway_type"]', function () {
            $(".gateway-card").removeClass("active");
            $(this).closest(".gateway-card").addClass("active");
        })
        .off("click", ".gz-btn-place-order, #btn_place_order")
        .on("click", ".gz-btn-place-order", function (e) {
            e.preventDefault();
            e.stopPropagation();
        
            const $btn = $(".gz-btn-place-order");
            if (window._orderSubmitting || $btn.prop("disabled")) return;
        
            $btn.prop("disabled", true).addClass("disabled");
            window.processOrder();
        })
        .off("click", ".gz-xendit-option")
        .on("click", ".gz-xendit-option", function () {
            window.selectXenditOnlineMethod($(this).attr("data-xendit-method"));
        })
        .off("click", "#btn_close_xendit_method")
        .on("click", "#btn_close_xendit_method", function () {
            window._xenditPendingSubmit = false;
            window.closeXenditMethodModal();
        })
        .off("click", "#xendit_method_modal")
        .on("click", "#xendit_method_modal", function (e) {
            if (e.target === this) {
                window._xenditPendingSubmit = false;
                window.closeXenditMethodModal();
            }
        })
        .off("click", "#btn_xendit_card_paid")
        .on("click", "#btn_xendit_card_paid", () => window.completeXenditUatPayment("paid"))
        .off("click", "#btn_xendit_card_failed")
        .on("click", "#btn_xendit_card_failed", () => window.completeXenditUatPayment("failed"))
        .off("click", "#btn_xendit_card_cancel, #btn_payment_qr_cancel")
        .on("click", "#btn_xendit_card_cancel, #btn_payment_qr_cancel", () => returnToCheckoutFromXendit())
        .off("click", "#btn_copy_midtrans_qr_url")
        .on("click", "#btn_copy_midtrans_qr_url", function () {
            const url = $("#midtrans_qr_url_input").val();
            const $btn = $(this);
            const onCopied = () => {
                $btn.text("Copied!");
                setTimeout(() => $btn.text("Copy"), 2000);
            };
            if (navigator.clipboard?.writeText) {
                navigator.clipboard.writeText(url).then(onCopied).catch(() => {
                    $("#midtrans_qr_url_input").trigger("select");
                    document.execCommand("copy");
                    onCopied();
                });
            } else {
                $("#midtrans_qr_url_input").trigger("select");
                document.execCommand("copy");
                onCopied();
            }
        })
        .off("click", "#btn_mark_paid")
        .on("click", "#btn_mark_paid", () => {
            if (window.currentPaymentGateway === "midtrans") window.open("https://simulator.sandbox.midtrans.com/v2/qris/index", "_blank");
            else if (window.currentPaymentGateway === "xendit") window.completeXenditUatPayment("paid");
            else window.updateOmisePayment("paid");
        })
        .off("click", "#btn_mark_failed")
        .on("click", "#btn_mark_failed", () => {
            if (window.currentPaymentGateway === "midtrans") window.cancelMidtransPayment();
            else if (window.currentPaymentGateway === "xendit") window.completeXenditUatPayment("failed");
            else window.updateOmisePayment("failed");
        })
        .off("click", "#btn_edc_cancel")
        .on("click", "#btn_edc_cancel", () => {
            try { window.getEdcBridge()?.cancelEdcPayment?.(); } catch (e) {}
            window.onEdcPaymentResult({ success: false, message: "Payment cancelled by user" });
        })
        .off("click", "#btn_hardware_print_receipt")
        .on("click", "#btn_hardware_print_receipt", function (e) {
            e.preventDefault();
            const $btn = $(this);
            if ($btn.hasClass("is-printing")) return;
            $btn.addClass("is-printing").prop("disabled", true);

            const $label = $btn.find("span:last");
            const originalText = $label.text();
            $label.text("Preparing Receipt...");

            setTimeout(() => {
                try {
                    printHardwareReceipt({
                        onReady: () => {
                            $btn.removeClass("is-printing").prop("disabled", false);
                            $label.text(originalText);
                        }
                    });
                } catch (err) {
                    $btn.removeClass("is-printing").prop("disabled", false);
                    $label.text(originalText);
                }
            }, 30);
        })
        .off("click", "#btn_receipt_payment")
        .on("click", "#btn_receipt_payment", (e) => {
            e.preventDefault();
            alert("Redirecting to payment for Order: " + $("#receipt_order_no").text());
        })
        .off("click", "#btn_close_receipt_x, #btn_receipt_back")
        .on("click", "#btn_close_receipt_x, #btn_receipt_back", async function (e) {
            e.preventDefault();
            e.stopPropagation();

            if (sessionTimer) clearInterval(sessionTimer);

            if (window.isScanToOrderSession()) {
                $("#receipt_modal").removeClass("is-open").attr("style", "display: none !important;")
                    .closest('[ref="component"]').attr("style", "display: none !important;");
                window.returnToMenu();

                const currentTbl = window.resolveCurrentTableNo();
                if (currentTbl) await window.fetchTableOpenBills(currentTbl);
                window.updateHeaderOpenTabBadge();
                return;
            }

            window.clearCartArray();
            $("#print_qr_container").remove();

            $("#receipt_modal, #checkout, #menu_container, .rewards-header, .gz-checkout-footer, #cart_bar")
                .attr("style", "display: none !important;")
                .removeClass("active is-open");

            $("#landing_screen")
                .attr("style", "display: flex !important; z-index: 99999 !important;")
                .closest('[ref="component"]').attr("style", "display: block !important;");
            setLandingBackground(`${host}/assets/louis-hansel-restaurant.jpg`);

            window.scrollTo(0, 0);

            if (window.history?.replaceState) {
                window.history.replaceState(null, "", window.location.pathname);
            }

            if (applyPendingUpdateIfIdle()) {
                return;
            }

            if (navigator.onLine) {
                setTimeout(() => {
                    if ($("#landing_screen").is(":visible")) {
                        sliderConfig.slides = [];
                        initSlider();
                        setupSwipeEvents();
                    }
                }, 200);
            } else {
                setTimeout(() => {
                    $("#landing_screen")
                        .attr("style", "display: flex !important; z-index: 99999 !important;")
                        .closest('[ref="component"]').attr("style", "display: block !important;");
                    setLandingBackground(`${host}/assets/louis-hansel-restaurant.jpg`);
                }, 400);
            }
        })
        .off("click", "#btn_manual_restart")
        .on("click", "#btn_manual_restart", (e) => {
            e.preventDefault();
            if (sessionTimer) clearInterval(sessionTimer);
            window.resetKioskApplicationCache();
        })
        .off("click", "#chatbot-toggle-btn")
        .on("click", "#chatbot-toggle-btn", (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleCustomChatbot();
        })
        .off("click", ".custom-chatbot-close")
        .on("click", ".custom-chatbot-close", (e) => {
            e.preventDefault();
            e.stopPropagation();
            closeCustomChatbot();
        });

    let lastActivityLogged = 0;
    $(document).off("click.inactivity keydown.inactivity touchstart.inactivity")
        .on("click.inactivity keydown.inactivity touchstart.inactivity", () => {
            if (window.isScanToOrderSession()) return;
            const now = Date.now();
            if (now - lastActivityLogged > 500) {
                lastActivityLogged = now;
                window.resetInactivityTracker();
            }
        });

    $(window).off("hashchange.kiosk").on("hashchange.kiosk", () => {
        const hash = window.location.hash;
        if (hash === "#checkout" || hash === "#menu" || hash === "checkout") {
            return;
        }

        if (!navigator.onLine) {
            guardOfflineKioskNavigation();
        }
        if (!window.isScanToOrderSession()) {
            window.resetInactivityTracker();
        }
    });

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && window.isScanToOrderSession() && window.isCartStale()) {
            window.expireTableSession();
        }
    });
});
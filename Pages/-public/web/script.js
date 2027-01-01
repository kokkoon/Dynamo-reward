// Global variables
var form = window.form || { data: {} };
// Ensure data exists
if (!form.data) form.data = {};

// Check if user is logged in
function isUserLoggedIn() {
    return form.data.user && form.data.user.status === true;
}

// Toggle section function
window.toggleSection = function(sectionId, element) {
    var content = document.getElementById(sectionId);
    if (!content) return;
    
    var isExpanded = content.classList.contains('expanded');

    if (isExpanded) {
        content.classList.remove('expanded');
        if (element) element.classList.remove('active');
    } else {
        content.classList.add('expanded');
        if (element) element.classList.add('active');
    }
};

// Purchase Voucher function
window.purchaseVoucher = function(campaignId) {
    // Check if user is logged in
    if (!isUserLoggedIn()) {
        alert('Please login to purchase vouchers');
        return;
    }
    
    if (!form.data.vouchers) {
        console.warn('No vouchers data available');
        return;
    }
    
    var campaign = form.data.vouchers.find(function(v) { 
        return v._id === campaignId; 
    });
    if (!campaign) {
        console.warn('Campaign not found:', campaignId);
        return;
    }

    var basePrice = parseFloat(campaign.price) || 0;
    var serviceCharge = basePrice * 0.10;
    var gst = (basePrice + serviceCharge) * 0.09;
    var grandTotal = basePrice + serviceCharge + gst;

    var displayName = document.getElementById('v_display_name');
    var displayDesc = document.getElementById('v_display_desc');
    var billBase = document.getElementById('v_bill_base');
    var billService = document.getElementById('v_bill_service');
    var billTax = document.getElementById('v_bill_tax');
    var billTotal = document.getElementById('v_bill_total');

    if (displayName) displayName.textContent = campaign.name;
    if (displayDesc) displayDesc.textContent = campaign.description;
    if (billBase) billBase.textContent = '$' + basePrice.toFixed(2);
    if (billService) billService.textContent = '$' + serviceCharge.toFixed(2);
    if (billTax) billTax.textContent = '$' + gst.toFixed(2);
    if (billTotal) billTotal.textContent = '$' + grandTotal.toFixed(2);

    var payBtn = document.getElementById('btn_v_pay');
    if (payBtn) {
        payBtn.onclick = function() {
            initiateVoucherPayment(campaignId, grandTotal);
        };
    }

    var modal = document.getElementById('voucher_modal');
    if (modal) {
        modal.style.display = 'flex';
        modal.style.setProperty('display', 'flex', 'important');
    }
};

// Close Voucher Modal
window.closeVoucherModal = function() {
    var modal = document.getElementById('voucher_modal');
    if (modal) {
        modal.style.display = 'none';
        modal.style.setProperty('display', 'none', 'important');
    }
};

// Initiate Voucher Payment
window.initiateVoucherPayment = function(campaignId, amount) {
    console.log('Processing payment for ' + campaignId + ' of $' + amount.toFixed(2));
    
    var modalBody = document.getElementById('v_modal_body');
    if (modalBody) {
        modalBody.innerHTML = '<div style="text-align:center; padding: 40px 0;">' +
            '<span class="material-icons" style="font-size:60px; color:#4CAF50;">check_circle</span>' +
            '<h2 style="color:#4CAF50;">Paid Successfully</h2>' +
            '<p>Your voucher pack has been added to your wallet.</p>' +
            '<button class="otp-btn" onclick="location.reload()">Back to Wallet</button>' +
            '</div>';
    }
    
    var footer = document.querySelector('.modal-footer');
    if (footer) footer.style.display = 'none';
};

// MAIN NAVIGATION FUNCTION
function navigate() {
    // Get the current hash or default to #home
    var fullHash = window.location.hash || '#home';
    var pageId = fullHash.split(/[?\/]/)[0];
    
    // Ensure pageId starts with #
    if (!pageId.startsWith('#')) pageId = '#' + pageId;
    
    // Check if user is logged in
    var isLoggedIn = isUserLoggedIn();
    
    // If user is not logged in, only allow home page
    if (!isLoggedIn && pageId !== '#home') {
        console.log('User not logged in, redirecting to home');
        pageId = '#home';
        if (window.location.hash !== '#home') {
            window.location.hash = '#home';
        }
    }
    
    console.log('Navigating to pageId:', pageId);
    console.log('User logged in:', isLoggedIn);
    
    // Get all page sections
    var pages = document.querySelectorAll('.page-section');
    
    // Hide all pages first
    pages.forEach(function(page) {
        page.classList.remove('active-page');
        page.style.setProperty('display', 'none', 'important');
        page.style.setProperty('height', '0', 'important');
        page.style.setProperty('overflow', 'hidden', 'important');
        page.style.setProperty('visibility', 'hidden', 'important');
    });
    
    // Show the target page
    var targetId = pageId.replace('#', '');
    var target = document.getElementById(targetId);
    
    if (target) {
        target.classList.add('active-page');
        target.style.setProperty('display', 'block', 'important');
        target.style.setProperty('height', 'auto', 'important');
        target.style.setProperty('overflow', 'visible', 'important');
        target.style.setProperty('visibility', 'visible', 'important');
        console.log('Showing page:', pageId);
    } else {
        console.warn('Page not found:', pageId);
        var home = document.getElementById('home');
        if (home) {
            home.classList.add('active-page');
            home.style.setProperty('display', 'block', 'important');
            home.style.setProperty('height', 'auto', 'important');
            home.style.setProperty('overflow', 'visible', 'important');
            home.style.setProperty('visibility', 'visible', 'important');
            console.log('Showing fallback home page');
        }
    }
    
    // Update nav items - ACTIVE STATE
    var navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(function(item) {
        item.classList.remove('active');
        var href = item.getAttribute('href');
        if (href && href === pageId) {
            item.classList.add('active');
        }
    });
    
    // Show/hide bottom navigation and login button based on login status
    updateUIForLoginStatus();
    
    window.scrollTo(0, 0);
}

// Update UI based on login status
function updateUIForLoginStatus() {
    var isLoggedIn = isUserLoggedIn();
    var bottomNav = document.querySelector('.ahg-bottom-nav');
    var loginBtn = document.querySelector('.login-btn-outline');
    
    // Show/hide bottom navigation
    if (bottomNav) {
        if (isLoggedIn) {
            bottomNav.style.setProperty('display', 'flex', 'important');
            bottomNav.style.setProperty('visibility', 'visible', 'important');
        } else {
            bottomNav.style.setProperty('display', 'none', 'important');
            bottomNav.style.setProperty('visibility', 'hidden', 'important');
        }
    }
    
    // Show/hide login button in hero
    if (loginBtn) {
        if (isLoggedIn) {
            loginBtn.style.setProperty('display', 'none', 'important');
        } else {
            loginBtn.style.setProperty('display', 'inline-block', 'important');
        }
    }
}

// Handle nav item clicks
function handleNavClick(e) {
    e.preventDefault();
    e.stopPropagation();
    var href = this.getAttribute('href');
    if (href) {
        // If user is not logged in and trying to access anything other than home
        if (!isUserLoggedIn() && href !== '#home') {
            console.log('Login required');
            return;
        }
        console.log('Nav item clicked:', href);
        window.location.hash = href;
        navigate();
    }
}

// Handle hash changes
function handleHashChange(e) {
    console.log('Hash changed to:', window.location.hash);
    navigate();
}

// About Carousel scroll handler
function setupCarousel() {
    var track = document.getElementById('aboutCarousel');
    if (!track) {
        console.warn('Carousel track not found');
        return;
    }
    
    var cards = track.querySelectorAll('.about-card');
    if (cards.length === 0) {
        console.warn('No carousel cards found');
        return;
    }
    
    console.log('Setting up carousel with ' + cards.length + ' cards');
    
    function handleScroll() {
        var trackCenter = track.scrollLeft + (track.offsetWidth / 2);
        
        cards.forEach(function(card) {
            var cardCenter = card.offsetLeft + (card.offsetWidth / 2);
            var distance = Math.abs(trackCenter - cardCenter);
            
            if (distance < card.offsetWidth / 2) {
                card.classList.add('is-active');
            } else {
                card.classList.remove('is-active');
            }
        });
        
        if (track.scrollLeft === 0) {
            track.scrollLeft = track.scrollWidth - (2 * cards[0].offsetWidth);
        } else if (track.scrollLeft + track.offsetWidth >= track.scrollWidth) {
            track.scrollLeft = cards[0].offsetWidth;
        }
    }
    
    track.addEventListener('scroll', handleScroll);
    
    setTimeout(function() {
        if (cards.length > 1) {
            var targetCard = cards[1];
            var scrollPosition = targetCard.offsetLeft - (track.offsetWidth - targetCard.offsetWidth) / 2;
            track.scrollLeft = scrollPosition;
            handleScroll();
        } else if (cards.length === 1) {
            cards[0].classList.add('is-active');
        }
    }, 100);
}

// Initialize everything
function init() {
    console.log('Initializing navigation...');
    
    // Set up hash change listener
    window.removeEventListener('hashchange', handleHashChange);
    window.addEventListener('hashchange', handleHashChange);
    
    // Set up nav item click listeners
    var navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(function(item) {
        item.removeEventListener('click', handleNavClick);
        item.addEventListener('click', handleNavClick);
    });
    
    // Initial navigation
    setTimeout(function() {
        navigate();
        console.log('Initial navigation complete');
    }, 50);
    
    // Setup carousel
    setTimeout(function() {
        setupCarousel();
        console.log('Carousel setup complete');
    }, 200);
    
    // Hero button click handlers
    var heroBtn = document.querySelector('.hero-btn');
    if (heroBtn) {
        heroBtn.addEventListener('click', function() {
            var host = form.data.host || '';
            window.location = host + '/page/public/menu-kiosk/mobile';
        });
    }
    
    var loginBtn = document.querySelector('.login-btn-outline');
    if (loginBtn) {
        loginBtn.addEventListener('click', function() {
            var host = form.data.host || '';
            window.location = host + '/page/public/login?url=' + encodeURIComponent(window.location.href);
        });
    }
    
    // Close modal button
    var closeModalBtn = document.getElementById('closeModalBtn');
    if (closeModalBtn) {
        closeModalBtn.addEventListener('click', function() {
            window.closeVoucherModal();
        });
    }
    
    // Get voucher buttons (delegated)
    document.addEventListener('click', function(e) {
        var target = e.target.closest('.btn-get-voucher');
        if (target) {
            e.preventDefault();
            var campaignId = target.getAttribute('data-id');
            if (campaignId) {
                console.log("Voucher 'GET' clicked for ID:", campaignId);
                window.purchaseVoucher(campaignId);
            }
        }
    });
    
    // Logout button
    var logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', function() {
            localStorage.clear();
            var host = form.data.host || '';
            window.location.href = host + '/page/public/web';
        });
    }
    
    console.log('Initialization complete');
}

// Run initialization
if (document.readyState === 'complete' || document.readyState === 'interactive') {
    init();
} else {
    document.addEventListener('DOMContentLoaded', init);
}

// Expose navigate globally for debugging
window.navigate = navigate;
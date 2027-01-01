        (function() {
            'use strict';
            
            // ============================================================
            // CONFIGURATION
            // ============================================================
            const SLIDER_INTERVAL = 4000;
            const POS_STORAGE_KEY = 'pos_cart_data';
            const POS_PAYMENT_KEY = 'pos_payment_data';
            const POS_STATUS_KEY = 'pos_status_data';
            
            // ============================================================
            // SLIDER ENGINE
            // ============================================================
            const sliderConfig = {
                slides: [],
                currentIndex: 0,
                timer: null,
                isPaused: false
            };
            
            const defaultSlides = form.data.slides?.map(x => x.sliderBackground[0]?.url) || [];
            
            function initSlider(slideUrls) {
                const container = document.getElementById('sliderContainer');
                const dotsContainer = document.getElementById('sliderDots');
                
                if (!container) return;
                
                container.innerHTML = '';
                dotsContainer.innerHTML = '';
                sliderConfig.slides = [];
                sliderConfig.currentIndex = 0;
                
                const overlay = document.createElement('div');
                overlay.className = 'gz-slider-overlay';
                container.appendChild(overlay);
                
                const images = slideUrls && slideUrls.length > 0 ? slideUrls : defaultSlides;
                
                images.forEach((imageUrl, index) => {
                    const slide = document.createElement('div');
                    slide.className = 'gz-slider-slide' + (index === 0 ? ' active' : '');
                    slide.style.backgroundImage = 'url(' + imageUrl + ')';
                    slide.dataset.index = index;
                    container.appendChild(slide);
                    sliderConfig.slides.push(slide);
                    
                    const dot = document.createElement('button');
                    dot.className = 'gz-slider-dot' + (index === 0 ? ' active' : '');
                    dot.dataset.index = index;
                    dot.setAttribute('aria-label', 'Slide ' + (index + 1));
                    dot.addEventListener('click', function() {
                        goToSlide(parseInt(this.dataset.index));
                    });
                    dotsContainer.appendChild(dot);
                });
                
                startSlider();
                setupSwipeEvents();
            }
            
            function goToSlide(index) {
                const slides = sliderConfig.slides;
                const dots = document.querySelectorAll('.gz-slider-dot');
                
                if (!slides.length || index === sliderConfig.currentIndex) return;
                
                if (slides[sliderConfig.currentIndex]) {
                    slides[sliderConfig.currentIndex].classList.remove('active');
                }
                if (dots[sliderConfig.currentIndex]) {
                    dots[sliderConfig.currentIndex].classList.remove('active');
                }
                
                sliderConfig.currentIndex = index;
                
                if (slides[index]) {
                    slides[index].classList.add('active');
                }
                if (dots[index]) {
                    dots[index].classList.add('active');
                }
            }
            
            function nextSlide() {
                const totalSlides = sliderConfig.slides.length;
                if (totalSlides === 0) return;
                const nextIndex = (sliderConfig.currentIndex + 1) % totalSlides;
                goToSlide(nextIndex);
            }
            
            function prevSlide() {
                const totalSlides = sliderConfig.slides.length;
                if (totalSlides === 0) return;
                const prevIndex = (sliderConfig.currentIndex - 1 + totalSlides) % totalSlides;
                goToSlide(prevIndex);
            }
            
            function startSlider() {
                if (sliderConfig.timer) clearInterval(sliderConfig.timer);
                if (sliderConfig.slides.length <= 1) return;
                sliderConfig.timer = setInterval(() => {
                    if (!sliderConfig.isPaused) nextSlide();
                }, SLIDER_INTERVAL);
            }
            
            function stopSlider() {
                if (sliderConfig.timer) {
                    clearInterval(sliderConfig.timer);
                    sliderConfig.timer = null;
                }
            }
            
            function pauseSlider() { sliderConfig.isPaused = true; }
            function resumeSlider() { sliderConfig.isPaused = false; }
            
            function setupSwipeEvents() {
                const container = document.getElementById('sliderContainer');
                if (!container) return;
                
                let touchStartX = 0;
                let touchEndX = 0;
                
                container.addEventListener('touchstart', function(e) {
                    touchStartX = e.changedTouches[0].screenX;
                    pauseSlider();
                }, { passive: true });
                
                container.addEventListener('touchend', function(e) {
                    touchEndX = e.changedTouches[0].screenX;
                    const diff = touchStartX - touchEndX;
                    if (Math.abs(diff) > 50) {
                        if (diff > 0) nextSlide();
                        else prevSlide();
                    }
                    setTimeout(resumeSlider, 3000);
                }, { passive: true });
            }
            
            // ============================================================
            // CUSTOMER DISPLAY STATE
            // ============================================================
            let cartData = {
                cart: [],
                tableNumber: 'SGK01',
                orderNumber: 0,
                subtotal: 0,
                serviceCharge: 0,
                tax: 0,
                grandTotal: 0
            };
            
            let paymentData = {
                status: 'idle',
                method: null,
                qrCode: null,
                amount: 0,
                orderRef: null
            };
            
            let isDrawerOpen = false;
            
            // ============================================================
            // DRAWER CONTROLS
            // ============================================================
            function openDrawer() {
                const drawer = document.getElementById('cartDrawer');
                const overlay = document.getElementById('drawerOverlay');
                if (!drawer) return;
                drawer.classList.add('active');
                overlay.classList.add('active');
                isDrawerOpen = true;
            }
            
            function closeDrawer() {
                const drawer = document.getElementById('cartDrawer');
                const overlay = document.getElementById('drawerOverlay');
                if (!drawer) return;
                drawer.classList.remove('active');
                overlay.classList.remove('active');
                isDrawerOpen = false;
            }
            
            function toggleDrawer() {
                if (isDrawerOpen) {
                    closeDrawer();
                } else {
                    openDrawer();
                }
            }
            
            // ============================================================
            // LOAD DATA FROM localStorage
            // ============================================================
            function loadCartFromStorage() {
                try {
                    const stored = localStorage.getItem(POS_STORAGE_KEY);
                    if (stored) {
                        const parsed = JSON.parse(stored);
                        cartData = parsed;
                        return true;
                    }
                } catch (e) {}
                return false;
            }
            
            function loadPaymentFromStorage() {
                try {
                    const stored = localStorage.getItem(POS_PAYMENT_KEY);
                    if (stored) {
                        const parsed = JSON.parse(stored);
                        paymentData = parsed;
                        return true;
                    }
                } catch (e) {}
                return false;
            }
            
            // ============================================================
            // RENDER FUNCTIONS
            // ============================================================
            function renderCart() {
                const drawerBody = document.getElementById('drawerBody');
                const orderNumberEl = document.getElementById('drawerOrderNumber');
                const tableNumberEl = document.getElementById('drawerTableNumber');
                const subtotalEl = document.getElementById('drawerSubtotal');
                const serviceEl = document.getElementById('drawerService');
                const taxEl = document.getElementById('drawerTax');
                const totalEl = document.getElementById('drawerTotal');
                const statusDot = document.getElementById('statusDot');
                const statusText = document.getElementById('statusText');
                
                orderNumberEl.textContent = '#' + String(cartData.orderNumber || 0).padStart(4, '0');
                if (tableNumberEl) {
                    tableNumberEl.textContent = cartData.tableNumber || 'SGK01';
                }
                
                const items = cartData.cart || [];
                
                if (!items || items.length === 0) {
                    drawerBody.innerHTML = `
                        <div class="gz-cart-empty">
                            <span class="material-icons">shopping_cart</span>
                            <p>Your cart is empty</p>
                            <p class="sub-text">Items will appear here once added</p>
                        </div>
                    `;
                    statusDot.className = 'status-dot idle';
                    statusText.textContent = 'Ready';
                    // Close drawer if empty
                    if (isDrawerOpen) closeDrawer();
                    return;
                }
                
                // Update status
                statusDot.className = 'status-dot active';
                const totalItems = items.reduce((sum, i) => sum + (i.quantity || 1), 0);
                statusText.textContent = totalItems + ' items';
                
                // Open drawer if not already open
                if (!isDrawerOpen) openDrawer();
                
                // Build items HTML with group titles
                let itemsHtml = '';
                let subtotal = 0;
                
                // Optional: Group items by category or type
                // For now, just list them with modifiers
                items.forEach((item, index) => {
                    const qty = item.quantity || 1;
                    const price = parseFloat(item.actualPrice) || parseFloat(item.price) || 0;
                    const itemTotal = price * qty;
                    subtotal += itemTotal;
                    
                    const displayName = item.displayName || item.name || 'Item';
                    const isCustom = item.isCustom || false;
                    
                    // Build modifier lines
                    let modifiersHtml = '';
                    
                    if (item.selectedSize && item.selectedSize.size) {
                        modifiersHtml += `<div class="item-modifiers size">📏 ${item.selectedSize.size}</div>`;
                    }
                    
                    if (item.options && item.options.length > 0) {
                        const names = item.options.map(o => o.name).join(', ');
                        modifiersHtml += `<div class="item-modifiers options">🔘 ${names}</div>`;
                    }
                    
                    if (item.selections && item.selections.length > 0) {
                        const names = item.selections.map(s => s.name).join(', ');
                        modifiersHtml += `<div class="item-modifiers selections">📦 ${names}</div>`;
                    }
                    
                    if (item.notes) {
                        modifiersHtml += `<div class="item-modifiers notes">📝 "${item.notes}"</div>`;
                    }
                    
                    const customBadge = isCustom ? '<span class="custom-badge">Custom</span>' : '';
                    
                    // Add a group title every few items (simulating the sample UI)
                    // In the sample, group titles appear above option groups
                    // We'll add group titles when items have modifiers
                    const showGroupTitle = (modifiersHtml && (index === 0 || 
                        (items[index - 1] && 
                         (items[index - 1].selections?.length || items[index - 1].options?.length) === 0 &&
                         (item.selections?.length || item.options?.length) > 0)));
                    
                    itemsHtml += `
                        ${showGroupTitle ? `<div class="gz-cart-group-title">Order Items</div>` : ''}
                        <div class="gz-cart-item">
                            <div class="item-info">
                                <div class="item-main">
                                    <span class="item-qty">${qty}×</span>
                                    <span class="item-name">${customBadge} ${displayName}</span>
                                </div>
                                ${modifiersHtml}
                            </div>
                            <span class="item-price">$${itemTotal.toFixed(2)}</span>
                        </div>
                    `;
                });
                
                // Calculate totals
                const serviceCharge = cartData.serviceCharge !== undefined ? cartData.serviceCharge : (subtotal * 0.10);
                const tax = cartData.tax !== undefined ? cartData.tax : (subtotal * 0.08);
                const grandTotal = cartData.grandTotal !== undefined ? cartData.grandTotal : (subtotal + serviceCharge + tax);
                
                drawerBody.innerHTML = itemsHtml;
                subtotalEl.textContent = '$' + subtotal.toFixed(2);
                serviceEl.textContent = '$' + serviceCharge.toFixed(2);
                taxEl.textContent = '$' + tax.toFixed(2);
                totalEl.textContent = '$' + grandTotal.toFixed(2);
            }
            
            function renderPayment() {
                const paymentModal = document.getElementById('paymentModal');
                const paymentContent = document.getElementById('paymentContent');
                
                if (!paymentData || paymentData.status === 'idle') {
                    paymentModal.classList.remove('active');
                    return;
                }
                
                paymentModal.classList.add('active');
                
                if (paymentData.status === 'completed') {
                    showThankYou(paymentData.orderRef);
                    paymentModal.classList.remove('active');
                    return;
                }
                
                const amount = paymentData.amount || 0;
                const method = paymentData.method || 'qris';
                
                let contentHtml = '';
                
                if (method === 'qris' && paymentData.qrCode) {
                    contentHtml = `
                        <div class="payment-icon">📱</div>
                        <h2>Scan to Pay</h2>
                        <p class="payment-amount">$${amount.toFixed(2)}</p>
                        <p class="payment-instruction">Scan the QR code below using your preferred payment app</p>
                        <div class="gz-qr-code">
                            <img src="${paymentData.qrCode}" alt="QRIS Payment QR Code">
                        </div>
                        <div class="gz-payment-status pending">⏳ Awaiting payment confirmation...</div>
                    `;
                } else if (method === 'card') {
                    contentHtml = `
                        <div class="payment-icon">💳</div>
                        <h2>Tap or Insert Card</h2>
                        <p class="payment-amount">$${amount.toFixed(2)}</p>
                        <p class="payment-instruction">Please tap or insert your card on the payment terminal</p>
                        <div class="gz-card-reader">
                            <div class="card-icon">💳</div>
                            <div class="wave"></div>
                        </div>
                        <div class="gz-payment-status processing">⏳ Processing payment...</div>
                    `;
                } else if (method === 'cash') {
                    contentHtml = `
                        <div class="payment-icon">💰</div>
                        <h2>Cash Payment</h2>
                        <p class="payment-amount">$${amount.toFixed(2)}</p>
                        <p class="payment-instruction">Please pay the exact amount at the counter</p>
                        <div class="gz-payment-status pending">⏳ Awaiting cash payment...</div>
                    `;
                } else {
                    contentHtml = `
                        <div class="payment-icon">💳</div>
                        <h2>Complete Payment</h2>
                        <p class="payment-amount">$${amount.toFixed(2)}</p>
                        <p class="payment-instruction">Please proceed with your chosen payment method</p>
                    `;
                }
                
                paymentContent.innerHTML = contentHtml;
            }
            
            function showThankYou(orderRef) {
                const overlay = document.getElementById('thankyouOverlay');
                const refEl = document.getElementById('thankyouOrderRef');
                
                if (refEl) {
                    refEl.textContent = 'Order #' + (orderRef || '0000');
                }
                
                overlay.classList.add('active');
                
                // Close drawer when order is complete
                if (isDrawerOpen) closeDrawer();
                
                setTimeout(() => {
                    overlay.classList.remove('active');
                    paymentData.status = 'idle';
                    paymentData.method = null;
                    paymentData.qrCode = null;
                    paymentData.amount = 0;
                    localStorage.setItem(POS_PAYMENT_KEY, JSON.stringify(paymentData));
                }, 10000);
            }
            
            // ============================================================
            // UPDATE FROM STORAGE
            // ============================================================
            function updateFromStorage() {
                const cartChanged = loadCartFromStorage();
                const paymentChanged = loadPaymentFromStorage();
                
                if (cartChanged) renderCart();
                if (paymentChanged) renderPayment();
            }
            
            // ============================================================
            // STORAGE EVENT LISTENER
            // ============================================================
            function handleStorageChange(e) {
                if (e.key === POS_STORAGE_KEY || e.key === POS_PAYMENT_KEY) {
                    updateFromStorage();
                }
            }
            
            // ============================================================
            // INITIALIZATION
            // ============================================================
            function init() {
                console.log('🔄 POS Customer Screen initializing...');
                
                loadCartFromStorage();
                loadPaymentFromStorage();
                initSlider(defaultSlides);
                renderCart();
                renderPayment();
                
                // Set brand name
                const brandNameEl = document.getElementById('brandName');
                if (brandNameEl) brandNameEl.textContent = 'Welcome to POS';
                
                // Drawer close button
                document.getElementById('drawerCloseBtn').addEventListener('click', closeDrawer);
                
                // Click overlay to close drawer
                document.getElementById('drawerOverlay').addEventListener('click', closeDrawer);
                
                // Close drawer on Escape key
                document.addEventListener('keydown', function(e) {
                    if (e.key === 'Escape' && isDrawerOpen) closeDrawer();
                });
                
                window.addEventListener('storage', handleStorageChange);
                
                console.log('✅ POS Customer Screen ready');
                console.log('📦 Cart items:', cartData.cart.length);
                console.log('💳 Payment status:', paymentData.status);
                console.log('📐 Drawer state:', isDrawerOpen ? 'open' : 'closed');
            }
            
            // ============================================================
            // EXPOSE API
            // ============================================================
            window.posCustAPI = {
                getCart: function() { return cartData.cart; },
                refresh: updateFromStorage,
                openDrawer: openDrawer,
                closeDrawer: closeDrawer,
                toggleDrawer: toggleDrawer,
                setBrandName: function(name) {
                    const el = document.getElementById('brandName');
                    if (el) el.textContent = name || 'Welcome';
                },
                setTagline: function(text) {
                    const el = document.getElementById('brandTagline');
                    if (el) el.textContent = text || 'Thank you for dining with us';
                },
                setSlides: function(slideUrls) {
                    stopSlider();
                    initSlider(slideUrls || defaultSlides);
                },
                getStatus: function() {
                    return {
                        cartCount: cartData.cart.length,
                        paymentStatus: paymentData.status,
                        tableNumber: cartData.tableNumber,
                        isDrawerOpen: isDrawerOpen
                    };
                }
            };
            
            // ============================================================
            // START
            // ============================================================
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', init);
            } else {
                init();
            }
            
        })();
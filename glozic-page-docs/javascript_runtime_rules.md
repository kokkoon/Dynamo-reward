# JavaScript Runtime Environment & Interaction Architecture

## 1. Global Context & Safe Initialization

Custom scripts run in the global browser environment where the host application maintains form data under `window.form`.

### Defensive Initialization Standard
Always guard data access and initialize fallback objects:
```javascript
// Ensure global namespace exists
var form = window.form || { data: {} };
if (!form.data) form.data = {};

// Safe helper to check user session
function isUserLoggedIn() {
  return !!(form.data.user && form.data.user.status === true);
}
```

### Lifecycle Execution Guard
Scripts must safely initialize whether the document is still loading or has already loaded:
```javascript
function init() {
  // Bind events, run initial route/navigation, set up carousels
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
  init();
} else {
  document.addEventListener('DOMContentLoaded', init);
}
```

---

## 2. Event Binding & Global Function Scoping

Because HTML templates may use inline attributes (`onclick="toggleSection('id', this)"`, `onclick="purchaseVoucher('...')"`), any interactive function referenced directly in HTML must be explicitly attached to `window`.

### Standard Global Function Declarations:
```javascript
// Expandable accordion / drawer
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

// Modals
window.openModal = function(modalId) {
  var modal = document.getElementById(modalId);
  if (modal) {
    modal.style.setProperty('display', 'flex', 'important');
  }
};

window.closeModal = function(modalId) {
  var modal = document.getElementById(modalId);
  if (modal) {
    modal.style.setProperty('display', 'none', 'important');
  }
};
```

---

## 3. Client-Side Hash Navigation Pattern

For tabbed apps or sub-page interfaces inside `.dynamo-wrapper`:

```javascript
function navigate() {
  var fullHash = window.location.hash || '#home';
  var pageId = fullHash.split(/[?\/]/)[0];
  if (!pageId.startsWith('#')) pageId = '#' + pageId;

  // 1. Hide all sections
  var pages = document.querySelectorAll('.page-section');
  pages.forEach(function(page) {
    page.classList.remove('active-page');
    page.style.setProperty('display', 'none', 'important');
    page.style.setProperty('height', '0', 'important');
    page.style.setProperty('visibility', 'hidden', 'important');
  });

  // 2. Activate target section
  var targetId = pageId.replace('#', '');
  var target = document.getElementById(targetId) || document.getElementById('home');
  if (target) {
    target.classList.add('active-page');
    target.style.setProperty('display', 'block', 'important');
    target.style.setProperty('height', 'auto', 'important');
    target.style.setProperty('visibility', 'visible', 'important');
  }

  // 3. Update bottom navigation item state
  var navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(function(item) {
    item.classList.remove('active');
    if (item.getAttribute('href') === pageId) {
      item.classList.add('active');
    }
  });

  window.scrollTo(0, 0);
}

// Bind both popstate/hashchange and click delegation
window.addEventListener('hashchange', navigate);
```

---

## 4. Host System Safety & Redirection Rules

1. **Host URL Construction**:
   Use `form.data.host || ''` when redirecting to host routes:
   ```javascript
   var host = form.data.host || '';
   window.location.href = host + '/page/public/login?url=' + encodeURIComponent(window.location.href);
   ```

2. **Event Delegation for Dynamic Lists**:
   When binding events to lists rendered via EJS loops (such as vouchers or catalog items), use event delegation on parent containers rather than attaching dozens of anonymous event listeners:
   ```javascript
   document.addEventListener('click', function(e) {
     var btn = e.target.closest('.btn-get-voucher');
     if (btn) {
       e.preventDefault();
       var campaignId = btn.getAttribute('data-id');
       if (campaignId && window.purchaseVoucher) {
         window.purchaseVoucher(campaignId);
       }
     }
   });
   ```

3. **No Unsafe Global Mutation**:
   Never overwrite native browser prototypes (`Array.prototype`, `Object.prototype`) or remove host listeners from `window` without namespacing.
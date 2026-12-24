(function() {
  const API_CONFIG = {
    origin: window.form?.data?.origin || window.location.origin,
    endpoint: '/endpoint/menu-items',
    headers: {
      'Content-Type': 'application/json',
      'tenant': 'dynamo',
      'Authorization': 'Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg'
    }
  };

  const COLUMN_DEFINITIONS = [
    {
      key: 'photo',
      label: 'Photo',
      sortable: false,
      default: true,
      formatter: (val) => {
        if (!val) return '<div class="mm-thumb-placeholder">🍽</div>';
        const fileObj = Array.isArray(val) ? val[0] : val;
        const src = fileObj?.url || fileObj?.data || (typeof val === 'string' ? val : '');
        return src ? `<img src="${src}" class="mm-thumb" alt="Item">` : '<div class="mm-thumb-placeholder">🍽</div>';
      }
    },
    { key: 'itemCode', label: 'Item Code', sortable: true, default: true },
    { key: 'name', label: 'Name', sortable: true, default: true },
    { 
      key: 'category', 
      label: 'Category', 
      sortable: true, 
      default: true,
      formatter: (val) => {
        // Handles { value, label }, direct string, or empty
        const catName = typeof val === 'object' && val !== null ? (val.label || val.name || val.value || '-') : (val || '-');
        return `<span class="mm-badge mm-badge-category">${catName}</span>`;
      }
    },
    { 
      key: 'price', 
      label: 'Price', 
      sortable: true, 
      default: true,
      formatter: (val) => {
        const num = parseFloat(val) || 0;
        return `$${num.toFixed(2)}`;
      }
    },
    { 
      key: 'type', 
      label: 'Type', 
      sortable: false, 
      default: true,
      formatter: (val) => {
        const isSet = (val || '').toLowerCase() === 'set';
        return `<span class="mm-badge ${isSet ? 'mm-badge-set' : 'mm-badge-alacarte'}">${isSet ? 'Set Meal' : 'A La Carte'}</span>`;
      }
    },
    { key: 'prepStation', label: 'Station', sortable: true, default: true },
    { 
      key: 'available', 
      label: 'Stock', 
      sortable: true, 
      default: true,
      formatter: (val) => {
        const qty = parseInt(val, 10);
        if (isNaN(qty) || qty <= 0) {
          return '<span class="mm-badge mm-badge-danger">Out of Stock (0)</span>';
        }
        return `<span class="mm-badge mm-badge-success">${qty} Available</span>`;
      }
    },
    { 
      key: 'orderable', 
      label: 'Orderable', 
      sortable: false, 
      default: false,
      formatter: (val) => val === false ? '<span style="color:#ef4444; font-weight:600;">No</span>' : '<span style="color:#10b981; font-weight:600;">Yes</span>'
    }
  ];

  let selectedColumns = JSON.parse(localStorage.getItem('menuTableColumns')) || 
    COLUMN_DEFINITIONS.filter(c => c.default).map(c => c.key);

  let state = {
    currentPage: 1,
    pageLength: 10,
    totalCount: 0,
    sortBy: 'name',
    sortOrder: 1,
    filters: {
      category: '',
      prepStation: '',
      availStatus: '',
      search: ''
    }
  };

  let currentLoadedMenus = [];

  function getNestedValue(obj, path) {
    return path.split('.').reduce((acc, part) => acc && acc[part], obj);
  }

  async function executeAggregation(pipeline) {
    const url = `${API_CONFIG.origin}${API_CONFIG.endpoint}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: API_CONFIG.headers,
      body: JSON.stringify(pipeline)
    });
    if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
    return await res.json();
  }

  function buildMatchStage(_var) {
    const match = { $and: [] };

    if (_var.search) {
      match.$and.push({
        $or: [
          { name: { $regex: _var.search, $options: "i" } },
          { itemCode: { $regex: _var.search, $options: "i" } }
        ]
      });
    }

    if (_var.category) {
      match.$and.push({
        $or: [
          { "category": _var.category },
          { "category.sid": _var.category },
          { "category.name": _var.category },
          { "category.label": _var.category }
        ]
      });
    }

    if (_var.prepStation) {
      match.$and.push({ prepStation: _var.prepStation });
    }

    if (_var.availStatus === 'available') {
      match.$and.push({ available: { $gt: 0 } });
    } else if (_var.availStatus === 'unavailable') {
      match.$and.push({ $or: [{ available: { $lte: 0 } }, { available: { $exists: false } }] });
    }

    return match.$and.length > 0 ? match : {};
  }

  async function loadFilterDropdowns() {
    try {
      const pipeline = [
        {
          $facet: {
            categories: [
              { $match: { category: { $exists: true, $ne: "" } } },
              { $group: { _id: "$category" } },
              { $sort: { _id: 1 } }
            ],
            stations: [
              { $match: { prepStation: { $exists: true, $ne: "" } } },
              { $group: { _id: "$prepStation" } },
              { $sort: { _id: 1 } }
            ]
          }
        }
      ];

      const res = await executeAggregation(pipeline);
      const data = Array.isArray(res) ? res[0] : (res?.data?.[0] || res?.data || {});

      const catSelect = document.getElementById('categoryFilter');
      if (catSelect) {
        catSelect.innerHTML = '<option value="">All Categories</option>';
        (data.categories || []).forEach(c => {
          const val = typeof c._id === 'object' && c._id !== null ? (c._id.name || c._id.label || c._id.value) : c._id;
          if (val) {
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = val;
            catSelect.appendChild(opt);
          }
        });
      }

      const stSelect = document.getElementById('stationFilter');
      if (stSelect) {
        stSelect.innerHTML = '<option value="">All Stations</option>';
        (data.stations || []).forEach(s => {
          if (s._id) {
            const opt = document.createElement('option');
            opt.value = s._id;
            opt.textContent = s._id;
            stSelect.appendChild(opt);
          }
        });
      }
    } catch (err) {
      console.error('Failed to populate dropdown filters:', err);
    }
  }

  function renderTableHeader() {
    const tr = document.getElementById('menuTableHeaders');
    if (!tr) return;
    tr.innerHTML = '';

    selectedColumns.forEach(key => {
      const col = COLUMN_DEFINITIONS.find(c => c.key === key);
      if (!col) return;

      const th = document.createElement('th');
      th.textContent = col.label;

      if (col.sortable) {
        th.classList.add('sortable');
        if (state.sortBy === col.key) {
          th.textContent += state.sortOrder === 1 ? ' ▲' : ' ▼';
        }
        th.onclick = () => toggleSort(col.key);
      }
      tr.appendChild(th);
    });
  }

  function toggleSort(key) {
    if (state.sortBy === key) {
      state.sortOrder = state.sortOrder === 1 ? -1 : 1;
    } else {
      state.sortBy = key;
      state.sortOrder = 1;
    }
    renderTableHeader();
    fetchMenuItems();
  }

  async function fetchMenuItems() {
    const tbody = document.getElementById('menuTableBody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" class="mm-loading-overlay">Loading menu items...</td></tr>`;

    const _var = {
      category: state.filters.category,
      prepStation: state.filters.prepStation,
      availStatus: state.filters.availStatus,
      search: state.filters.search,
      skip: (state.currentPage - 1) * state.pageLength,
      pageLength: state.pageLength
    };

    const pipeline = [
      { $match: buildMatchStage(_var) },
      { $sort: { [state.sortBy]: state.sortOrder } },
      {
        $facet: {
          data: [
            { $skip: _var.skip }, 
            { $limit: _var.pageLength },
            { $project: { embedding: 0, embedding_text: 0 } }
          ],
          totalCount: [{ $count: "count" }]
        }
      },
      {
        $project: {
          data: 1,
          totalCount: { $ifNull: [{ $arrayElemAt: ["$totalCount.count", 0] }, 0] }
        }
      }
    ];

    try {
      const res = await executeAggregation(pipeline);
      let facetResult = {};
      if (Array.isArray(res?.data) && res.data.length > 0) facetResult = res.data[0];
      else if (Array.isArray(res) && res.length > 0) facetResult = res[0];
      else if (res?.data && typeof res.data === 'object') facetResult = res.data;

      const records = Array.isArray(facetResult.data) ? facetResult.data : [];
      state.totalCount = typeof facetResult.totalCount === 'number' ? facetResult.totalCount : 0;

      renderTableBody(records);
      renderPagination();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" style="color: #ef4444; text-align: center; padding: 20px;">Failed to load menu items: ${err.message}</td></tr>`;
    }
  }
  
  window.fetchMenuItems = fetchMenuItems;

  function renderTableBody(data) {
    currentLoadedMenus = data;
    const tbody = document.getElementById('menuTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!data.length) {
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" class="mm-loading-overlay">No menu items match your filter.</td></tr>`;
      return;
    }

    data.forEach(row => {
      const tr = document.createElement('tr');
      tr.setAttribute('data-id', row._id);
      tr.title = 'Click to edit item';
      tr.onclick = () => window.openMenuDrawer(row._id);

      selectedColumns.forEach(key => {
        const col = COLUMN_DEFINITIONS.find(c => c.key === key);
        const td = document.createElement('td');
        const val = getNestedValue(row, key);

        if (col.formatter) {
          td.innerHTML = col.formatter(val, row);
        } else {
          td.textContent = val ?? '-';
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function renderPagination() {
    const totalPages = Math.ceil(state.totalCount / state.pageLength) || 1;
    const pagination = document.getElementById('menuPaginationControls');
    const summary = document.getElementById('menuRecordSummary');
    if (!pagination || !summary) return;
  
    const startIdx = state.totalCount === 0 ? 0 : (state.currentPage - 1) * state.pageLength + 1;
    const endIdx = Math.min(state.currentPage * state.pageLength, state.totalCount);
    summary.textContent = `Showing ${startIdx}-${endIdx} of ${state.totalCount}`;
  
    pagination.innerHTML = '';
  
    const createBtnHtml = (text, page, disabled = false, active = false) => {
      return `<button type="button" 
        class="mm-btn mm-btn-secondary mm-page-btn ${active ? 'active' : ''}" 
        data-action="go-page" 
        data-page="${page}" 
        ${disabled ? 'disabled' : ''}>${text}</button>`;
    };
  
    let html = '';
    html += createBtnHtml('‹', state.currentPage - 1, state.currentPage === 1);
  
    let startPage = Math.max(1, state.currentPage - 2);
    let endPage = Math.min(totalPages, startPage + 4);
    if (endPage - startPage < 4) startPage = Math.max(1, endPage - 4);
  
    for (let i = startPage; i <= endPage; i++) {
      html += createBtnHtml(i, i, false, i === state.currentPage);
    }
  
    html += createBtnHtml('›', state.currentPage + 1, state.currentPage === totalPages);
    pagination.innerHTML = html;
  }

  function mountEditorToDrawer() {
    const drawerBody = document.getElementById('menuDrawerBody');
    // Look for the card wrapper or Form.io component wrapper for div2
    const cardEl = document.querySelector('.menu-module-scope > .gz-tb-card') || 
                   document.querySelector('.menu-module-scope > .formio-component-div2') ||
                   document.querySelector('.gz-tb-card');
  
    if (drawerBody && cardEl && !drawerBody.contains(cardEl)) {
      drawerBody.appendChild(cardEl);
    }
  
    // Bind the close button inside the form to close the drawer
    const closeBtn = document.querySelector('.mm-drawer-body button[name="data[close]"], .mm-drawer-body .formio-component-close button');
    if (closeBtn && !closeBtn.dataset.drawerBound) {
      closeBtn.type = 'button';
      closeBtn.onclick = function(e) {
        e.preventDefault();
        e.stopPropagation();
        window.closeMenuDrawer();
      };
      closeBtn.dataset.drawerBound = 'true';
    }
  }
  
  function getActiveFormioInstance() {
    // 1. Studio / UAT check (if Formio.forms is populated)
    if (window.Formio && window.Formio.forms) {
      const forms = Object.values(window.Formio.forms);
      const target = forms.find(f => f && typeof f.setSubmission === 'function' && (f.getComponent?.('menuTabs') || f.getComponent?.('name')));
      if (target) return target;
    }
  
    // 2. Scan DOM nodes inside the form wrapper for an attached .formio or .component.root Webform instance
    const candidates = document.querySelectorAll('.formio-form, .formio-component-form, [ref="webform"], .gz-tb-card, .formio-component-div2');
    for (const el of candidates) {
      if (el.formio && typeof el.formio.setSubmission === 'function') {
        return el.formio;
      }
      if (el.component?.root && typeof el.component.root.setSubmission === 'function') {
        return el.component.root;
      }
      if (el.component && typeof el.component.setSubmission === 'function') {
        return el.component;
      }
    }
  
    // 3. Walk up from any known input field inside gz-tb-card to find the root Webform controller
    const anyInput = document.querySelector('.gz-tb-card input[name^="data["], .formio-component-name input');
    if (anyInput) {
      let curr = anyInput;
      while (curr) {
        if (curr.formio && typeof curr.formio.setSubmission === 'function') return curr.formio;
        if (curr.component?.root && typeof curr.component.root.setSubmission === 'function') return curr.component.root;
        curr = curr.parentElement;
      }
    }
  
    return null;
  }
  
  function hydrateFormData(recordData) {
    const clonedData = JSON.parse(JSON.stringify(recordData));
    const formio = getActiveFormioInstance();
  
    // Primary: Native Form.io Webform controller found
    if (formio && typeof formio.setSubmission === 'function') {
      formio.setSubmission({ data: clonedData });
  
      // Force-reset the file component preview when photo is empty
      const photoComp = formio.getComponent?.('photo');
      if (photoComp && (!clonedData.photo || clonedData.photo.length === 0)) {
        photoComp.setValue([], { modified: false });
        photoComp.redraw();
      }
      return;
    }
  
    // Secondary: Preserve form context keys while resetting item fields
    if (window.form && window.form.data) {
      const itemKeys = [
        '_id', 'sid', 'itemCode', 'name', 'shortDescription', 'description',
        'photo', 'category', 'prepStation', 'available', 'orderable',
        'price', 'type', 'displayNames', 'optionGroups', 'options',
        'groups', 'selections', 'embedding_text'
      ];
      itemKeys.forEach(k => delete window.form.data[k]);
      Object.assign(window.form.data, clonedData);
    }
  
    const formWrapper = document.querySelector('.formio-form')?.parentElement;
    if (formWrapper) {
      const reactPropsKey = Object.keys(formWrapper).find(k => k.startsWith('__reactProps$') || k.startsWith('__reactEventHandlers$'));
      if (reactPropsKey && typeof formWrapper[reactPropsKey]?.onChange === 'function') {
        formWrapper[reactPropsKey].onChange({ data: window.form?.data || clonedData });
      }
    }
  
    // Fallback DOM cleanup for the file preview thumbnail if React/Form.io kept the old <img>
    if (!clonedData.photo || clonedData.photo.length === 0) {
      const photoWrapper = document.querySelector('.formio-component-photo');
      if (photoWrapper) {
        photoWrapper.querySelectorAll('.list-group-item, .file-row, img').forEach(el => el.remove());
      }
    }
  
    // Tertiary fallback: Direct DOM input population
    Object.entries(clonedData).forEach(([key, val]) => {
      if (val === null || val === undefined || typeof val === 'object') return;
      const input = document.querySelector(`.gz-tb-card [name="data[${key}]"]`);
      if (input) {
        if (input.type === 'checkbox') {
          input.checked = Boolean(val);
        } else if (input.type === 'radio') {
          const radio = document.querySelector(`.gz-tb-card [name="data[${key}]"][value="${val}"]`);
          if (radio) radio.checked = true;
        } else {
          input.value = val;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }
  
  window.openMenuDrawer = function(menuId) {
    const item = currentLoadedMenus.find(m => String(m._id) === String(menuId));
    if (!item) return;

    mountEditorToDrawer();

    document.querySelectorAll('#menuTableBody tr').forEach(tr => {
      tr.classList.toggle('mm-row-selected', tr.getAttribute('data-id') === String(menuId));
    });

    const titleEl = document.getElementById('drawerItemTitle');
    const subEl = document.getElementById('drawerItemSub');
    if (titleEl) titleEl.textContent = item.name || 'Edit Item';
    if (subEl) {
      const catText = typeof item.category === 'object' && item.category !== null ? (item.category.label || item.category.name || '-') : (item.category || '-');
      subEl.textContent = `Code: ${item.itemCode || '-'} • Category: ${catText}`;
    }

    hydrateFormData(item);

    document.getElementById('menuDrawerBackdrop')?.classList.add('show');
    document.getElementById('menuDrawer')?.classList.add('show');
  };

  window.openNewMenuItem = function() {
    mountEditorToDrawer();
    document.querySelectorAll('#menuTableBody tr').forEach(tr => tr.classList.remove('mm-row-selected'));
  
    const titleEl = document.getElementById('drawerItemTitle');
    const subEl = document.getElementById('drawerItemSub');
    if (titleEl) titleEl.textContent = 'Create New Menu Item';
    if (subEl) subEl.textContent = 'Fill in details, pricing, and modifier options';
  
    const emptyRecord = {
        itemCode: '',
        name: '',
        shortDescription: '',
        description: '',
        photo: [], // <-- Explicitly clear the file array
        category: null,
        prepStation: '',
        available: 999,
        orderable: true,
        price: null,
        type: 'aLaCarte',
        displayNames: [{ language: '', displayName: '', displayShortDescription: '' }],
        optionGroups: [],
        options: [],
        groups: [],
        selections: []
      };
  
    hydrateFormData(emptyRecord); // <-- Fixed: pass emptyRecord instead of item
  
    document.getElementById('menuDrawerBackdrop')?.classList.add('show');
    document.getElementById('menuDrawer')?.classList.add('show');
  };

  window.closeMenuDrawer = function() {
    const backdrop = document.getElementById('menuDrawerBackdrop');
    const drawer = document.getElementById('menuDrawer');
    if (backdrop) backdrop.classList.remove('show');
    if (drawer) drawer.classList.remove('show');
    document.querySelectorAll('#menuTableBody tr').forEach(tr => tr.classList.remove('mm-row-selected'));
  };

  window.applyMenuFilters = function() {
    state.filters.category = document.getElementById('categoryFilter')?.value || '';
    state.filters.prepStation = document.getElementById('stationFilter')?.value || '';
    state.filters.availStatus = document.getElementById('availFilter')?.value || '';
    state.filters.search = document.getElementById('menuSearchInput')?.value.trim() || '';
    state.currentPage = 1;
    fetchMenuItems();
  };

  window.changeMenuPageSize = function(val) {
    state.pageLength = parseInt(val, 10);
    state.currentPage = 1;
    fetchMenuItems();
  };

  window.openMenuColumnModal = function() {
    const box = document.getElementById('menuColumnCheckboxes');
    if (!box) return;
    box.innerHTML = '';

    COLUMN_DEFINITIONS.forEach(col => {
      const label = document.createElement('label');
      label.className = 'mm-checkbox-item';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = col.key;
      cb.checked = selectedColumns.includes(col.key);

      label.appendChild(cb);
      label.appendChild(document.createTextNode(col.label));
      box.appendChild(label);
    });

    document.getElementById('menuColumnModal')?.classList.add('show');
  };

  window.closeMenuColumnModal = function() {
    document.getElementById('menuColumnModal')?.classList.remove('show');
  };

  window.saveMenuColumnSettings = function() {
    const checked = Array.from(document.querySelectorAll('#menuColumnCheckboxes input:checked')).map(c => c.value);
    if (!checked.length) {
      alert('Please select at least one column.');
      return;
    }
    selectedColumns = checked;
    localStorage.setItem('menuTableColumns', JSON.stringify(selectedColumns));
    window.closeMenuColumnModal();
    renderTableHeader();
    fetchMenuItems();
  };

  window.exportMenuCSV = function() {
    if (!currentLoadedMenus.length) {
      alert('No records loaded to export.');
      return;
    }
    const cols = COLUMN_DEFINITIONS.filter(c => selectedColumns.includes(c.key) && c.key !== 'photo');
    const headerRow = cols.map(c => `"${c.label}"`).join(',');
    const rows = currentLoadedMenus.map(m => {
      return cols.map(c => {
        let val = getNestedValue(m, c.key) ?? '';
        if (typeof val === 'object' && val !== null) {
          val = val.label || val.name || val.value || '';
        }
        return `"${String(val).replace(/"/g, '""')}"`;
      }).join(',');
    });

    const csvBlob = new Blob(['\uFEFF' + [headerRow, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(csvBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Menu_Catalog_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  function initEventDelegation() {
    // Capture clicks anywhere in the document for our scoped actions
    document.addEventListener('click', function(e) {
      const actionTarget = e.target.closest('[data-action]');
      if (!actionTarget) return;
  
      const action = actionTarget.getAttribute('data-action');
  
      switch (action) {
        case 'new-item':
          e.preventDefault();
          window.openNewMenuItem();
          break;
  
        case 'export-csv':
          e.preventDefault();
          window.exportMenuCSV();
          break;
  
        case 'open-columns':
          e.preventDefault();
          window.openMenuColumnModal();
          break;
  
        case 'close-columns':
          e.preventDefault();
          window.closeMenuColumnModal();
          break;
  
        case 'save-columns':
          e.preventDefault();
          window.saveMenuColumnSettings();
          break;
  
        case 'close-drawer':
          e.preventDefault();
          window.closeMenuDrawer();
          break;
  
        case 'apply-filter':
          e.preventDefault();
          window.applyMenuFilters();
          break;
  
        case 'go-page':
          e.preventDefault();
          const page = parseInt(actionTarget.getAttribute('data-page'), 10);
          if (!isNaN(page)) {
            state.currentPage = page;
            fetchMenuItems();
          }
          break;
      }
    });
  
    // Page size dropdown listener
    document.addEventListener('change', function(e) {
      if (e.target && e.target.matches('[data-action="change-page-size"]')) {
        window.changeMenuPageSize(e.target.value);
      }
    });
  
    // Enter key on search input listener
    document.addEventListener('keydown', function(e) {
      if (e.target && e.target.id === 'menuSearchInput' && e.key === 'Enter') {
        e.preventDefault();
        window.applyMenuFilters();
      }
    });
  }
  
  function initModule() {
    initEventDelegation();
    mountEditorToDrawer();
    loadFilterDropdowns();
    renderTableHeader();
    fetchMenuItems();

    setInterval(mountEditorToDrawer, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initModule);
  } else {
    setTimeout(initModule, 50);
  }
})();
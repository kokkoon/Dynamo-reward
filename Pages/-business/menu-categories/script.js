(function() {
  const API_CONFIG = {
    origin: window.form?.data?.origin || window.location.origin,
    endpoint: '/endpoint/menu-categories',
    headers: {
      'Content-Type': 'application/json',
      'tenant': 'dynamo',
      'Authorization': 'Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg'
    }
  };

  const COLUMN_DEFINITIONS = [
    {
      key: 'order',
      label: 'Order',
      sortable: true,
      default: true,
      formatter: (val) => {
        const orderNum = val ?? 0;
        return `<span class="mm-badge" style="background:#f1f5f9; color:#475569; border:1px solid #cbd5e1; font-weight:600;">${orderNum}</span>`;
      }
    },
    {
      key: 'upload',
      label: 'Icon',
      sortable: false,
      default: true,
      formatter: (val, row) => {
        if (!val) return '<div class="mm-thumb-placeholder">📁</div>';
        const fileObj = Array.isArray(val) ? val[0] : val;
        const src = fileObj?.url || (fileObj?.data ? `data:${fileObj.type || 'image/png'};base64,${fileObj.data}` : (typeof val === 'string' ? val : ''));
        return src ? `<img src="${src}" class="mm-thumb" alt="${row.name || 'Category'}">` : '<div class="mm-thumb-placeholder">📁</div>';
      }
    },
    {
      key: 'name',
      label: 'Internal Name',
      sortable: true,
      default: true,
      formatter: (val) => `<strong>${val || '-'}</strong>`
    },
    {
      key: 'displayNames',
      label: 'Display Names & Translations',
      sortable: false,
      default: true,
      formatter: (val) => {
        if (!Array.isArray(val) || !val.length) return '<span style="color:#94a3b8; font-size:0.8rem;">-</span>';
        return val
          .filter(d => d.displayName)
          .map(d => {
            const lang = (d.language || '').toUpperCase();
            return `<span class="mm-badge mm-badge-category" style="margin:2px 4px 2px 0; font-size:0.75rem;">
              <strong style="color:#64748b;">${lang}:</strong> ${d.displayName}
            </span>`;
          }).join('') || '<span style="color:#94a3b8; font-size:0.8rem;">-</span>';
      }
    },
    {
      key: 'sid',
      label: 'SID',
      sortable: true,
      default: false,
      formatter: (val) => `<span style="color:#64748b; font-size:0.85rem;">#${val ?? '-'}</span>`
    },
    {
      key: 'modifiedTime',
      label: 'Modified',
      sortable: true,
      default: true,
      formatter: (val) => {
        if (!val) return '-';
        return `<span style="color:#64748b; font-size:0.85rem;">${new Date(val).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>`;
      }
    }
  ];

  let selectedColumns = JSON.parse(localStorage.getItem('menuCategoryTableColumns')) || 
    COLUMN_DEFINITIONS.filter(c => c.default).map(c => c.key);

  let state = {
    currentPage: 1,
    pageLength: 10,
    totalCount: 0,
    sortBy: 'order',
    sortOrder: 1,
    filters: {
      language: '',
      search: ''
    }
  };

  let currentLoadedCategories = [];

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
          { "displayNames.displayName": { $regex: _var.search, $options: "i" } },
          { sid: isNaN(_var.search) ? -999 : Number(_var.search) }
        ]
      });
    }

    if (_var.language) {
      match.$and.push({
        "displayNames.language": { $regex: `^${_var.language}$`, $options: "i" }
      });
    }

    return match.$and.length > 0 ? match : {};
  }

  function renderTableHeader() {
    const tr = document.getElementById('categoryTableHeaders');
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
    fetchMenuCategories();
  }

  async function fetchMenuCategories() {
    const tbody = document.getElementById('categoryTableBody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" class="mm-loading-overlay">Loading menu categories...</td></tr>`;

    const _var = {
      language: state.filters.language,
      search: state.filters.search,
      skip: (state.currentPage - 1) * state.pageLength,
      pageLength: state.pageLength
    };

    const pipeline = [
      { $match: buildMatchStage(_var) },
      { $sort: { [state.sortBy]: state.sortOrder } },
      {
        $facet: {
          data: [{ $skip: _var.skip }, { $limit: _var.pageLength }],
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
      console.log("records", records);
      state.totalCount = typeof facetResult.totalCount === 'number' ? facetResult.totalCount : 0;

      renderTableBody(records);
      renderPagination();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" style="color: #ef4444; text-align: center; padding: 20px;">Failed to load categories: ${err.message}</td></tr>`;
    }
  }

  window.fetchMenuCategories = fetchMenuCategories;

  function renderTableBody(data) {
    currentLoadedCategories = data;
    const tbody = document.getElementById('categoryTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!data.length) {
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" class="mm-loading-overlay">No menu categories match your filter.</td></tr>`;
      return;
    }

    data.forEach(row => {
      const tr = document.createElement('tr');
      tr.setAttribute('data-id', row._id);
      tr.title = 'Click to edit category';
      tr.onclick = () => window.openCategoryDrawer(row._id);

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
    const pagination = document.getElementById('categoryPaginationControls');
    const summary = document.getElementById('categoryRecordSummary');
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
    const drawerBody = document.getElementById('categoryDrawerBody');
    const cardEl = document.querySelector('.categories-module-scope > [ref="nested-div2"] > .gz-tb-card') ||
                   document.querySelector('.categories-module-scope > .gz-tb-card') ||
                   document.querySelector('.categories-module-scope > .formio-component-div1') ||
                   document.querySelector('.categories-module-scope .gz-tb-card');

    if (drawerBody && cardEl && !drawerBody.contains(cardEl)) {
      drawerBody.appendChild(cardEl);
      cardEl.classList.remove('hidden');
    }

    // Bind the close button inside the form to close the drawer
    const closeBtn = document.querySelector('.mm-drawer-body button[name*="[close]"], .mm-drawer-body .formio-component-close button');
    if (closeBtn && !closeBtn.dataset.drawerBound) {
      closeBtn.type = 'button';
      closeBtn.onclick = function(e) {
        e.preventDefault();
        e.stopPropagation();
        window.closeCategoryDrawer();
      };
      closeBtn.dataset.drawerBound = 'true';
    }
  }

  function getActiveFormioInstance() {
    // 1. Studio / UAT check (if Formio.forms is populated)
    if (window.Formio && window.Formio.forms) {
      const forms = Object.values(window.Formio.forms);
      const target = forms.find(f => f && typeof f.setSubmission === 'function' && (f.getComponent?.('div1') || f.getComponent?.('displayNames') || f.getComponent?.('name')));
      if (target) return target;
    }

    // 2. Scan DOM nodes inside the form wrapper for an attached .formio or .component.root Webform instance
    const candidates = document.querySelectorAll('.formio-form, .formio-component-form, [ref="webform"], .gz-tb-card, .formio-component-div1');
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

  function hydrateCategoryFormData(recordData) {
    const clonedData = JSON.parse(JSON.stringify(recordData));
    const payload = {
      _id: clonedData._id || null,
      sid: clonedData.sid ?? null,
      name: clonedData.name || '',
      order: clonedData.order ?? 0,
      upload: Array.isArray(clonedData.upload) ? clonedData.upload : [],
      displayNames: Array.isArray(clonedData.displayNames) && clonedData.displayNames.length > 0
        ? clonedData.displayNames
        : [{ language: 'en', displayName: '' }]
    };

    const formio = getActiveFormioInstance();

    // Primary: Native Form.io Webform controller found (Studio & DOM-attached Webform)
    if (formio && typeof formio.setSubmission === 'function') {
      // Account for nested div2.div1 structure in your category schema
      const currentData = JSON.parse(JSON.stringify(formio.submission?.data || {}));
      if (currentData.div2 && typeof currentData.div2 === 'object') {
        currentData.div2.div1 = payload;
        formio.setSubmission({ data: currentData });
      } else {
        formio.setSubmission({ data: payload });
      }

      // Force-reset the file component preview when upload is empty
      const uploadComp = formio.getComponent?.('upload') || formio.getComponent?.('div1')?.getComponent?.('upload');
      if (uploadComp && payload.upload.length === 0) {
        uploadComp.setValue([], { modified: false });
        if (typeof uploadComp.redraw === 'function') uploadComp.redraw();
      }
      return;
    }

    // Secondary: Production React wrapper fallback (window.form is plain data object)
    if (window.form && window.form.data) {
      const catKeys = ['_id', 'sid', 'name', 'order', 'upload', 'displayNames'];
      if (window.form.data.div2?.div1) {
        catKeys.forEach(k => delete window.form.data.div2.div1[k]);
        Object.assign(window.form.data.div2.div1, payload);
      } else {
        catKeys.forEach(k => delete window.form.data[k]);
        Object.assign(window.form.data, payload);
      }
    }

    // Trigger React Formio wrapper onChange prop so DataGrid (displayNames) & File components re-render
    const formWrapper = document.querySelector('.formio-form')?.parentElement;
    if (formWrapper) {
      const reactPropsKey = Object.keys(formWrapper).find(k => k.startsWith('__reactProps$') || k.startsWith('__reactEventHandlers$'));
      if (reactPropsKey && typeof formWrapper[reactPropsKey]?.onChange === 'function') {
        formWrapper[reactPropsKey].onChange({ data: window.form?.data || { div2: { div1: payload } } });
      }
    }

    // Fallback DOM cleanup for the file preview thumbnail if upload is empty
    if (payload.upload.length === 0) {
      const uploadWrapper = document.querySelector('.gz-tb-card .formio-component-upload');
      if (uploadWrapper) {
        uploadWrapper.querySelectorAll('.list-group-item, .file-row, img').forEach(el => el.remove());
      }
    }

    // Tertiary fallback: Direct DOM input population for scalar fields
    ['name', 'order', '_id'].forEach(key => {
      const val = payload[key];
      const input = document.querySelector(`.gz-tb-card [name="data[div2][div1][${key}]"], .gz-tb-card [name="data[${key}]"]`);
      if (input) {
        input.value = val ?? '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }

  window.openCategoryDrawer = function(categoryId) {
    const item = currentLoadedCategories.find(c => String(c._id) === String(categoryId));
    if (!item) return;

    mountEditorToDrawer();

    document.querySelectorAll('#categoryTableBody tr').forEach(tr => {
      tr.classList.toggle('mm-row-selected', tr.getAttribute('data-id') === String(categoryId));
    });

    const titleEl = document.getElementById('drawerCategoryTitle');
    const subEl = document.getElementById('drawerCategorySub');
    if (titleEl) titleEl.textContent = item.name || 'Edit Category';
    if (subEl) subEl.textContent = `Order: ${item.order ?? 0} • SID: #${item.sid ?? '-'}`;

    hydrateCategoryFormData(item);

    document.getElementById('categoryDrawerBackdrop')?.classList.add('show');
    document.getElementById('categoryDrawer')?.classList.add('show');
  };

  window.openNewCategory = function() {
    mountEditorToDrawer();
    document.querySelectorAll('#categoryTableBody tr').forEach(tr => tr.classList.remove('mm-row-selected'));

    const titleEl = document.getElementById('drawerCategoryTitle');
    const subEl = document.getElementById('drawerCategorySub');
    if (titleEl) titleEl.textContent = 'Create New Category';
    if (subEl) subEl.textContent = 'Specify display name, order sequencing, and multi-lingual labels';

    const highestOrder = currentLoadedCategories.reduce((max, c) => Math.max(max, c.order || 0), 0);
    const emptyRecord = {
      _id: null,
      name: '',
      order: highestOrder + 5,
      upload: [],
      displayNames: [
        { language: 'en', displayName: '' },
        { language: 'zh', displayName: '' },
        { language: 'id', displayName: '' },
        { language: 'ja', displayName: '' }
      ]
    };

    hydrateCategoryFormData(emptyRecord);

    document.getElementById('categoryDrawerBackdrop')?.classList.add('show');
    document.getElementById('categoryDrawer')?.classList.add('show');
  };

  window.closeCategoryDrawer = function() {
    const backdrop = document.getElementById('categoryDrawerBackdrop');
    const drawer = document.getElementById('categoryDrawer');
    if (backdrop) backdrop.classList.remove('show');
    if (drawer) drawer.classList.remove('show');
    document.querySelectorAll('#categoryTableBody tr').forEach(tr => tr.classList.remove('mm-row-selected'));
  };

  window.applyCategoryFilters = function() {
    state.filters.language = document.getElementById('categoryLangFilter')?.value || '';
    state.filters.search = document.getElementById('categorySearchInput')?.value.trim() || '';
    
    const sortVal = document.getElementById('categorySortFilter')?.value;
    if (sortVal) {
      const parts = sortVal.split('_');
      state.sortBy = parts[0];
      state.sortOrder = parts[1] === 'desc' ? -1 : 1;
    }

    state.currentPage = 1;
    renderTableHeader();
    fetchMenuCategories();
  };

  window.changeCategoryPageSize = function(val) {
    state.pageLength = parseInt(val, 10);
    state.currentPage = 1;
    fetchMenuCategories();
  };

  window.openCategoryColumnModal = function() {
    const box = document.getElementById('categoryColumnCheckboxes');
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

    document.getElementById('categoryColumnModal')?.classList.add('show');
    const modal = document.getElementById('categoryColumnModal');
    if (modal) modal.style.display = 'flex';
  };

  window.closeCategoryColumnModal = function() {
    const modal = document.getElementById('categoryColumnModal');
    if (modal) {
      modal.classList.remove('show');
      modal.style.display = 'none';
    }
  };

  window.saveCategoryColumnSettings = function() {
    const checked = Array.from(document.querySelectorAll('#categoryColumnCheckboxes input:checked')).map(c => c.value);
    if (!checked.length) {
      alert('Please select at least one column.');
      return;
    }
    selectedColumns = checked;
    localStorage.setItem('menuCategoryTableColumns', JSON.stringify(selectedColumns));
    window.closeCategoryColumnModal();
    renderTableHeader();
    fetchMenuCategories();
  };

  window.exportCategoryCSV = function() {
    if (!currentLoadedCategories.length) {
      alert('No categories loaded to export.');
      return;
    }
    const cols = COLUMN_DEFINITIONS.filter(c => selectedColumns.includes(c.key) && c.key !== 'upload');
    const headerRow = cols.map(c => `"${c.label}"`).join(',');
    const rows = currentLoadedCategories.map(cat => {
      return cols.map(c => {
        let val = getNestedValue(cat, c.key) ?? '';
        if (c.key === 'displayNames' && Array.isArray(val)) {
          val = val.map(d => `${d.language}:${d.displayName}`).join('; ');
        }
        return `"${String(val).replace(/"/g, '""')}"`;
      }).join(',');
    });

    const csvBlob = new Blob(['\uFEFF' + [headerRow, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(csvBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Menu_Categories_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  function initEventDelegation() {
    document.addEventListener('click', function(e) {
      const actionTarget = e.target.closest('[data-action]');
      if (!actionTarget) return;

      const action = actionTarget.getAttribute('data-action');

      switch (action) {
        case 'new-category':
          e.preventDefault();
          window.openNewCategory();
          break;

        case 'export-csv':
          e.preventDefault();
          window.exportCategoryCSV();
          break;

        case 'open-columns':
          e.preventDefault();
          window.openCategoryColumnModal();
          break;

        case 'close-columns':
          e.preventDefault();
          window.closeCategoryColumnModal();
          break;

        case 'save-columns':
          e.preventDefault();
          window.saveCategoryColumnSettings();
          break;

        case 'close-drawer':
          e.preventDefault();
          window.closeCategoryDrawer();
          break;

        case 'apply-filter':
          e.preventDefault();
          window.applyCategoryFilters();
          break;

        case 'reset-filter':
          e.preventDefault();
          document.getElementById('categoryLangFilter').value = '';
          document.getElementById('categorySortFilter').value = 'order_asc';
          document.getElementById('categorySearchInput').value = '';
          window.applyCategoryFilters();
          break;

        case 'go-page':
          e.preventDefault();
          const page = parseInt(actionTarget.getAttribute('data-page'), 10);
          if (!isNaN(page)) {
            state.currentPage = page;
            fetchMenuCategories();
          }
          break;
      }
    });

    document.addEventListener('change', function(e) {
      if (e.target && e.target.matches('[data-action="change-page-size"]')) {
        window.changeCategoryPageSize(e.target.value);
      }
    });

    document.addEventListener('keydown', function(e) {
      if (e.target && e.target.id === 'categorySearchInput' && e.key === 'Enter') {
        e.preventDefault();
        window.applyCategoryFilters();
      }
    });
  }

  function initModule() {
    initEventDelegation();
    mountEditorToDrawer();
    renderTableHeader();
    fetchMenuCategories();

    setInterval(mountEditorToDrawer, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initModule);
  } else {
    setTimeout(initModule, 50);
  }
})();
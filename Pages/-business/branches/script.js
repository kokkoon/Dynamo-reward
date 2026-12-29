(function() {
  const API_CONFIG = {
    origin: window.form?.data?.origin || window.location.origin,
    host: form?.data?.host || window.location.origin,
    listEndpoint: '/business/endpoint/branches',
    itemEndpoint: '/business/endpoint/branch',
    headers: {
      'Content-Type': 'application/json',
      'tenant': window.form?.data?.tenant || 'dynamo',
      'Authorization': window.form?.data?.token
        ? `Bearer ${window.form.data.token}`
        : 'Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg'
    }
  };

  const COLUMN_DEFINITIONS = [
    { key: 'branchCode', label: 'Code', sortable: true, default: true },
    {
      key: 'branch',
      label: 'Branch / Outlet',
      sortable: true,
      default: true,
      formatter: (val, row) => {
        const sub = row.city
          ? `<div style="font-size:0.75rem; color:#64748b;">${row.city}${row.country ? ', ' + row.country : ''}</div>`
          : '';
        return `<div style="font-weight:600; color:#0f172a;">${val || '-'}</div>${sub}`;
      }
    },
    { key: 'country', label: 'Country', sortable: true, default: true },
    {
      key: 'address',
      label: 'Address',
      sortable: false,
      default: true,
      formatter: (val, row) => {
        const parts = [val, row.unitNo, row.postalCode].filter(Boolean);
        return parts.length ? parts.join(' ') : '-';
      }
    },
    { key: 'phone', label: 'Phone', sortable: false, default: true },
    {
      key: 'currency',
      label: 'Currency / Tax',
      sortable: false,
      default: true,
      formatter: (val, row) => {
        const curr = val || 'SGD';
        const tax = row.taxRate !== undefined && row.taxRate !== null ? `${row.taxRate}% Tax` : '';
        return `<span class="bm-badge bm-badge-neutral">${curr}</span> ${tax ? `<span style="font-size:0.78rem; color:#64748b; margin-left:4px;">${tax}</span>` : ''}`;
      }
    },
    { key: 'operatingHours', label: 'Operating Hours', sortable: false, default: false },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      default: true,
      formatter: (val) => {
        const isActive = (val || 'active').toLowerCase() === 'active';
        return `<span class="bm-badge ${isActive ? 'bm-badge-success' : 'bm-badge-danger'}">${isActive ? 'Active' : 'Inactive'}</span>`;
      }
    }
  ];

  let selectedColumns = JSON.parse(localStorage.getItem('branchTableColumns')) ||
    COLUMN_DEFINITIONS.filter(c => c.default).map(c => c.key);

  let state = {
    currentPage: 1,
    pageLength: 10,
    totalCount: 0,
    sortBy: 'branch',
    sortOrder: 1,
    filters: {
      appName: window.form?.data?.app?.name || '',
      country: '',
      status: '',
      search: ''
    }
  };

  let currentLoadedBranches = [];
  let isSaving = false;
  let formioEventsBound = false;

  function getNestedValue(obj, path) {
    return path.split('.').reduce((acc, part) => acc && acc[part], obj);
  }

  function getActiveFormioInstance() {
    // 1. Studio / UAT check (if Formio.forms is populated)
    if (window.Formio && window.Formio.forms) {
      const forms = Object.values(window.Formio.forms);
      const target = forms.find(f =>
        f &&
        typeof f.setSubmission === 'function' &&
        (f.element?.querySelector('.branch-module-scope') || f.getComponent?.('branchCode') || f.getComponent?.('branch'))
      );
      if (target) return target;
    }

    // 2. Scan DOM nodes inside the form wrapper for an attached .formio or .component.root Webform instance
    const candidates = document.querySelectorAll('.formio-form, .formio-component-form, [ref="webform"], .branch-module-scope .gz-tb-card, .branch-module-scope .formio-component-div2');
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

    // 3. Walk up from any known input field inside the editor modal to find the root Webform controller
    const anyInput = document.querySelector('#branchEditorBody input[name^="data["], .branch-module-scope .gz-tb-card input[name^="data["]');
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

  function bindFormioEvents() {
    if (formioEventsBound) return;
    const formio = getActiveFormioInstance();
    if (formio && typeof formio.on === 'function') {
      formio.on('onSubmit', function() {
        window.saveBranchSubmission(formio);
      });
      formio.on('customEvent', function(event) {
        if (event.type === 'onSubmit' || event.type === 'saveBranch') {
          window.saveBranchSubmission(formio);
        }
      });
      formio.on('submit', function() {
        window.saveBranchSubmission(formio);
      });
      formioEventsBound = true;
    }
  }

  async function executeAggregation(pipeline) {
    const url = `${API_CONFIG.origin}${API_CONFIG.listEndpoint}`;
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
          { branch: { $regex: _var.search, $options: 'i' } },
          { branchCode: { $regex: _var.search, $options: 'i' } },
          { address: { $regex: _var.search, $options: 'i' } },
          { city: { $regex: _var.search, $options: 'i' } }
        ]
      });
    }

    if (_var.appName) {
      match.$and.push({ appName: _var.appName });
    }

    if (_var.country) {
      match.$and.push({ country: _var.country });
    }

    if (_var.status) {
      match.$and.push({ status: _var.status });
    }

    return match.$and.length > 0 ? match : {};
  }

  async function loadFilterDropdowns() {
    try {
      const pipeline = [
        {
          $facet: {
            countries: [
              { $match: { country: { $exists: true, $ne: '' } } },
              { $group: { _id: '$country' } },
              { $sort: { _id: 1 } }
            ]
          }
        }
      ];

      const res = await executeAggregation(pipeline);
      const data = Array.isArray(res) ? res[0] : (res?.data?.[0] || res?.data || {});

      const countrySelect = document.getElementById('branchCountryFilter');
      if (countrySelect) {
        const currentVal = countrySelect.value;
        countrySelect.innerHTML = '<option value="">All Countries</option>';
        (data.countries || []).forEach(c => {
          if (c._id) {
            const opt = document.createElement('option');
            opt.value = c._id;
            opt.textContent = c._id;
            countrySelect.appendChild(opt);
          }
        });
        countrySelect.value = currentVal;
      }
    } catch (err) {
      console.error('Failed to populate branch dropdown filters:', err);
    }
  }

  function renderTableHeader() {
    const tr = document.getElementById('branchTableHeaders');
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

    const actionsHeader = document.createElement('th');
    actionsHeader.textContent = 'Actions';
    tr.appendChild(actionsHeader);
  }

  function toggleSort(key) {
    if (state.sortBy === key) {
      state.sortOrder = state.sortOrder === 1 ? -1 : 1;
    } else {
      state.sortBy = key;
      state.sortOrder = 1;
    }
    renderTableHeader();
    fetchBranches();
  }

  async function fetchBranches() {
    const tbody = document.getElementById('branchTableBody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="${selectedColumns.length + 1}" class="bm-loading-overlay">Loading branches...</td></tr>`;

    const _var = {
      appName: state.filters.appName,
      country: state.filters.country,
      status: state.filters.status,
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
          totalCount: [{ $count: 'count' }]
        }
      },
      {
        $project: {
          data: 1,
          totalCount: { $ifNull: [{ $arrayElemAt: ['$totalCount.count', 0] }, 0] }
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
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length + 1}" style="color: #ef4444; text-align: center; padding: 20px;">Failed to load branches: ${err.message}</td></tr>`;
    }
  }

  window.fetchBranches = fetchBranches;

  function renderTableBody(data) {
    currentLoadedBranches = data;
    const tbody = document.getElementById('branchTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!data.length) {
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length + 1}" class="bm-loading-overlay">No branches match your filter.</td></tr>`;
      return;
    }

    data.forEach(row => {
      const tr = document.createElement('tr');
      tr.setAttribute('data-id', row._id);
      tr.title = 'Click to edit branch';
      tr.onclick = () => window.openBranchModal(row._id);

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

      const actionsCell = document.createElement('td');
      const layoutButton = document.createElement('button');
      layoutButton.type = 'button';
      layoutButton.className = 'bm-btn bm-btn-secondary bm-layout-action';
      layoutButton.textContent = 'Layout';
      layoutButton.setAttribute('aria-label', `Open layout editor for ${resolveBranchDisplayName(row) || row._id}`);
      layoutButton.onclick = event => {
        event.stopPropagation();
        window.location.href = `/page/business/layout-editor/${encodeURIComponent(row._id)}`;
      };
      actionsCell.appendChild(layoutButton);
      tr.appendChild(actionsCell);
      tbody.appendChild(tr);
    });
  }

  function renderPagination() {
    const totalPages = Math.ceil(state.totalCount / state.pageLength) || 1;
    const pagination = document.getElementById('branchPaginationControls');
    const summary = document.getElementById('branchRecordSummary');
    if (!pagination || !summary) return;

    const startIdx = state.totalCount === 0 ? 0 : (state.currentPage - 1) * state.pageLength + 1;
    const endIdx = Math.min(state.currentPage * state.pageLength, state.totalCount);
    summary.textContent = `Showing ${startIdx}-${endIdx} of ${state.totalCount}`;

    pagination.innerHTML = '';

    const createBtnHtml = (text, page, disabled = false, active = false) => {
      return `<button type="button" 
        class="bm-btn bm-btn-secondary bm-page-btn ${active ? 'active' : ''}" 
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

  function mountEditorToModal() {
    const modalBody = document.getElementById('branchEditorBody');
    const cardEl = document.querySelector('.branch-module-scope > .gz-tb-card') ||
                   document.querySelector('.branch-module-scope > .formio-component-div2') ||
                   document.querySelector('.branch-module-scope .gz-tb-card');

    if (modalBody && cardEl && !modalBody.contains(cardEl)) {
      modalBody.appendChild(cardEl);
      cardEl.classList.remove('hidden');
    }

    const closeBtn = document.querySelector('.bm-modal-body button[name*="[close]"], .bm-modal-body .formio-component-close button');
    if (closeBtn && !closeBtn.dataset.modalBound) {
      closeBtn.type = 'button';
      closeBtn.onclick = function(e) {
        e.preventDefault();
        e.stopPropagation();
        window.closeBranchModal();
      };
      closeBtn.dataset.modalBound = 'true';
    }

    const submitBtn = document.querySelector('.bm-modal-body button[name*="[Submit]"], .bm-modal-body button[name*="[submit]"], .bm-modal-body .formio-component-Submit button');
    if (submitBtn && !submitBtn.dataset.submitBound) {
      submitBtn.onclick = function(e) {
        if (!getActiveFormioInstance()) {
          e.preventDefault();
          e.stopPropagation();
          window.saveBranchSubmission(null);
        }
      };
      submitBtn.dataset.submitBound = 'true';
    }

    bindFormioEvents();
  }

  function hydrateBranchFormData(recordData) {
    const clonedData = JSON.parse(JSON.stringify(recordData));
    const formio = getActiveFormioInstance();

    if (formio && typeof formio.setSubmission === 'function') {
      const currentData = JSON.parse(JSON.stringify(formio.submission?.data || {}));
      if (currentData.div2?.div1 && typeof currentData.div2.div1 === 'object') {
        currentData.div2.div1 = clonedData;
        formio.setSubmission({ data: currentData });
      } else if (currentData.div2 && typeof currentData.div2 === 'object' && !formio.getComponent?.('branchCode')) {
        currentData.div2 = clonedData;
        formio.setSubmission({ data: currentData });
      } else {
        formio.setSubmission({ data: clonedData });
      }
      return;
    }

    const branchKeys = [
      '_id', 'sid', 'appName', 'branchCode', 'branch', 'country', 'city',
      'address', 'unitNo', 'postalCode', 'phone', 'email', 'currency',
      'taxRate', 'serviceCharge', 'operatingHours', 'status'
    ];

    if (window.form && window.form.data) {
      if (window.form.data.div2?.div1) {
        branchKeys.forEach(k => delete window.form.data.div2.div1[k]);
        Object.assign(window.form.data.div2.div1, clonedData);
      } else {
        branchKeys.forEach(k => delete window.form.data[k]);
        Object.assign(window.form.data, clonedData);
      }
    }

    const formWrapper = document.querySelector('.formio-form')?.parentElement;
    if (formWrapper) {
      const reactPropsKey = Object.keys(formWrapper).find(k => k.startsWith('__reactProps$') || k.startsWith('__reactEventHandlers$'));
      if (reactPropsKey && typeof formWrapper[reactPropsKey]?.onChange === 'function') {
        formWrapper[reactPropsKey].onChange({ data: window.form?.data || clonedData });
      }
    }

    const modalBody = document.getElementById('branchEditorBody') || document.querySelector('.branch-module-scope .gz-tb-card');
    if (modalBody) {
      branchKeys.forEach(key => {
        const val = clonedData[key];
        if (val !== null && val !== undefined && typeof val === 'object') return;

        const selector = `[name="data[div2][div1][${key}]"], [name="data[div2][${key}]"], [name="data[${key}]"]`;
        const inputs = modalBody.querySelectorAll(selector);
        inputs.forEach(input => {
          if (input.type === 'checkbox') {
            input.checked = Boolean(val);
            input.dispatchEvent(new Event('change', { bubbles: true }));
          } else if (input.type === 'radio') {
            input.checked = (String(input.value) === String(val ?? ''));
            if (input.checked) input.dispatchEvent(new Event('change', { bubbles: true }));
          } else {
            input.value = val ?? '';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
      });
    }
  }

  function extractBranchPayloadFromForm(formioInstance) {
    const formio = formioInstance || getActiveFormioInstance();
    const rootData = formio?.submission?.data || formio?.data || window.form?.data || {};
    const targetData = rootData.div2?.div1 || (rootData.div2?.branchCode || rootData.div2?.branch ? rootData.div2 : rootData);
    const payload = JSON.parse(JSON.stringify(targetData || {}));

    const modalBody = document.getElementById('branchEditorBody') || document.querySelector('.branch-module-scope .gz-tb-card');
    if (modalBody) {
      modalBody.querySelectorAll('input[name^="data["], select[name^="data["], textarea[name^="data["]').forEach(el => {
        const match = el.name.match(/\[([^\]]+)\]$/);
        if (!match) return;
        const fieldKey = match[1];
        if (['Submit', 'submit', 'close', 'div1', 'div2'].includes(fieldKey)) return;

        if (el.type === 'checkbox') {
          payload[fieldKey] = el.checked;
        } else if (el.type === 'radio') {
          if (el.checked) payload[fieldKey] = el.value;
        } else if (el.type === 'number' || el.inputMode === 'numeric') {
          payload[fieldKey] = el.value !== '' ? Number(el.value) : null;
        } else {
          payload[fieldKey] = el.value;
        }
      });
    }

    if (!payload._id || payload._id === 'null' || payload._id === '') {
      delete payload._id;
    }

    if (!payload.appName && state.filters.appName) {
      payload.appName = state.filters.appName;
    }

    delete payload.Submit;
    delete payload.submit;
    delete payload.close;
    delete payload.div1;
    delete payload.div2;

    return payload;
  }
  
  function resolveBranchDisplayName(record) {
    if (!record || typeof record !== 'object') return '';
    const candidates = [
      record.branchName,
      record.outletName,
      record.name,
      typeof record.branch === 'object' ? (record.branch.name || record.branch.branchName || record.branch.label) : record.branch
    ];
    for (const val of candidates) {
      if (typeof val === 'string' && val.trim() && !['dev', 'prod', 'production', 'uat', 'staging'].includes(val.trim().toLowerCase())) {
        return val.trim();
      }
    }
    return record.branchCode || '';
  }

  window.openBranchModal = async function(branchId) {
    const cachedBranch = currentLoadedBranches.find(b => String(b._id) === String(branchId));
    if (!cachedBranch) return;

    mountEditorToModal();

    document.querySelectorAll('#branchTableBody tr').forEach(tr => {
      tr.classList.toggle('bm-row-selected', tr.getAttribute('data-id') === String(branchId));
    });

    const modal = document.getElementById('branchEditorModal');
    const titleEl = modal?.querySelector('#modalBranchTitle') || document.getElementById('modalBranchTitle');
    const subEl = modal?.querySelector('#modalBranchSub') || document.getElementById('modalBranchSub');

    const initialName = resolveBranchDisplayName(cachedBranch) || 'Edit Branch';
    if (titleEl) titleEl.textContent = initialName;
    if (subEl) subEl.textContent = `Code: ${cachedBranch.branchCode || '-'} • ${cachedBranch.country || 'Singapore'}`;

    hydrateBranchFormData(cachedBranch);
    modal?.classList.add('show');

    try {
      const url = `${API_CONFIG.origin}${API_CONFIG.itemEndpoint}?id=${encodeURIComponent(branchId)}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: API_CONFIG.headers
      });

      if (res.ok) {
        const json = await res.json();
        const fetched = json?.data && !Array.isArray(json.data)
          ? json.data
          : (Array.isArray(json?.data) ? json.data[0] : (Array.isArray(json) ? json[0] : json));

        if (fetched && String(fetched._id) === String(branchId)) {
          const merged = Object.assign({}, cachedBranch, fetched);
          const mergedName = resolveBranchDisplayName(merged) || initialName;
          if (titleEl) titleEl.textContent = mergedName;
          if (subEl) subEl.textContent = `Code: ${merged.branchCode || '-'} • ${merged.country || 'Singapore'}`;
          hydrateBranchFormData(merged);
        }
      }
    } catch (err) {
      console.warn('Background branch detail fetch skipped:', err);
    }
  };

  window.openNewBranchModal = function() {
    mountEditorToModal();
    document.querySelectorAll('#branchTableBody tr').forEach(tr => tr.classList.remove('bm-row-selected'));

    const modal = document.getElementById('branchEditorModal');
    const titleEl = modal?.querySelector('#modalBranchTitle') || document.getElementById('modalBranchTitle');
    const subEl = modal?.querySelector('#modalBranchSub') || document.getElementById('modalBranchSub');
    if (titleEl) titleEl.textContent = 'Add New Branch / Outlet';
    if (subEl) subEl.textContent = 'Configure outlet details, location, and POS tax settings';

    const emptyRecord = {
      _id: null,
      appName: state.filters.appName || '',
      branchCode: '',
      branch: '',
      country: 'Singapore',
      city: '',
      address: '',
      unitNo: '',
      postalCode: '',
      phone: '',
      email: '',
      currency: 'SGD',
      taxRate: 9,
      serviceCharge: 10,
      operatingHours: '',
      status: 'active'
    };

    hydrateBranchFormData(emptyRecord);
    modal?.classList.add('show');
  };

  window.closeBranchModal = function() {
    const modal = document.getElementById('branchEditorModal');
    if (modal) modal.classList.remove('show');
    document.querySelectorAll('#branchTableBody tr').forEach(tr => tr.classList.remove('bm-row-selected'));
  };

  window.saveBranchSubmission = async function(formioInstance) {
    if (isSaving) return;
    const formio = formioInstance || getActiveFormioInstance();

    if (formio && typeof formio.checkValidity === 'function') {
      const currentData = formio.submission?.data || {};
      if (!formio.checkValidity(currentData, true)) {
        if (typeof formio.showErrors === 'function') formio.showErrors();
        return;
      }
    }

    isSaving = true;
    const submitBtn = document.querySelector('.bm-modal-body .formio-component-Submit button, .bm-modal-body button[name*="[Submit]"], .bm-modal-body button[name*="[submit]"]');
    const originalBtnText = submitBtn ? submitBtn.textContent : 'Save Branch';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving...';
    }

    try {
      const payload = extractBranchPayloadFromForm(formio);

      const url = `${API_CONFIG.origin}${API_CONFIG.itemEndpoint}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: API_CONFIG.headers,
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }

      window.closeBranchModal();
      await loadFilterDropdowns();
      await fetchBranches();
    } catch (err) {
      console.error('Failed to save branch:', err);
      alert(`Error saving branch: ${err.message}`);
    } finally {
      isSaving = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalBtnText;
      }
    }
  };

  window.applyBranchFilters = function() {
    state.filters.country = document.getElementById('branchCountryFilter')?.value || '';
    state.filters.status = document.getElementById('branchStatusFilter')?.value || '';
    state.filters.search = document.getElementById('branchSearchInput')?.value.trim() || '';
    state.currentPage = 1;
    fetchBranches();
  };

  window.changeBranchPageSize = function(val) {
    state.pageLength = parseInt(val, 10);
    state.currentPage = 1;
    fetchBranches();
  };

  window.openBranchColumnModal = function() {
    const box = document.getElementById('branchColumnCheckboxes');
    if (!box) return;
    box.innerHTML = '';

    COLUMN_DEFINITIONS.forEach(col => {
      const label = document.createElement('label');
      label.className = 'bm-checkbox-item';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = col.key;
      cb.checked = selectedColumns.includes(col.key);

      label.appendChild(cb);
      label.appendChild(document.createTextNode(col.label));
      box.appendChild(label);
    });

    document.getElementById('branchColumnModal')?.classList.add('show');
  };

  window.closeBranchColumnModal = function() {
    document.getElementById('branchColumnModal')?.classList.remove('show');
  };

  window.saveBranchColumnSettings = function() {
    const checked = Array.from(document.querySelectorAll('#branchColumnCheckboxes input:checked')).map(c => c.value);
    if (!checked.length) {
      alert('Please select at least one column.');
      return;
    }
    selectedColumns = checked;
    localStorage.setItem('branchTableColumns', JSON.stringify(selectedColumns));
    window.closeBranchColumnModal();
    renderTableHeader();
    fetchBranches();
  };

  window.exportBranchCSV = function() {
    if (!currentLoadedBranches.length) {
      alert('No branch records loaded to export.');
      return;
    }
    const cols = COLUMN_DEFINITIONS.filter(c => selectedColumns.includes(c.key));
    const headerRow = cols.map(c => `"${c.label}"`).join(',');
    const rows = currentLoadedBranches.map(b => {
      return cols.map(c => {
        let val = getNestedValue(b, c.key) ?? '';
        return `"${String(val).replace(/"/g, '""')}"`;
      }).join(',');
    });

    const csvBlob = new Blob(['\uFEFF' + [headerRow, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(csvBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Branches_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  function initEventDelegation() {
    if (window._branchDelegationBound) return;
    window._branchDelegationBound = true;

    document.addEventListener('click', function(e) {
      if (e.target && e.target.id === 'branchEditorModal') {
        if (typeof window.closeBranchModal === 'function') window.closeBranchModal();
        return;
      }

      const actionTarget = e.target.closest('.branch-module-scope [data-action]');
      if (!actionTarget) return;

      const action = actionTarget.getAttribute('data-action');

      switch (action) {
        case 'new-branch':
          e.preventDefault();
          if (typeof window.openNewBranchModal === 'function') window.openNewBranchModal();
          break;

        case 'export-csv':
          e.preventDefault();
          if (typeof window.exportBranchCSV === 'function') window.exportBranchCSV();
          break;

        case 'open-columns':
          e.preventDefault();
          if (typeof window.openBranchColumnModal === 'function') window.openBranchColumnModal();
          break;

        case 'close-columns':
          e.preventDefault();
          if (typeof window.closeBranchColumnModal === 'function') window.closeBranchColumnModal();
          break;

        case 'save-columns':
          e.preventDefault();
          if (typeof window.saveBranchColumnSettings === 'function') window.saveBranchColumnSettings();
          break;

        case 'close-editor':
          e.preventDefault();
          if (typeof window.closeBranchModal === 'function') window.closeBranchModal();
          break;

        case 'apply-filter':
          e.preventDefault();
          if (typeof window.applyBranchFilters === 'function') window.applyBranchFilters();
          break;

        case 'go-page':
          e.preventDefault();
          const page = parseInt(actionTarget.getAttribute('data-page'), 10);
          if (!isNaN(page)) {
            state.currentPage = page;
            if (typeof window.fetchBranches === 'function') window.fetchBranches();
          }
          break;
      }
    });

    document.addEventListener('change', function(e) {
      if (e.target && e.target.matches('.branch-module-scope [data-action="change-page-size"]')) {
        if (typeof window.changeBranchPageSize === 'function') window.changeBranchPageSize(e.target.value);
      }
    });

    document.addEventListener('keydown', function(e) {
      if (e.target && e.target.id === 'branchSearchInput' && e.key === 'Enter') {
        e.preventDefault();
        if (typeof window.applyBranchFilters === 'function') window.applyBranchFilters();
      }
      if (e.key === 'Escape') {
        if (typeof window.closeBranchModal === 'function') window.closeBranchModal();
        if (typeof window.closeBranchColumnModal === 'function') window.closeBranchColumnModal();
      }
    });
  }

  function initModule() {
    initEventDelegation();
    mountEditorToModal();
    loadFilterDropdowns();
    renderTableHeader();
    fetchBranches();

    if (window._branchMountInterval) clearInterval(window._branchMountInterval);
    window._branchMountInterval = setInterval(mountEditorToModal, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initModule);
  } else {
    setTimeout(initModule, 50);
  }
})();
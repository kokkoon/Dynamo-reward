(function() {
  const API_CONFIG = {
    origin: window.form?.data?.origin || window.location.origin,
    endpoint: '/endpoint/slides',
    saveEndpoint: '/endpoint/slides/save',
    headers: {
      'Content-Type': 'application/json',
      'tenant': 'dynamo',
      'Authorization': 'Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg'
    }
  };

  const COLUMN_DEFINITIONS = [
    {
      key: 'topicNumber',
      label: 'Topic No.',
      sortable: true,
      default: true,
      formatter: (val, row) => {
        const num = val ?? row.topicNo ?? '-';
        return `<span class="mm-badge" style="background:#f1f5f9; color:#475569; border:1px solid #cbd5e1; font-weight:600;">${num}</span>`;
      }
    },
    {
      key: 'sliderBackground',
      label: 'Slide Preview',
      sortable: false,
      default: true,
      formatter: (val, row) => {
        if (!val) return '<div class="mm-thumb-placeholder">🖼</div>';
        const fileObj = Array.isArray(val) ? val[0] : val;
        const src = fileObj?.url || (fileObj?.data ? `data:${fileObj.type || 'image/png'};base64,${fileObj.data}` : (typeof val === 'string' ? val : ''));
        return src 
          ? `<img src="${src}" class="mm-slide-thumb" alt="${row.title || 'Slide'}">` 
          : '<div class="mm-thumb-placeholder">🖼</div>';
      }
    },
    {
      key: 'title',
      label: 'Title',
      sortable: true,
      default: true,
      formatter: (val) => `<strong>${val || 'Untitled Slide'}</strong>`
    },
    {
      key: 'body',
      label: 'Body',
      sortable: false,
      default: false,
      formatter: (val) => `<span style="color:#64748b; font-size:0.85rem;">${val || '-'}</span>`
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      default: true,
      formatter: (val) => {
        const isActive = (val || '').toLowerCase() === 'active';
        return `<span class="mm-badge ${isActive ? 'mm-badge-success' : 'mm-badge-danger'}">${isActive ? 'Active' : 'Inactive'}</span>`;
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
      key: '_id',
      label: 'Action',
      sortable: false,
      default: true,
      formatter: (val) => {
        return `
          <button type="button" class="mm-btn mm-btn-secondary btn-edit-slide" data-id="${val}" style="padding:4px 8px; font-size:0.8rem;">
            Edit
          </button>
        `;
      }
    }
  ];

  let selectedColumns = JSON.parse(localStorage.getItem('slideTableColumns')) || 
    COLUMN_DEFINITIONS.filter(c => c.default).map(c => c.key);

  let state = {
    currentPage: 1,
    pageLength: 15,
    totalCount: 0,
    sortBy: 'topicNumber',
    sortOrder: 1,
    filters: {
      status: '',
      search: ''
    }
  };

  let currentLoadedSlides = [];
  let formioEventsBound = false;

  function getNestedValue(obj, path) {
    return path.split('.').reduce((acc, part) => acc && acc[part], obj);
  }

  function getActiveFormioInstance() {
    // 1. Studio / UAT check (if Formio.forms is populated)
    if (window.Formio && window.Formio.forms) {
      const forms = Object.values(window.Formio.forms);
      const target = forms.find(f => f && typeof f.setSubmission === 'function' && (f.getComponent?.('div1') || f.getComponent?.('sliderBackground') || f.getComponent?.('topicNumber')));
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
    const anyInput = document.querySelector('.gz-tb-card input[name^="data["], .formio-component-topicNumber input, .formio-component-title input');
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
      formio.on('customEvent', function(event) {
        if (event.type === 'onSubmit' || event.type === 'saveSlide') {
          handleSlideSave();
        }
      });
      formio.on('submit', function() {
        handleSlideSave();
      });
      formioEventsBound = true;
    }
  }

  async function fetchSlidesData() {
    const tbody = document.getElementById('slideTableBody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" class="mm-loading-overlay">Loading slides catalog...</td></tr>`;

    const payload = {
      pageNo: state.currentPage,
      pageLength: state.pageLength,
      branch: window.formio?.data?.branch || window.form?.data?.branch || "",
      startDate: window.formio?.data?.startDate || window.form?.data?.startDate,
      endDate: window.formio?.data?.endDate || window.form?.data?.endDate,
      sortBy: state.sortBy === 'topicNumber' ? 'topicNo' : state.sortBy,
      sortOrder: state.sortOrder
    };

    if (state.filters.search) payload.search = state.filters.search;
    if (state.filters.status) payload.status = state.filters.status;

    try {
      const url = `${API_CONFIG.origin}${API_CONFIG.endpoint}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: API_CONFIG.headers,
        body: JSON.stringify(payload)
      });

      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const json = await res.json();

      currentLoadedSlides = Array.isArray(json.data) ? json.data : (Array.isArray(json) ? json : []);
      state.totalCount = json.total || json.recordsTotal || currentLoadedSlides.length;

      renderTableBody(currentLoadedSlides);
      renderPagination();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" style="color: #ef4444; text-align: center; padding: 20px;">Failed to load slides: ${err.message}</td></tr>`;
    }
  }

  window.fetchSlidesData = fetchSlidesData;

  function renderTableHeader() {
    const tr = document.getElementById('slideTableHeaders');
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
    fetchSlidesData();
  }

  function renderTableBody(data) {
    const tbody = document.getElementById('slideTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!data.length) {
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" class="mm-loading-overlay">No slides match your search criteria.</td></tr>`;
      return;
    }

    data.forEach(row => {
      const tr = document.createElement('tr');
      tr.setAttribute('data-id', row._id);
      tr.title = 'Click to edit slide';
      tr.onclick = (e) => {
        if (e.target.closest('.btn-edit-slide')) return;
        window.openSlideDrawer(row._id);
      };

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

    tbody.querySelectorAll('.btn-edit-slide').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        window.openSlideDrawer(btn.getAttribute('data-id'));
      };
    });
  }

  function renderPagination() {
    const totalPages = Math.ceil(state.totalCount / state.pageLength) || 1;
    const pagination = document.getElementById('slidePaginationControls');
    const summary = document.getElementById('slideRecordSummary');
    if (!pagination || !summary) return;

    const startIdx = state.totalCount === 0 ? 0 : (state.currentPage - 1) * state.pageLength + 1;
    const endIdx = Math.min(state.currentPage * state.pageLength, state.totalCount);
    summary.textContent = `Showing ${startIdx}-${endIdx} of ${state.totalCount}`;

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
    const drawerBody = document.getElementById('slideDrawerBody');
    if (!drawerBody) return;

    const cardEl = document.querySelector('.slides-module-scope > [ref="nested-div2"] > .gz-tb-card') ||
                   document.querySelector('.slides-module-scope > .gz-tb-card') ||
                   document.querySelector('.slides-module-scope > .formio-component-div1') ||
                   document.querySelector('.slides-module-scope .gz-tb-card');

    if (cardEl && !drawerBody.contains(cardEl)) {
      drawerBody.appendChild(cardEl);
      cardEl.classList.remove('hidden');
    }

    // Intercept Form.io close button navigation
    const closeBtn = document.querySelector('.mm-drawer-body button[name*="[close]"], .mm-drawer-body .formio-component-close button');
    if (closeBtn && !closeBtn.dataset.drawerBound) {
      closeBtn.type = 'button';
      closeBtn.onclick = function(e) {
        e.preventDefault();
        e.stopPropagation();
        window.closeSlideDrawer();
      };
      closeBtn.dataset.drawerBound = 'true';
    }

    // Intercept Form.io submit button in production if Formio customEvent isn't firing
    const submitBtn = document.querySelector('.mm-drawer-body button[name*="[submit]"], .mm-drawer-body .formio-component-submit button');
    if (submitBtn && !submitBtn.dataset.submitBound) {
      submitBtn.onclick = function(e) {
        if (!getActiveFormioInstance()) {
          e.preventDefault();
          e.stopPropagation();
          handleSlideSave();
        }
      };
      submitBtn.dataset.submitBound = 'true';
    }

    bindFormioEvents();
  }

  function hydrateSlideFormData(slideData) {
    const clonedData = JSON.parse(JSON.stringify(slideData));
    const topicVal = clonedData.topicNumber ?? clonedData.topicNo ?? '';

    const payload = {
      _id: clonedData._id || null,
      sid: clonedData.sid ?? null,
      topicNumber: topicVal !== null && topicVal !== '' ? Number(topicVal) : null,
      title: clonedData.title || '',
      body: clonedData.body || '',
      status: clonedData.status || 'active',
      sliderBackground: Array.isArray(clonedData.sliderBackground) ? clonedData.sliderBackground : []
    };

    const formio = getActiveFormioInstance();

    // 1. Primary: Native Form.io Webform controller found (Studio & DOM-attached Webform)
    if (formio && typeof formio.setSubmission === 'function') {
      const currentData = JSON.parse(JSON.stringify(formio.submission?.data || {}));
      if (currentData.div2 && typeof currentData.div2 === 'object') {
        currentData.div2.div1 = payload;
        formio.setSubmission({ data: currentData });
      } else {
        formio.setSubmission({ data: payload });
      }

      // Safely reset file preview when sliderBackground is empty (without overwriting fileComp.empty)
      const fileComp = formio.getComponent?.('sliderBackground') || formio.getComponent?.('div1')?.getComponent?.('sliderBackground');
      if (fileComp && payload.sliderBackground.length === 0) {
        fileComp.setValue([], { modified: false });
        if (typeof fileComp.redraw === 'function') fileComp.redraw();
      }
      return;
    }

    // 2. Secondary: Production React wrapper fallback (window.form is plain data object)
    if (window.form && window.form.data) {
      const slideKeys = ['_id', 'sid', 'topicNumber', 'topicNo', 'title', 'body', 'status', 'sliderBackground'];
      if (window.form.data.div2?.div1) {
        slideKeys.forEach(k => delete window.form.data.div2.div1[k]);
        Object.assign(window.form.data.div2.div1, payload);
      } else {
        slideKeys.forEach(k => delete window.form.data[k]);
        Object.assign(window.form.data, payload);
      }
    }

    // Trigger React Formio wrapper onChange prop so File & Radio components re-render
    const formWrapper = document.querySelector('.formio-form')?.parentElement;
    if (formWrapper) {
      const reactPropsKey = Object.keys(formWrapper).find(k => k.startsWith('__reactProps$') || k.startsWith('__reactEventHandlers$'));
      if (reactPropsKey && typeof formWrapper[reactPropsKey]?.onChange === 'function') {
        formWrapper[reactPropsKey].onChange({ data: window.form?.data || { div2: { div1: payload } } });
      }
    }

    // Fallback DOM cleanup for the file preview thumbnail if sliderBackground is empty
    const drawer = document.getElementById('slideDrawer') || document.querySelector('.gz-tb-card');
    if (drawer && payload.sliderBackground.length === 0) {
      const fileWrapper = drawer.querySelector('.formio-component-sliderBackground');
      if (fileWrapper) {
        fileWrapper.querySelectorAll('.list-group-item, .file-row, img').forEach(el => el.remove());
      }
    }

    // 3. Tertiary fallback: Direct DOM input population
    if (drawer) {
      ['topicNumber', 'title', 'body', '_id'].forEach(key => {
        const val = payload[key];
        const input = drawer.querySelector(`[name="data[div2][div1][${key}]"], [name="data[${key}]"]`);
        if (input) {
          input.value = val ?? '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });

      drawer.querySelectorAll('input[name*="[status]"]').forEach(r => {
        r.checked = (r.value === payload.status);
        if (r.checked) {
          r.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
    }
  }

  window.openSlideDrawer = function(slideId) {
    const item = currentLoadedSlides.find(s => String(s._id) === String(slideId));
    if (!item) return;

    mountEditorToDrawer();

    document.querySelectorAll('#slideTableBody tr').forEach(tr => {
      tr.classList.toggle('mm-row-selected', tr.getAttribute('data-id') === String(slideId));
    });

    const titleEl = document.getElementById('drawerSlideTitle');
    const subEl = document.getElementById('drawerSlideSub');
    if (titleEl) titleEl.textContent = item.title || 'Edit Slide';
    if (subEl) subEl.textContent = `Topic No: ${item.topicNumber ?? item.topicNo ?? '-'} • SID: #${item.sid ?? '-'}`;

    hydrateSlideFormData(item);

    document.getElementById('slideDrawerBackdrop')?.classList.add('show');
    document.getElementById('slideDrawer')?.classList.add('show');
  };

  window.openNewSlide = function() {
    mountEditorToDrawer();

    document.querySelectorAll('#slideTableBody tr').forEach(tr => tr.classList.remove('mm-row-selected'));

    const titleEl = document.getElementById('drawerSlideTitle');
    const subEl = document.getElementById('drawerSlideSub');
    if (titleEl) titleEl.textContent = 'Create New Slide';
    if (subEl) subEl.textContent = 'Specify display order, title headline, and banner media';

    const highestTopic = currentLoadedSlides.reduce((max, s) => {
      const num = parseInt(s.topicNumber ?? s.topicNo, 10);
      return !isNaN(num) ? Math.max(max, num) : max;
    }, 0);

    const emptyRecord = {
      _id: null,
      topicNumber: highestTopic + 1,
      title: '',
      body: '',
      status: 'active',
      sliderBackground: []
    };

    hydrateSlideFormData(emptyRecord);

    document.getElementById('slideDrawerBackdrop')?.classList.add('show');
    document.getElementById('slideDrawer')?.classList.add('show');
  };

  window.closeSlideDrawer = function() {
    const backdrop = document.getElementById('slideDrawerBackdrop');
    const drawer = document.getElementById('slideDrawer');
    if (backdrop) backdrop.classList.remove('show');
    if (drawer) drawer.classList.remove('show');
    document.querySelectorAll('#slideTableBody tr').forEach(tr => tr.classList.remove('mm-row-selected'));
  };

  window.applySlideFilters = function() {
    state.filters.status = document.getElementById('slideStatusFilter')?.value || '';
    state.filters.search = document.getElementById('slideSearchInput')?.value.trim() || '';

    const sortVal = document.getElementById('slideSortFilter')?.value;
    if (sortVal) {
      const parts = sortVal.split('_');
      state.sortBy = parts[0];
      state.sortOrder = parts[1] === 'desc' ? -1 : 1;
    }

    state.currentPage = 1;
    renderTableHeader();
    fetchSlidesData();
  };

  window.exportSlideCSV = function() {
    if (!currentLoadedSlides.length) {
      alert('No slides available to export.');
      return;
    }
    const cols = COLUMN_DEFINITIONS.filter(c => selectedColumns.includes(c.key) && c.key !== 'sliderBackground' && c.key !== '_id');
    const headerRow = cols.map(c => `"${c.label}"`).join(',');
    const rows = currentLoadedSlides.map(slide => {
      return cols.map(c => {
        let val = getNestedValue(slide, c.key) ?? (c.key === 'topicNumber' ? slide.topicNo : '');
        return `"${String(val ?? '').replace(/"/g, '""')}"`;
      }).join(',');
    });

    const csvBlob = new Blob(['\uFEFF' + [headerRow, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(csvBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Slides_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  window.openSlideColumnModal = function() {
    const box = document.getElementById('slideColumnCheckboxes');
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

    const modal = document.getElementById('slideColumnModal');
    if (modal) {
      modal.classList.add('show');
      modal.style.display = 'flex';
    }
  };

  window.closeSlideColumnModal = function() {
    const modal = document.getElementById('slideColumnModal');
    if (modal) {
      modal.classList.remove('show');
      modal.style.display = 'none';
    }
  };

  window.saveSlideColumnSettings = function() {
    const checked = Array.from(document.querySelectorAll('#slideColumnCheckboxes input:checked')).map(c => c.value);
    if (!checked.length) {
      alert('Please select at least one column.');
      return;
    }
    selectedColumns = checked;
    localStorage.setItem('slideTableColumns', JSON.stringify(selectedColumns));
    window.closeSlideColumnModal();
    renderTableHeader();
    fetchSlidesData();
  };

  async function handleSlideSave() {
    const formio = getActiveFormioInstance();
    const rootData = formio?.submission?.data || formio?.data || window.form?.data || {};
    const div1Data = rootData.div2?.div1 || rootData;

    const rawId = div1Data._id || document.querySelector('.gz-tb-card input[name*="[_id]"]')?.value || null;
    const slideId = rawId && rawId !== 'null' && rawId !== '' ? rawId : null;

    const topicNumberVal = div1Data.topicNumber !== undefined && div1Data.topicNumber !== '' && div1Data.topicNumber !== null
      ? div1Data.topicNumber 
      : document.querySelector('.gz-tb-card input[name*="[topicNumber]"]')?.value;

    const payload = {
      ...(slideId ? { _id: slideId } : {}),
      topicNumber: topicNumberVal !== '' && topicNumberVal !== null && topicNumberVal !== undefined ? Number(topicNumberVal) : null,
      topicNo: topicNumberVal !== '' && topicNumberVal !== null && topicNumberVal !== undefined ? String(topicNumberVal) : '',
      title: div1Data.title || document.querySelector('.gz-tb-card input[name*="[title]"]')?.value || '',
      body: div1Data.body || document.querySelector('.gz-tb-card input[name*="[body]"]')?.value || '',
      status: div1Data.status || document.querySelector('.gz-tb-card input[name*="[status]"]:checked')?.value || 'active',
      sliderBackground: Array.isArray(div1Data.sliderBackground) ? div1Data.sliderBackground : []
    };

    try {
      const res = await fetch(`${API_CONFIG.origin}${API_CONFIG.saveEndpoint}`, {
        method: 'POST',
        headers: API_CONFIG.headers,
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        window.closeSlideDrawer();
        fetchSlidesData();
      } else {
        alert('Failed to save slide document. Please check required fields.');
      }
    } catch (err) {
      console.error('Error saving slide:', err);
    }
  }

  function initEventDelegation() {
    document.addEventListener('click', function(e) {
      const actionTarget = e.target.closest('[data-action]');
      if (!actionTarget) return;

      const action = actionTarget.getAttribute('data-action');

      switch (action) {
        case 'new-slide':
          e.preventDefault();
          window.openNewSlide();
          break;

        case 'export-csv':
          e.preventDefault();
          window.exportSlideCSV();
          break;

        case 'open-columns':
          e.preventDefault();
          window.openSlideColumnModal();
          break;

        case 'close-columns':
          e.preventDefault();
          window.closeSlideColumnModal();
          break;

        case 'save-columns':
          e.preventDefault();
          window.saveSlideColumnSettings();
          break;

        case 'close-drawer':
          e.preventDefault();
          window.closeSlideDrawer();
          break;

        case 'apply-filter':
          e.preventDefault();
          window.applySlideFilters();
          break;

        case 'reset-filter':
          e.preventDefault();
          document.getElementById('slideStatusFilter').value = '';
          document.getElementById('slideSortFilter').value = 'topicNo_asc';
          document.getElementById('slideSearchInput').value = '';
          window.applySlideFilters();
          break;

        case 'go-page':
          e.preventDefault();
          const page = parseInt(actionTarget.getAttribute('data-page'), 10);
          if (!isNaN(page)) {
            state.currentPage = page;
            fetchSlidesData();
          }
          break;
      }
    });

    document.addEventListener('change', function(e) {
      if (e.target && e.target.matches('[data-action="change-page-size"]')) {
        state.pageLength = parseInt(e.target.value, 10);
        state.currentPage = 1;
        fetchSlidesData();
      }
    });

    document.addEventListener('keydown', function(e) {
      if (e.target && e.target.id === 'slideSearchInput' && e.key === 'Enter') {
        e.preventDefault();
        window.applySlideFilters();
      }
    });
  }

  function initModule() {
    initEventDelegation();
    mountEditorToDrawer();
    renderTableHeader();
    fetchSlidesData();

    setInterval(mountEditorToDrawer, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initModule);
  } else {
    setTimeout(initModule, 50);
  }
})();
(function() {
  const API_CONFIG = {
    origin: window.form.data.origin,
    endpoint: '/endpoint/orders',
    headers: {
      'Content-Type': 'application/json',
      'tenant': 'dynamo',
      'Authorization': 'Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg'
    }
  };

  const COLUMN_DEFINITIONS = [
    { key: 'orderNo', label: 'Order No', sortable: true, default: true },
    { key: 'tableNo', label: 'Table No', sortable: true, default: true },
    { key: 'branch', label: 'Branch', sortable: true, default: true },
    { 
      key: 'createdTime', 
      label: 'Date & Time', 
      sortable: true, 
      default: true,
      formatter: (val) => val ? new Date(val).toLocaleString() : '-' 
    },
    { 
      key: 'status', 
      label: 'Status', 
      sortable: false, 
      default: true,
      formatter: (val) => `<span class="om-badge om-badge-info">${val || '-'}</span>`
    },
    { 
      key: 'paymentStatus', 
      label: 'Payment', 
      sortable: false, 
      default: true,
      formatter: (val) => `<span class="om-badge om-badge-success">${val || '-'}</span>`
    },
    { 
      key: 'billing.grandTotal', 
      label: 'Grand Total', 
      sortable: false, 
      default: true,
      formatter: (_, row) => row.billing?.grandTotal?.toLocaleString() ?? '0'
    },
    { key: 'orderMode', label: 'Order Mode', sortable: false, default: false },
    { key: 'terminal', label: 'Terminal', sortable: false, default: false },
    { key: 'roundNo', label: 'Round', sortable: false, default: false },
    { key: 'createdBy', label: 'Created By', sortable: false, default: false }
  ];

  let selectedColumns = JSON.parse(localStorage.getItem('orderTableColumns')) || 
    COLUMN_DEFINITIONS.filter(c => c.default).map(c => c.key);

  let state = {
    currentPage: 1,
    pageLength: 10,
    totalCount: 0,
    sortBy: 'createdTime',
    sortOrder: -1,
    filters: {
      branch: '',
      startDate: '',
      endDate: '',
      search: ''
    }
  };

  let datePickerInstance = null;
  
  function buildMatchStage(_var) {
    const match = {
      "$expr": {
        "$cond": {
          "if": { "$eq": [_var.branch, ""] },
          "then": true,
          "else": { "$eq": ["$branch", _var.branch] }
        }
      },
      "$or": [
        { "orderNo": { "$regex": _var.search, "$options": "i" } },
        { "tableNo": { "$regex": _var.search, "$options": "i" } }
      ]
    };

    // Only inject createdTime filter if dates are specified
    if (_var.startDate || _var.endDate) {
      match.createdTime = {};
      if (_var.startDate) match.createdTime.$gte = _var.startDate;
      if (_var.endDate) match.createdTime.$lte = _var.endDate;
    }

    return match;
  }
  
  window.clearDateRange = function() {
    if (datePickerInstance) {
      datePickerInstance.clear();
    }
    state.filters.startDate = '';
    state.filters.endDate = '';
    const clearBtn = document.getElementById('clearDateBtn');
    if (clearBtn) clearBtn.style.display = 'none';
  };

  function initDateRangePicker() {
    const today = new Date();
    const lastWeek = new Date();
    lastWeek.setDate(today.getDate() - 7);

    const setDayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
    const setDayEnd = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

    state.filters.startDate = setDayStart(lastWeek).toISOString();
    state.filters.endDate = setDayEnd(today).toISOString();

    datePickerInstance = flatpickr("#dateRangePicker", {
      mode: "range",
      dateFormat: "Y-m-d",
      defaultDate: [lastWeek, today],
      allowInput: false,
      onChange: function(selectedDates) {
        const clearBtn = document.getElementById('clearDateBtn');
        if (selectedDates.length === 2) {
          state.filters.startDate = setDayStart(selectedDates[0]).toISOString();
          state.filters.endDate = setDayEnd(selectedDates[1]).toISOString();
          if (clearBtn) clearBtn.style.display = 'block';
        } else if (selectedDates.length === 1) {
          state.filters.startDate = setDayStart(selectedDates[0]).toISOString();
          state.filters.endDate = setDayEnd(selectedDates[0]).toISOString();
          if (clearBtn) clearBtn.style.display = 'block';
        } else {
          state.filters.startDate = '';
          state.filters.endDate = '';
          if (clearBtn) clearBtn.style.display = 'none';
        }
      }
    });
  }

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

  async function loadBranches() {
    try {
      const branchPipeline = [
        { $match: { branch: { $exists: true, $ne: "" } } },
        { $group: { _id: "$branch" } },
        { $sort: { _id: 1 } }
      ];

      const res = await executeAggregation(branchPipeline);
      const branches = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
      const branchSelect = document.getElementById('branchFilter');

      branchSelect.innerHTML = '<option value="">All Branches</option>';

      branches.forEach(b => {
        const branchName = b._id !== undefined ? b._id : b;
        if (branchName) {
          const opt = document.createElement('option');
          opt.value = branchName;
          opt.textContent = branchName;
          branchSelect.appendChild(opt);
        }
      });
    } catch (err) {
      console.error('Failed to load branches:', err);
    }
  }
  
  let currentLoadedOrders = [];
  let activeSelectedOrder = null;

  function syntaxHighlightJson(jsonObj) {
    const jsonStr = JSON.stringify(jsonObj, null, 2);
    return jsonStr
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(
        /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
        function (match) {
          let cls = 'om-json-number';
          if (/^"/.test(match)) {
            if (/:$/.test(match)) {
              cls = 'om-json-key';
            } else {
              cls = 'om-json-string';
            }
          } else if (/true|false/.test(match)) {
            cls = 'om-json-boolean';
          } else if (/null/.test(match)) {
            cls = 'om-json-null';
          }
          return `<span class="${cls}">${match}</span>`;
        }
      );
  }

  window.openOrderDrawer = function(orderId) {
    const order = currentLoadedOrders.find(o => String(o._id) === String(orderId));
    if (!order) return;

    activeSelectedOrder = order;

    // Highlight row in datatable
    document.querySelectorAll('#tableBody tr').forEach(tr => {
      tr.classList.toggle('om-row-selected', tr.getAttribute('data-id') === String(orderId));
    });

    document.getElementById('drawerOrderTitle').textContent = order.orderNo ? `Order ${order.orderNo}` : 'Order Details';
    document.getElementById('drawerOrderSub').textContent = `ID: ${order._id} • ${order.branch || ''} • Table ${order.tableNo || '-'}`;
    document.getElementById('drawerJsonContent').innerHTML = syntaxHighlightJson(order);

    document.getElementById('orderDrawerBackdrop').classList.add('show');
    document.getElementById('orderDrawer').classList.add('show');
  };

  window.closeOrderDrawer = function() {
    document.getElementById('orderDrawerBackdrop').classList.remove('show');
    document.getElementById('orderDrawer').classList.remove('show');
    document.querySelectorAll('#tableBody tr').forEach(tr => tr.classList.remove('om-row-selected'));
  };

  window.copyOrderJson = function() {
    if (!activeSelectedOrder) return;
    navigator.clipboard.writeText(JSON.stringify(activeSelectedOrder, null, 2)).then(() => {
      const btn = document.getElementById('copyJsonBtn');
      const originalText = btn.textContent;
      btn.textContent = '✓ Copied!';
      setTimeout(() => { btn.textContent = originalText; }, 2000);
    });
  };

  function renderTableHeader() {
    const tr = document.getElementById('tableHeaders');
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
      state.sortOrder = -1;
    }
    renderTableHeader();
    fetchOrders();
  }

  async function fetchOrders() {
    const tbody = document.getElementById('tableBody');
    tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" class="om-loading-overlay">Loading...</td></tr>`;

    const _var = {
      startDate: state.filters.startDate,
      endDate: state.filters.endDate,
      branch: state.filters.branch,
      search: state.filters.search,
      skip: (state.currentPage - 1) * state.pageLength,
      pageLength: state.pageLength
    };

    const pipeline = [
      {
        "$match": buildMatchStage(_var)
      },
      {
        "$sort": {
          [state.sortBy]: state.sortOrder
        }
      },
      {
        "$facet": {
          "data": [
            { "$skip": _var.skip },
            { "$limit": _var.pageLength }
          ],
          "totalCount": [
            { "$count": "count" }
          ]
        }
      },
      {
        "$project": {
          "data": 1,
          "totalCount": {
            "$ifNull": [
              { "$arrayElemAt": ["$totalCount.count", 0] },
              0
            ]
          }
        }
      }
    ];

    try {
      const res = await executeAggregation(pipeline);
      let facetResult = {};
      if (Array.isArray(res?.data) && res.data.length > 0) {
        facetResult = res.data[0];
      } else if (Array.isArray(res) && res.length > 0) {
        facetResult = res[0];
      } else if (res?.data && typeof res.data === 'object') {
        facetResult = res.data;
      }

      const records = Array.isArray(facetResult.data) ? facetResult.data : [];
      state.totalCount = typeof facetResult.totalCount === 'number' ? facetResult.totalCount : 0;

      renderTableBody(records);
      renderPagination();
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" style="color: #ef4444; text-align: center; padding: 20px;">Failed to load data: ${err.message}</td></tr>`;
    }
  }

  function renderTableBody(data) {
    currentLoadedOrders = data; // Keep local reference of loaded data
    const tbody = document.getElementById('tableBody');
    tbody.innerHTML = '';

    if (!data.length) {
      tbody.innerHTML = `<tr><td colspan="${selectedColumns.length}" class="om-loading-overlay">No records found.</td></tr>`;
      return;
    }

    data.forEach(row => {
      const tr = document.createElement('tr');
      tr.setAttribute('data-id', row._id);
      tr.title = 'Click to view complete order JSON';

      // Row click handler triggers the drawer
      tr.onclick = () => window.openOrderDrawer(row._id);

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
    const pagination = document.getElementById('paginationControls');
    const summary = document.getElementById('recordSummary');

    const startIdx = state.totalCount === 0 ? 0 : (state.currentPage - 1) * state.pageLength + 1;
    const endIdx = Math.min(state.currentPage * state.pageLength, state.totalCount);
    summary.textContent = `Showing ${startIdx}-${endIdx} of ${state.totalCount}`;

    pagination.innerHTML = '';

    const createBtn = (text, page, disabled = false, active = false) => {
      const btn = document.createElement('button');
      btn.textContent = text;
      btn.className = `om-btn om-btn-secondary om-page-btn ${active ? 'active' : ''}`;
      btn.disabled = disabled;
      btn.onclick = () => goToPage(page);
      return btn;
    };

    pagination.appendChild(createBtn('‹', state.currentPage - 1, state.currentPage === 1));

    let startPage = Math.max(1, state.currentPage - 2);
    let endPage = Math.min(totalPages, startPage + 4);
    if (endPage - startPage < 4) startPage = Math.max(1, endPage - 4);

    for (let i = startPage; i <= endPage; i++) {
      pagination.appendChild(createBtn(i, i, false, i === state.currentPage));
    }

    pagination.appendChild(createBtn('›', state.currentPage + 1, state.currentPage === totalPages));
  }

  function goToPage(page) {
    state.currentPage = page;
    fetchOrders();
  }
  
  function escapeCsvCell(cellValue) {
    if (cellValue === null || cellValue === undefined) return '""';
    const stringValue = String(cellValue)
      .replace(/<[^>]*>/g, '') // Strip HTML tags (e.g. from badges)
      .trim();
    // Escape double quotes by doubling them
    return `"${stringValue.replace(/"/g, '""')}"`;
  }

  window.exportFilteredCSV = async function() {
    const exportBtn = document.getElementById('exportCsvBtn');
    const originalText = exportBtn ? exportBtn.innerHTML : '';

    try {
      if (exportBtn) {
        exportBtn.disabled = true;
        exportBtn.innerHTML = '⏳ Exporting...';
      }

      const _var = {
        startDate: state.filters.startDate,
        endDate: state.filters.endDate,
        branch: state.filters.branch,
        search: state.filters.search
      };

      const exportPipeline = [
        {
          "$match": buildMatchStage(_var)
        },
        {
          "$sort": {
            [state.sortBy]: state.sortOrder
          }
        }
      ];

      const res = await executeAggregation(exportPipeline);
      const records = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);

      if (!records.length) {
        alert('No data found for the selected filter criteria.');
        return;
      }

      const activeColumns = COLUMN_DEFINITIONS.filter(col => selectedColumns.includes(col.key));
      const headers = activeColumns.map(col => escapeCsvCell(col.label)).join(',');
      const rows = records.map(row => {
        return activeColumns.map(col => {
          let val = getNestedValue(row, col.key);
          if (col.formatter) {
            val = col.formatter(val, row);
          }
          return escapeCsvCell(val);
        }).join(',');
      });

      const csvContent = '\uFEFF' + [headers, ...rows].join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');

      const timestamp = new Date().toISOString().slice(0, 10);
      link.setAttribute('href', downloadUrl);
      link.setAttribute('download', `Orders_Export_${timestamp}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      console.error('CSV Export failed:', err);
      alert('Failed to export CSV: ' + err.message);
    } finally {
      if (exportBtn) {
        exportBtn.disabled = false;
        exportBtn.innerHTML = originalText;
      }
    }
  };

  window.changePageSize = function(size) {
    state.pageLength = parseInt(size, 10);
    state.currentPage = 1;
    fetchOrders();
  };

  window.applyFilters = function() {
    const selectedDates = datePickerInstance ? datePickerInstance.selectedDates : [];

    if (selectedDates.length === 2) {
      const start = new Date(selectedDates[0]);
      start.setHours(0, 0, 0, 0);
      state.filters.startDate = start.toISOString();

      const end = new Date(selectedDates[1]);
      end.setHours(23, 59, 59, 999);
      state.filters.endDate = end.toISOString();
    } else if (selectedDates.length === 1) {
      const start = new Date(selectedDates[0]);
      start.setHours(0, 0, 0, 0);
      state.filters.startDate = start.toISOString();

      const end = new Date(selectedDates[0]);
      end.setHours(23, 59, 59, 999);
      state.filters.endDate = end.toISOString();
    } else {
      // Empty date range: Match all dates
      state.filters.startDate = '';
      state.filters.endDate = '';
    }

    state.filters.branch = document.getElementById('branchFilter').value;
    state.filters.search = document.getElementById('searchInput').value.trim();
    state.currentPage = 1;

    fetchOrders();
  };

  window.openColumnModal = function() {
    const container = document.getElementById('columnCheckboxes');
    container.innerHTML = '';

    COLUMN_DEFINITIONS.forEach(col => {
      const label = document.createElement('label');
      label.className = 'om-checkbox-item';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = col.key;
      checkbox.checked = selectedColumns.includes(col.key);

      label.appendChild(checkbox);
      label.appendChild(document.createTextNode(col.label));
      container.appendChild(label);
    });

    document.getElementById('columnModal').classList.add('show');
  };

  window.closeColumnModal = function() {
    document.getElementById('columnModal').classList.remove('show');
  };

  window.saveColumnSettings = function() {
    const checked = Array.from(document.querySelectorAll('#columnCheckboxes input:checked')).map(cb => cb.value);
    if (checked.length === 0) {
      alert('Please select at least one column.');
      return;
    }
    selectedColumns = checked;
    localStorage.setItem('orderTableColumns', JSON.stringify(selectedColumns));
    window.closeColumnModal();
    renderTableHeader();
    fetchOrders();
  };

  // Initialize
  initDateRangePicker();
  renderTableHeader();
  loadBranches();
  fetchOrders();
})();
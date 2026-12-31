(function() {
  'use strict';

  var GRID_SIZE = 20;
  var CANVAS_WIDTH = 1200;
  var CANVAS_HEIGHT = 760;
  var STORAGE_PREFIX = 'dynamo.branch-layout.v1.';
  var root = null;
  var canvas = null;
  var state = {
    branchId: '',
    branchName: '',
    branchRecord: null,
    items: [],
    selectedId: null,
    selectedVertexIndex: null,
    dirty: false,
    saving: false,
    pointer: null
  };

  var ITEM_PRESETS = {
    'table-2': { type: 'table', namePrefix: 'T', seats: 2, shape: 'square', width: 60, height: 60, diningDurationMins: 60 },
    'table-4': { type: 'table', namePrefix: 'T', seats: 4, shape: 'square', width: 80, height: 80, diningDurationMins: 75 },
    'table-6': { type: 'table', namePrefix: 'T', seats: 6, shape: 'rectangle', width: 120, height: 80, diningDurationMins: 90 },
    'vip-round': { type: 'table', namePrefix: 'VIP-', seats: 6, shape: 'round', width: 120, height: 120, diningDurationMins: 120 },
    booth: { type: 'booth', namePrefix: 'B', seats: 4, shape: 'rectangle', width: 120, height: 60, diningDurationMins: 90 },
    counter: { type: 'counter', namePrefix: 'Prep counter ', counterRole: 'prep', seats: null, shape: 'rectangle', width: 200, height: 60, diningDurationMins: null },
    wall: { type: 'wall', namePrefix: 'Wall', wallType: 'fixed', seats: null, shape: 'rectangle', width: 160, height: 20, diningDurationMins: null },
    entrance: { type: 'entrance', namePrefix: 'Entrance', seats: null, shape: 'rectangle', width: 120, height: 40, diningDurationMins: null },
    'zone-kitchen': { type: 'zone', namePrefix: 'Kitchen ', zoneType: 'kitchen', seats: null, shape: 'rectangle', width: 240, height: 160, diningDurationMins: null },
    'zone-store': { type: 'zone', namePrefix: 'Store ', zoneType: 'store', seats: null, shape: 'rectangle', width: 160, height: 120, diningDurationMins: null },
    'zone-dining': { type: 'zone', namePrefix: 'Dining area ', zoneType: 'dining', seats: null, shape: 'rectangle', width: 240, height: 160, diningDurationMins: null },
    'zone-custom': { type: 'zone', namePrefix: 'Other area ', zoneType: 'custom', seats: null, shape: 'rectangle', width: 200, height: 140, diningDurationMins: null }
  };
  var ZONE_TYPE_LABELS = {
    kitchen: 'Kitchen',
    store: 'Store',
    dining: 'Dining area',
    custom: 'Other area'
  };
  var COUNTER_ROLE_LABELS = {
    prep: 'Food prep',
    drinks: 'Drinks prep',
    pickup: 'Pickup / pass',
    service: 'Service'
  };
  var WALL_TYPE_LABELS = {
    fixed: 'Fixed wall (hard, grey)',
    glass: 'Glass wall (transparent)',
    partition: 'Partition (black)'
  };

  function byId(id) {
    return root.querySelector('#' + id);
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'layout-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
  }

  function snap(value) {
    return Math.max(0, Math.round(value / GRID_SIZE) * GRID_SIZE);
  }

  function getStorageKey(branchId) {
    return STORAGE_PREFIX + encodeURIComponent(branchId.trim());
  }

  function getApiOrigin() {
    var formData = window.form && window.form.data ? window.form.data : {};
    return String(formData.origin || window.location.origin).replace(/\/+$/, '');
  }

  function getApiHeaders(branchRecord) {
    var formData = window.form && window.form.data ? window.form.data : {};
    var headers = {
      'Content-Type': 'application/json'
    };
    var currentBranch = branchRecord || getBranchRecord(formData.branch);
    var tenant = formData.tenant || (currentBranch && currentBranch.tenant) || 'dynamo';
    if (tenant) {
      //headers.tenant = typeof tenant === 'object' ? tenant.name : tenant;
    }
    //if (formData.token) {
      headers.Authorization = "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"; //'Bearer ' + formData.token;
    //}
    return headers;
  }

  async function getResponseError(response) {
    var message = await response.text();
    return message || 'HTTP ' + response.status;
  }

  function setStatus(message, tone) {
    var status = byId('ble-status-message');
    var bar = root.querySelector('.ble-statusbar');
    status.textContent = message;
    if (tone) {
      bar.setAttribute('data-tone', tone);
    } else {
      bar.removeAttribute('data-tone');
    }
  }

  function updateBranchInputs() {
    byId('ble-branch-id').value = state.branchId;
    byId('ble-branch-name').value = state.branchName;
    updateSaveButton();
  }

  function updateSaveButton() {
    var inputId = byId('ble-branch-id').value.trim();
    var activeId = state.branchId.trim();
    var saveButton = byId('ble-save');
    saveButton.disabled = !activeId || inputId !== activeId || state.saving;
    saveButton.setAttribute('aria-label', state.dirty ? 'Save unsaved branch layout' : 'Save branch layout');
  }

  function getPayload() {
    return {
      schemaVersion: 1,
      branch: {
        id: state.branchId.trim(),
        name: state.branchName.trim()
      },
      canvas: {
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        gridSize: GRID_SIZE
      },
      items: state.items.map(function(item) {
        var payloadItem = {
          id: item.id,
          type: item.type,
          name: item.name,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
          rotation: item.rotation,
          shape: item.shape,
          seats: item.seats,
          diningDurationMins: item.diningDurationMins
        };
        if (item.type === 'zone') payloadItem.zoneType = item.zoneType;
        if (item.type === 'zone' && item.shape === 'polygon') {
          payloadItem.points = item.points.map(function(point) {
            return { x: point.x, y: point.y };
          });
        }
        if (item.type === 'counter') payloadItem.counterRole = item.counterRole;
        if (item.type === 'wall') payloadItem.wallType = item.wallType;
        return payloadItem;
      })
    };
  }
  
  window.getBranchLayoutPayload = function () {
    return getPayload();
  };

  function validateLayout() {
    if (!state.branchId.trim()) {
      return 'Enter a branch ID or code before saving.';
    }

    var tableNames = {};
    for (var i = 0; i < state.items.length; i += 1) {
      var item = state.items[i];
      if (!item.name.trim()) {
        return 'Every object needs a label. Select the object and enter one in Properties.';
      }
      if (item.type === 'table' || item.type === 'booth') {
        var tableName = item.name.trim().toLocaleLowerCase();
        if (tableNames[tableName]) {
          return 'Table and booth labels must be unique. Update "' + item.name.trim() + '" before saving.';
        }
        tableNames[tableName] = true;
      }
      if ((item.type === 'table' || item.type === 'booth') &&
          (!Number.isFinite(item.diningDurationMins) || item.diningDurationMins < 1 || item.diningDurationMins > 360)) {
        return 'Dining duration must be between 1 and 360 minutes.';
      }
    }

    return '';
  }

  function setDirty(isDirty) {
    state.dirty = isDirty;
    updateSaveButton();
    if (isDirty) {
      setStatus('Unsaved layout changes. Save the layout to this branch or export the JSON.', '');
    }
  }

  function classForItem(item) {
    if (item.type === 'table' && item.shape === 'round') return 'ble-object-round';
    if (item.type === 'table' && item.shape === 'square') return 'ble-object-square';
    if (item.type === 'booth') return 'ble-object-booth';
    if (item.type === 'counter') return 'ble-object-counter';
    if (item.type === 'wall') return 'ble-object-wall ble-wall-' + item.wallType;
    if (item.type === 'entrance') return 'ble-object-entrance';
    if (item.type === 'zone') return 'ble-object-zone' + (item.shape === 'polygon' ? ' ble-object-polygon' : '');
    return '';
  }

  function renderCanvas() {
    canvas.textContent = '';

    if (!state.items.length) {
      var empty = document.createElement('div');
      empty.className = 'ble-empty-canvas';
      empty.innerHTML = '<span class="material-icons" aria-hidden="true">table_restaurant</span><strong>Your floor plan starts here</strong><span>Add tables, fixtures, or areas from the left panel.</span>';
      canvas.appendChild(empty);
    }

    state.items.slice().sort(function(first, second) {
      return (first.type === 'zone' ? 0 : 1) - (second.type === 'zone' ? 0 : 1);
    }).forEach(function(item) {
      var object = document.createElement('div');
      object.className = 'ble-object ' + classForItem(item);
      if (item.id === state.selectedId) object.classList.add('ble-object-selected');
      object.setAttribute('data-item-id', item.id);
      object.setAttribute('role', 'button');
      object.setAttribute('tabindex', '0');
      object.setAttribute('aria-pressed', item.id === state.selectedId ? 'true' : 'false');
      var ariaLabel = item.name;
      if (item.seats) ariaLabel += ', ' + item.seats + ' seats';
      if (item.type === 'zone') ariaLabel += ', ' + (ZONE_TYPE_LABELS[item.zoneType] || 'Area');
      if (item.type === 'counter') ariaLabel += ', ' + (COUNTER_ROLE_LABELS[item.counterRole] || 'Counter');
      if (item.type === 'wall') ariaLabel += ', ' + (WALL_TYPE_LABELS[item.wallType] || 'Fixed wall');
      object.setAttribute('aria-label', ariaLabel);
      object.style.left = item.x + 'px';
      object.style.top = item.y + 'px';
      object.style.width = item.width + 'px';
      object.style.height = item.height + 'px';
      object.style.transform = 'rotate(' + item.rotation + 'deg)';

      if (item.type === 'zone' && item.shape === 'polygon') {
        var polygonSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        polygonSvg.classList.add('ble-zone-polygon-svg');
        polygonSvg.setAttribute('viewBox', '0 0 1000 1000');
        polygonSvg.setAttribute('preserveAspectRatio', 'none');
        polygonSvg.setAttribute('aria-hidden', 'true');
        var polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        polygon.setAttribute('points', item.points.map(function(point) {
          return (point.x * 1000) + ',' + (point.y * 1000);
        }).join(' '));
        polygonSvg.appendChild(polygon);
        object.appendChild(polygonSvg);
      }

      var name = document.createElement('span');
      name.className = 'ble-object-name';
      name.textContent = item.name;
      object.appendChild(name);

      if (item.seats) {
        var meta = document.createElement('span');
        meta.className = 'ble-object-meta';
        meta.textContent = item.seats + ' seats';
        object.appendChild(meta);
      } else if (item.type === 'zone') {
        var zoneMeta = document.createElement('span');
        zoneMeta.className = 'ble-object-meta';
        var zoneLabel = ZONE_TYPE_LABELS[item.zoneType] || 'Area';
        zoneMeta.textContent = zoneLabel.toUpperCase() + (zoneLabel.toLowerCase().slice(-5) === ' area' ? '' : ' AREA');
        object.appendChild(zoneMeta);
      } else if (item.type === 'counter') {
        var counterMeta = document.createElement('span');
        counterMeta.className = 'ble-object-meta';
        counterMeta.textContent = COUNTER_ROLE_LABELS[item.counterRole] || 'Counter';
        object.appendChild(counterMeta);
      } else if (item.type === 'entrance') {
        var entranceMeta = document.createElement('span');
        entranceMeta.className = 'ble-object-meta';
        entranceMeta.textContent = 'ENTRY';
        object.appendChild(entranceMeta);
      }

      if (item.type === 'zone' && item.shape === 'polygon' && item.id === state.selectedId) {
        item.points.forEach(function(point, index) {
          var vertexHandle = document.createElement('span');
          vertexHandle.className = 'ble-vertex-handle' + (index === state.selectedVertexIndex ? ' ble-vertex-handle-selected' : '');
          vertexHandle.setAttribute('data-vertex-index', String(index));
          vertexHandle.setAttribute('aria-label', 'Polygon corner ' + (index + 1));
          vertexHandle.style.left = (point.x * 100) + '%';
          vertexHandle.style.top = (point.y * 100) + '%';
          object.appendChild(vertexHandle);
        });
      }

      if (item.id === state.selectedId) {
        var resizeHandle = document.createElement('span');
        resizeHandle.className = 'ble-resize-handle';
        resizeHandle.setAttribute('aria-hidden', 'true');
        object.appendChild(resizeHandle);
      }
      canvas.appendChild(object);
    });

    var tableCount = state.items.filter(function(item) {
      return item.type === 'table';
    }).length;
    byId('ble-table-count').textContent = tableCount + (tableCount === 1 ? ' table' : ' tables');
    byId('ble-object-count').textContent = state.items.length + (state.items.length === 1 ? ' object' : ' objects');
    var selected = getSelectedItem();
    byId('ble-rotate').disabled = !selected;
    byId('ble-duplicate').disabled = !selected;
    byId('ble-delete').disabled = !selected;
    renderInspector();
  }

  function getSelectedItem() {
    return state.items.find(function(item) {
      return item.id === state.selectedId;
    }) || null;
  }

  function appendPropertyField(container, labelText, id, type, options) {
    var label = document.createElement('label');
    label.className = 'ble-property-group';
    label.textContent = labelText;
    var control;

    if (type === 'select') {
      control = document.createElement('select');
      options.forEach(function(option) {
        var element = document.createElement('option');
        element.value = option.value;
        element.textContent = option.label;
        control.appendChild(element);
      });
    } else {
      control = document.createElement('input');
      control.type = type;
      if (type === 'number') {
        control.min = options.min;
        control.max = options.max;
        control.step = options.step || '1';
      }
    }

    control.id = id;
    control.setAttribute('data-property', id);
    label.appendChild(control);
    container.appendChild(label);
    return control;
  }

  function renderInspector() {
    var inspector = byId('ble-inspector');
    var subtitle = byId('ble-inspector-subtitle');
    var item = getSelectedItem();
    inspector.textContent = '';

    if (!item) {
      subtitle.textContent = 'Select an object to edit it.';
      var empty = document.createElement('div');
      empty.className = 'ble-inspector-empty';
      empty.innerHTML = '<span class="material-icons" aria-hidden="true">touch_app</span><p>Select a table, fixture, or area on the canvas to see its properties.</p>';
      inspector.appendChild(empty);
      return;
    }

    if (item.type === 'zone') {
      subtitle.textContent = (ZONE_TYPE_LABELS[item.zoneType] || 'Area') + ' zone';
    } else if (item.type === 'counter') {
      subtitle.textContent = (COUNTER_ROLE_LABELS[item.counterRole] || 'Service') + ' counter';
    } else if (item.type === 'wall') {
      subtitle.textContent = WALL_TYPE_LABELS[item.wallType] || 'Fixed wall';
    } else {
      subtitle.textContent = item.type.charAt(0).toUpperCase() + item.type.slice(1);
    }

    var nameInput = appendPropertyField(inspector, 'Label', 'ble-prop-name', 'text');
    nameInput.maxLength = 40;
    nameInput.value = item.name;

    if (item.type === 'table') {
      var tableShape = appendPropertyField(inspector, 'Shape', 'ble-prop-shape', 'select', [
        { value: 'square', label: 'Square' },
        { value: 'round', label: 'Round' },
        { value: 'rectangle', label: 'Rectangle' }
      ]);
      tableShape.value = item.shape;

      var seats = appendPropertyField(inspector, 'Seats', 'ble-prop-seats', 'select', [
        { value: '2', label: '2 seats' },
        { value: '4', label: '4 seats' },
        { value: '6', label: '6 seats' },
        { value: '8', label: '8 seats' },
        { value: '10', label: '10 seats' },
        { value: '12', label: '12 seats' }
      ]);
      seats.value = String(item.seats);

      var duration = appendPropertyField(inspector, 'Default dining duration (minutes)', 'ble-prop-duration', 'number', {
        min: 1,
        max: 360
      });
      duration.value = item.diningDurationMins;
    }

    if (item.type === 'zone') {
      var zoneType = appendPropertyField(inspector, 'Area type', 'ble-prop-zone-type', 'select', Object.keys(ZONE_TYPE_LABELS).map(function(value) {
        return { value: value, label: ZONE_TYPE_LABELS[value] };
      }));
      zoneType.value = item.zoneType;
    }

    if (item.type === 'counter') {
      var counterRole = appendPropertyField(inspector, 'Counter role', 'ble-prop-counter-role', 'select', Object.keys(COUNTER_ROLE_LABELS).map(function(value) {
        return { value: value, label: COUNTER_ROLE_LABELS[value] };
      }));
      counterRole.value = item.counterRole;
    }

    if (item.type === 'wall') {
      var wallType = appendPropertyField(inspector, 'Wall type', 'ble-prop-wall-type', 'select', Object.keys(WALL_TYPE_LABELS).map(function(value) {
        return { value: value, label: WALL_TYPE_LABELS[value] };
      }));
      wallType.value = item.wallType;
    }

    if (item.type === 'zone') {
      var zoneShape = appendPropertyField(inspector, 'Area shape', 'ble-prop-zone-shape', 'select', [
        { value: 'rectangle', label: 'Rectangle' },
        { value: 'polygon', label: 'Polygon' }
      ]);
      zoneShape.value = item.shape;

      if (item.shape === 'polygon') {
        var vertexActions = document.createElement('div');
        vertexActions.className = 'ble-polygon-actions';
        var addVertexButton = document.createElement('button');
        addVertexButton.id = 'ble-add-vertex';
        addVertexButton.type = 'button';
        addVertexButton.className = 'ble-button ble-button-secondary';
        addVertexButton.textContent = 'Add corner';
        addVertexButton.disabled = item.points.length >= 12;
        var removeVertexButton = document.createElement('button');
        removeVertexButton.id = 'ble-remove-vertex';
        removeVertexButton.type = 'button';
        removeVertexButton.className = 'ble-button ble-button-secondary';
        removeVertexButton.textContent = 'Remove selected';
        removeVertexButton.disabled = item.points.length <= 3 || state.selectedVertexIndex === null;
        vertexActions.appendChild(addVertexButton);
        vertexActions.appendChild(removeVertexButton);
        inspector.appendChild(vertexActions);

        var polygonHint = document.createElement('p');
        polygonHint.className = 'ble-property-hint ble-polygon-hint';
        polygonHint.textContent = 'Drag corner handles to reshape the area. Add corner splits the longest edge.';
        inspector.appendChild(polygonHint);
      }
    }

    var dimensions = document.createElement('div');
    dimensions.className = 'ble-property-hint';
    dimensions.innerHTML = 'Position and size snap to a ' + GRID_SIZE + ' px grid.';
    inspector.appendChild(dimensions);

    var readout = document.createElement('div');
    readout.className = 'ble-position-readout';
    readout.textContent = 'Position ' + item.x + ', ' + item.y + ' · ' + item.width + ' × ' + item.height + ' px · ' + item.rotation + '°';
    inspector.appendChild(readout);
  }

  function nextName(prefix) {
    var count = state.items.filter(function(item) {
      return item.name.indexOf(prefix) === 0;
    }).length + 1;
    var name = prefix + count;
    while (state.items.some(function(item) { return item.name.toLowerCase() === name.toLowerCase(); })) {
      count += 1;
      name = prefix + count;
    }
    return name;
  }

  function getNamePrefix(item) {
    if (item.type === 'table') return 'T';
    if (item.type === 'booth') return 'B';
    if (item.type === 'counter') return 'Prep counter ';
    if (item.type === 'wall') return 'Wall';
    if (item.type === 'entrance') return 'Entrance';
    if (item.type === 'zone') return (ZONE_TYPE_LABELS[item.zoneType] || 'Other area') + ' ';
    return 'Object';
  }

  function createDefaultPolygonPoints() {
    return [
      { x: 0.12, y: 0.08 },
      { x: 0.92, y: 0.18 },
      { x: 0.82, y: 0.92 },
      { x: 0.08, y: 0.78 }
    ];
  }

  function addItem(presetKey) {
    var preset = ITEM_PRESETS[presetKey];
    if (!preset) return;

    var offset = (state.items.length % 8) * GRID_SIZE;
    var item = {
      id: makeId(),
      type: preset.type,
      name: nextName(preset.namePrefix),
      x: snap(Math.min(80 + offset, CANVAS_WIDTH - preset.width)),
      y: snap(Math.min(80 + offset, CANVAS_HEIGHT - preset.height)),
      width: preset.width,
      height: preset.height,
      rotation: 0,
      shape: preset.shape,
      seats: preset.seats,
      diningDurationMins: preset.diningDurationMins,
      zoneType: preset.zoneType || null,
      counterRole: preset.counterRole || null,
      wallType: preset.wallType || null,
      points: null
    };
    state.items.push(item);
    state.selectedId = item.id;
    state.selectedVertexIndex = null;
    setDirty(true);
    renderCanvas();
  }

  function rotateSelected() {
    var item = getSelectedItem();
    if (!item) return;
    item.rotation = (item.rotation + 90) % 360;
    setDirty(true);
    renderCanvas();
  }

  function duplicateSelected() {
    var item = getSelectedItem();
    if (!item) return;
    var copy = Object.assign({}, item, {
      id: makeId(),
      name: nextName(getNamePrefix(item)),
      x: snap(Math.min(item.x + GRID_SIZE * 2, CANVAS_WIDTH - item.width)),
      y: snap(Math.min(item.y + GRID_SIZE * 2, CANVAS_HEIGHT - item.height))
    });
    if (item.points) {
      copy.points = item.points.map(function(point) {
        return { x: point.x, y: point.y };
      });
    }
    state.items.push(copy);
    state.selectedId = copy.id;
    state.selectedVertexIndex = null;
    setDirty(true);
    renderCanvas();
  }

  function deleteSelected() {
    if (!state.selectedId) return;
    state.items = state.items.filter(function(item) {
      return item.id !== state.selectedId;
    });
    state.selectedId = null;
    state.selectedVertexIndex = null;
    setDirty(true);
    renderCanvas();
  }

  function loadBranchLayout(branchId, branchName, force) {
    var normalizedId = branchId.trim();
    if (!normalizedId) {
      setStatus('Enter a branch ID or code to load its draft.', 'error');
      return false;
    }

    var previousBranchId = state.branchId.trim();
    var unassignedDraft = !previousBranchId && state.dirty ? state.items.slice() : null;
    if (state.dirty && !force) {
      var prompt = unassignedDraft
        ? 'Use this branch context for the unsaved layout? If this branch already has a saved draft, it will be loaded instead.'
        : 'Discard the unsaved changes and load this branch layout?';
      if (!window.confirm(prompt)) return false;
    }

    var loadedName = branchName.trim();
    var loadedItems = unassignedDraft || [];
    var hasSavedLayout = false;
    try {
      var saved = window.localStorage.getItem(getStorageKey(normalizedId));
      if (saved) {
        var parsed = JSON.parse(saved);
        if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.items)) {
          throw new Error('The saved layout has an unsupported or invalid format.');
        }
        loadedName = branchName.trim() || (parsed.branch && parsed.branch.name) || '';
        loadedItems = parsed.items.map(normalizeItem);
        hasSavedLayout = true;
      }
    } catch (error) {
      setStatus('Could not load this saved layout: ' + error.message, 'error');
      return false;
    }

    state.branchId = normalizedId;
    state.branchName = loadedName;
    state.items = loadedItems;
    state.selectedId = null;
    state.selectedVertexIndex = null;
    state.dirty = Boolean(unassignedDraft && !hasSavedLayout);
    updateBranchInputs();
    renderCanvas();
    if (state.dirty) {
      setDirty(true);
    } else {
      setStatus(state.items.length
      ? 'Loaded ' + state.items.length + ' objects for ' + (state.branchName || state.branchId) + '.'
      : 'No browser draft for this branch yet. Add objects and save the layout.', '');
    }
    return true;
  }

  function normalizeItem(item) {
    var supportedType = item && item.type === 'table'
      ? ITEM_PRESETS['table-2']
      : item && item.type === 'zone'
        ? ITEM_PRESETS['zone-kitchen']
        : item && ITEM_PRESETS[item.type];
    if (!item || typeof item !== 'object' || !supportedType) {
      throw new Error('A saved layout contains an unknown object type.');
    }

    var width = snap(Number(item.width) || GRID_SIZE * 4);
    var height = snap(Number(item.height) || GRID_SIZE * 3);
    var shapeOptions = item.type === 'zone'
      ? ['rectangle', 'polygon']
      : ['square', 'round', 'rectangle'];
    var shape = shapeOptions.indexOf(item.shape) >= 0 ? item.shape : 'rectangle';
    var points = null;
    if (item.type === 'zone' && shape === 'polygon') {
      if (!Array.isArray(item.points) || item.points.length < 3 || item.points.length > 12) {
        throw new Error('A polygon zone must have between 3 and 12 corners.');
      }
      points = item.points.map(function(point) {
        if (!point || !Number.isFinite(Number(point.x)) || !Number.isFinite(Number(point.y))) {
          throw new Error('A polygon zone contains an invalid corner.');
        }
        return {
          x: Math.max(0, Math.min(1, Number(point.x))),
          y: Math.max(0, Math.min(1, Number(point.y)))
        };
      });
    }
    return {
      id: String(item.id || makeId()),
      type: String(item.type),
      name: String(item.name || 'Object'),
      x: snap(Math.min(Math.max(0, Number(item.x) || 0), CANVAS_WIDTH - width)),
      y: snap(Math.min(Math.max(0, Number(item.y) || 0), CANVAS_HEIGHT - height)),
      width: Math.min(Math.max(GRID_SIZE, width), CANVAS_WIDTH),
      height: Math.min(Math.max(GRID_SIZE, height), CANVAS_HEIGHT),
      rotation: ((Number(item.rotation) || 0) % 360 + 360) % 360,
      shape: shape,
      seats: Number.isFinite(Number(item.seats)) && item.seats !== null ? Number(item.seats) : null,
      diningDurationMins: Number.isFinite(Number(item.diningDurationMins)) && item.diningDurationMins !== null
        ? Number(item.diningDurationMins)
        : null,
      zoneType: item.type === 'zone' && ZONE_TYPE_LABELS[item.zoneType] ? item.zoneType : item.type === 'zone' ? 'custom' : null,
      counterRole: item.type === 'counter' && COUNTER_ROLE_LABELS[item.counterRole] ? item.counterRole : item.type === 'counter' ? 'service' : null,
      wallType: item.type === 'wall' && WALL_TYPE_LABELS[item.wallType] ? item.wallType : item.type === 'wall' ? 'fixed' : null,
      points: points
    };
  }

  async function saveLayout() {
    var error = validateLayout();
    if (error) {
      setStatus(error, 'error');
      return;
    }
    if (state.saving) return;

    var layout = getPayload();
    var submittedLayout = JSON.stringify(layout);
    var localSaveError = '';
    try {
      window.localStorage.setItem(getStorageKey(state.branchId), submittedLayout);
    } catch (storageError) {
      localSaveError = storageError.message;
    }
    state.saving = true;
    updateSaveButton();
    byId('ble-save').textContent = 'Saving...';
    try {
      var branchRecord = state.branchRecord;
      if (!branchRecord || String(branchRecord._id) !== state.branchId) {
        var branchUrl = getApiOrigin() + '/business/endpoint/branch?id=' + encodeURIComponent(state.branchId);
        var branchResponse = await fetch(branchUrl, {
          method: 'GET',
          headers: getApiHeaders()
        });
        if (!branchResponse.ok) {
          throw new Error('Could not load branch details: ' + await getResponseError(branchResponse));
        }
        branchRecord = getBranchRecord(await branchResponse.json());
      }
      if (!branchRecord || String(branchRecord._id) !== state.branchId) {
        throw new Error('Branch details were not returned for this branch ID.');
      }

      var updatedBranch = Object.assign({}, branchRecord, { layout: layout });
      console.log('Saving layout for branch', state.branchId, updatedBranch, 'to', getApiOrigin() + '/business/endpoint/branch');
      var saveResponse = await fetch(getApiOrigin() + '/business/endpoint/branch', {
        method: 'POST',
        headers: getApiHeaders(branchRecord),
        body: JSON.stringify({ data: updatedBranch })
      });
      if (!saveResponse.ok) {
        throw new Error('Could not save this branch layout: ' + await getResponseError(saveResponse));
      }

      state.branchRecord = updatedBranch;
      state.dirty = JSON.stringify(getPayload()) !== submittedLayout;
      updateSaveButton();

      if (localSaveError) {
        setStatus('Layout saved to the branch, but the browser draft could not be saved: ' + localSaveError, 'error');
      } else if (state.dirty) {
        setStatus('Layout saved to the branch. Newer changes still need to be saved.', '');
      } else {
        setStatus('Layout saved for ' + (state.branchName || state.branchId) + '.', 'success');
      }
    } catch (saveError) {
      var draftMessage = localSaveError
        ? ' The browser draft could not be saved: ' + localSaveError
        : ' A browser draft was saved.';
      setStatus(saveError.message + draftMessage, 'error');
    } finally {
      state.saving = false;
      byId('ble-save').textContent = 'Save layout';
      updateSaveButton();
    }
  }

  function showJsonModal() {
    byId('ble-json-output').value = JSON.stringify(getPayload(), null, 2);
    byId('ble-json-modal').hidden = false;
    byId('ble-copy-json').focus();
  }

  function closeJsonModal() {
    byId('ble-json-modal').hidden = true;
    byId('ble-open-json').focus();
  }

  async function copyJson() {
    var output = byId('ble-json-output');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(output.value);
      } else {
        output.focus();
        output.select();
        if (!document.execCommand('copy')) throw new Error('Clipboard access is unavailable.');
      }
      setStatus('Layout JSON copied to the clipboard.', 'success');
    } catch (error) {
      setStatus('Could not copy JSON: ' + error.message, 'error');
    }
  }

  function downloadJson() {
    var payload = getPayload();
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    var safeBranch = (state.branchId || 'branch').replace(/[^a-z0-9-_]+/gi, '-');
    link.href = url;
    link.download = 'branch-layout-' + safeBranch + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function() {
      URL.revokeObjectURL(url);
    }, 1000);
    setStatus('Layout JSON downloaded.', 'success');
  }

  function updateProperty(target) {
    var item = getSelectedItem();
    if (!item) return;
    var focusId = target.id;
    var selectionStart = typeof target.selectionStart === 'number' ? target.selectionStart : null;
    var selectionEnd = typeof target.selectionEnd === 'number' ? target.selectionEnd : null;

    if (target.id === 'ble-prop-name') {
      item.name = target.value;
    } else if (target.id === 'ble-prop-shape') {
      item.shape = target.value;
      if (item.shape === 'round' || item.shape === 'square') {
        var dimension = snap(Math.max(item.width, item.height));
        var available = Math.floor(Math.min(CANVAS_WIDTH - item.x, CANVAS_HEIGHT - item.y) / GRID_SIZE) * GRID_SIZE;
        dimension = Math.max(GRID_SIZE, Math.min(dimension, available));
        item.width = dimension;
        item.height = dimension;
      }
    } else if (target.id === 'ble-prop-seats') {
      item.seats = Number(target.value);
    } else if (target.id === 'ble-prop-duration') {
      var duration = Number(target.value);
      if (Number.isFinite(duration) && duration >= 1 && duration <= 360) {
        item.diningDurationMins = duration;
      } else {
        target.value = item.diningDurationMins;
        setStatus('Dining duration must be between 1 and 360 minutes.', 'error');
        return;
      }
    } else if (target.id === 'ble-prop-zone-type') {
      item.zoneType = target.value;
    } else if (target.id === 'ble-prop-counter-role') {
      item.counterRole = target.value;
    } else if (target.id === 'ble-prop-wall-type') {
      item.wallType = target.value;
    } else if (target.id === 'ble-prop-zone-shape') {
      item.shape = target.value;
      if (item.shape === 'polygon' && !item.points) {
        item.points = createDefaultPolygonPoints();
      }
      state.selectedVertexIndex = null;
    }

    setDirty(true);
    renderCanvas();
    if (focusId === 'ble-prop-name') {
      var focusedInput = byId(focusId);
      focusedInput.focus();
      if (selectionStart !== null && selectionEnd !== null) {
        focusedInput.setSelectionRange(selectionStart, selectionEnd);
      }
    }
  }

  function startPointerAction(event, object) {
    var itemId = object.getAttribute('data-item-id');
    var item = state.items.find(function(entry) { return entry.id === itemId; });
    if (!item) return;

    var vertexHandle = event.target.closest('.ble-vertex-handle');
    state.selectedId = itemId;
    state.selectedVertexIndex = vertexHandle ? Number(vertexHandle.getAttribute('data-vertex-index')) : null;
    state.pointer = {
      id: itemId,
      mode: vertexHandle ? 'vertex' : event.target.closest('.ble-resize-handle') ? 'resize' : 'move',
      vertexIndex: vertexHandle ? Number(vertexHandle.getAttribute('data-vertex-index')) : null,
      startX: event.clientX,
      startY: event.clientY,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
      vertex: vertexHandle ? { x: item.points[Number(vertexHandle.getAttribute('data-vertex-index'))].x, y: item.points[Number(vertexHandle.getAttribute('data-vertex-index'))].y } : null
    };
    event.preventDefault();
    renderCanvas();
  }

  function onPointerMove(event) {
    if (!state.pointer) return;
    var item = state.items.find(function(entry) { return entry.id === state.pointer.id; });
    if (!item) return;

    var deltaX = event.clientX - state.pointer.startX;
    var deltaY = event.clientY - state.pointer.startY;
    if (state.pointer.mode === 'vertex') {
      var angle = item.rotation * Math.PI / 180;
      var localDeltaX = deltaX * Math.cos(angle) + deltaY * Math.sin(angle);
      var localDeltaY = -deltaX * Math.sin(angle) + deltaY * Math.cos(angle);
      var localX = Math.max(0, Math.min(item.width, state.pointer.vertex.x * item.width + localDeltaX));
      var localY = Math.max(0, Math.min(item.height, state.pointer.vertex.y * item.height + localDeltaY));
      item.points[state.pointer.vertexIndex] = {
        x: localX / item.width,
        y: localY / item.height
      };
    } else if (state.pointer.mode === 'resize') {
      item.width = Math.max(GRID_SIZE, Math.min(CANVAS_WIDTH - item.x, snap(state.pointer.width + deltaX)));
      item.height = Math.max(GRID_SIZE, Math.min(CANVAS_HEIGHT - item.y, snap(state.pointer.height + deltaY)));
      if (item.shape === 'round' || item.shape === 'square') {
        var diameter = snap(Math.max(item.width, item.height));
        var available = Math.floor(Math.min(CANVAS_WIDTH - item.x, CANVAS_HEIGHT - item.y) / GRID_SIZE) * GRID_SIZE;
        diameter = Math.max(GRID_SIZE, Math.min(diameter, available));
        item.width = diameter;
        item.height = diameter;
      }
    } else {
      item.x = snap(Math.min(Math.max(0, state.pointer.x + deltaX), CANVAS_WIDTH - item.width));
      item.y = snap(Math.min(Math.max(0, state.pointer.y + deltaY), CANVAS_HEIGHT - item.height));
    }

    state.dirty = true;
    renderCanvas();
  }

  function addPolygonVertex() {
    var item = getSelectedItem();
    if (!item || item.type !== 'zone' || item.shape !== 'polygon' || item.points.length >= 12) return;

    var longestEdgeIndex = 0;
    var longestEdgeLength = -1;
    for (var i = 0; i < item.points.length; i += 1) {
      var first = item.points[i];
      var second = item.points[(i + 1) % item.points.length];
      var dx = (second.x - first.x) * item.width;
      var dy = (second.y - first.y) * item.height;
      var length = dx * dx + dy * dy;
      if (length > longestEdgeLength) {
        longestEdgeLength = length;
        longestEdgeIndex = i;
      }
    }
    var edgeStart = item.points[longestEdgeIndex];
    var edgeEnd = item.points[(longestEdgeIndex + 1) % item.points.length];
    item.points.splice(longestEdgeIndex + 1, 0, {
      x: (edgeStart.x + edgeEnd.x) / 2,
      y: (edgeStart.y + edgeEnd.y) / 2
    });
    state.selectedVertexIndex = longestEdgeIndex + 1;
    setDirty(true);
    renderCanvas();
  }

  function removePolygonVertex() {
    var item = getSelectedItem();
    if (!item || item.type !== 'zone' || item.shape !== 'polygon' ||
        item.points.length <= 3 || state.selectedVertexIndex === null) return;

    item.points.splice(state.selectedVertexIndex, 1);
    state.selectedVertexIndex = null;
    setDirty(true);
    renderCanvas();
  }

  function onPointerUp() {
    if (state.pointer) {
      state.pointer = null;
      if (state.dirty) setDirty(true);
    }
  }

  function getQueryValue(params, names) {
    for (var i = 0; i < names.length; i += 1) {
      var value = params.get(names[i]);
      if (value) return value;
    }
    return '';
  }

  function getBranchRecord(value) {
    if (Array.isArray(value)) {
      return value.length ? getBranchRecord(value[0]) : null;
    }
    if (!value || typeof value !== 'object') return null;
    if (value._id || value.layout !== undefined) return value;
    if (value.data !== undefined) return getBranchRecord(value.data);
    return null;
  }

  function initializeBranchLayout(branchId, branch) {
    var branchRecord = getBranchRecord(branch);
    var recordId = branchRecord && branchRecord._id ? String(branchRecord._id) : '';
    if (branchId && recordId && branchId !== recordId) {
      branchRecord = null;
    }

    state.branchId = branchId || recordId;
    state.branchRecord = branchRecord;
    var branchValue = branchRecord && branchRecord.branch;
    state.branchName = branchRecord
      ? String(branchRecord.branchName || branchRecord.name ||
        (branchValue && typeof branchValue === 'object' && (branchValue.name || branchValue.branchName || branchValue.label)) ||
        (typeof branchValue === 'string' && branchValue) || branchRecord.branchCode || '')
      : '';
    state.items = [];
    state.selectedId = null;
    state.selectedVertexIndex = null;
    state.dirty = false;

    var layout = branchRecord && branchRecord.layout;
    if (typeof layout === 'string' && layout.trim()) {
      try {
        layout = JSON.parse(layout);
      } catch (error) {
        setStatus('Could not read this branch layout: ' + error.message, 'error');
        updateBranchInputs();
        renderCanvas();
        return;
      }
    }

    if (layout !== undefined && layout !== null && layout !== '') {
      try {
        if (!layout || typeof layout !== 'object' || Array.isArray(layout) ||
            layout.schemaVersion !== 1 || !Array.isArray(layout.items)) {
          throw new Error('The branch layout has an unsupported or invalid format.');
        }
        state.items = layout.items.map(normalizeItem);
      } catch (error) {
        setStatus('Could not load this branch layout: ' + error.message, 'error');
        updateBranchInputs();
        renderCanvas();
        return;
      }
    }

    updateBranchInputs();
    renderCanvas();
    if (!branchRecord) {
      setStatus('Branch data is unavailable. Starting with an empty layout.', '');
    } else if (state.items.length) {
      setStatus('Loaded ' + state.items.length + ' objects for ' + (state.branchName || state.branchId) + '.', '');
    } else {
      setStatus('No layout data for this branch yet. Add objects to get started.', '');
    }
  }

  function init() {
    root = document.getElementById('branch-layout-editor');
    if (!root) return;
    canvas = byId('ble-canvas');

    var formData = window.form && window.form.data ? window.form.data : {};
    var params = new URLSearchParams(window.location.search);
    var branchId = String(formData.id || getQueryValue(params, ['branchId', 'id', 'branchCode']) || '');
    initializeBranchLayout(branchId, formData.branch);

    root.addEventListener('click', function(event) {
      var addButton = event.target.closest('[data-add-type]');
      if (addButton) {
        addItem(addButton.getAttribute('data-add-type'));
        return;
      }

      if (event.target.closest('#ble-add-vertex')) {
        addPolygonVertex();
      } else if (event.target.closest('#ble-remove-vertex')) {
        removePolygonVertex();
      } else if (event.target.closest('#ble-save')) {
        saveLayout();
      } else if (event.target.closest('#ble-load-branch')) {
        loadBranchLayout(byId('ble-branch-id').value, byId('ble-branch-name').value, false);
      } else if (event.target.closest('#ble-rotate')) {
        rotateSelected();
      } else if (event.target.closest('#ble-duplicate')) {
        duplicateSelected();
      } else if (event.target.closest('#ble-delete')) {
        deleteSelected();
      } else if (event.target.closest('#ble-open-json')) {
        showJsonModal();
      } else if (event.target.closest('#ble-close-json') || event.target.closest('[data-close-json]')) {
        closeJsonModal();
      } else if (event.target.closest('#ble-copy-json')) {
        copyJson();
      } else if (event.target.closest('#ble-download-json')) {
        downloadJson();
      } else if (event.target.closest('[data-item-id]')) {
        state.selectedId = event.target.closest('[data-item-id]').getAttribute('data-item-id');
        state.selectedVertexIndex = null;
        renderCanvas();
      } else if (event.target === canvas) {
        state.selectedId = null;
        state.selectedVertexIndex = null;
        renderCanvas();
      }
    });

    root.addEventListener('pointerdown', function(event) {
      var object = event.target.closest('[data-item-id]');
      if (object && !event.target.closest('.ble-resize-handle')) {
        startPointerAction(event, object);
      } else if (event.target.closest('.ble-resize-handle')) {
        startPointerAction(event, object);
      }
    });

    root.addEventListener('input', function(event) {
      if (event.target.id === 'ble-prop-name') {
        updateProperty(event.target);
      } else if (event.target.id === 'ble-branch-name') {
        state.branchName = event.target.value;
        setDirty(true);
      }
    });

    root.addEventListener('change', function(event) {
      if (event.target.matches('[data-property]') && event.target.id !== 'ble-prop-name') {
        updateProperty(event.target);
      }
      if (event.target.id === 'ble-branch-id') {
        updateSaveButton();
        if (event.target.value.trim() && event.target.value.trim() !== state.branchId) {
          setStatus('Branch ID changed. Select Load to retrieve its saved draft.', '');
        } else if (!event.target.value.trim()) {
          setStatus('Select a branch to create or update its layout.', '');
        }
      }
    });

    document.addEventListener('keydown', function(event) {
      if (!root || !root.contains(document.activeElement)) return;
      if (event.key === 'Escape' && !byId('ble-json-modal').hidden) {
        closeJsonModal();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && state.selectedId &&
          !event.target.matches('input, textarea, select')) {
        deleteSelected();
      } else if (event.key === 'r' && state.selectedId &&
          !event.target.matches('input, textarea, select')) {
        rotateSelected();
      }
    });

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}());
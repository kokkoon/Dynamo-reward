(function() {
  'use strict';

  var ISSUE_ENDPOINT = '/business/endpoint/queue-ticket/issue';
  var SYNC_ENDPOINT = '/business/endpoint/queue-ticket/sync';
  var LIST_ENDPOINT = '/business/endpoint/queue-ticket';
  var REFRESH_INTERVAL_MS = 30000;
  var root;
  var formData;
  var state = {
    branchId: '',
    branchName: '',
    serviceDate: '',
    serverTickets: [],
    pendingTickets: [],
    lastSequence: 0,
    syncing: false,
    issuing: false
  };

  function byId(id) {
    return root.querySelector('#' + id);
  }

  function localDateKey(date) {
    return date.getFullYear() + '-' +
      String(date.getMonth() + 1).padStart(2, '0') + '-' +
      String(date.getDate()).padStart(2, '0');
  }

  function getBranchContext() {
    var params = new URLSearchParams(window.location.search);
    var branch = formData.branch && typeof formData.branch === 'object' ? formData.branch : {};
    return {
      id: String(formData.branchId || branch._id || branch.id || formData.id ||
        params.get('branchId') || params.get('id') || params.get('branchCode') || '').trim(),
      name: String(formData.branchName || branch.branchName || branch.name ||
        params.get('branchName') || '').trim()
    };
  }

  function getTimeZone() {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  }

  function getStorageKey() {
    var appId = formData.app && formData.app.id ? formData.app.id : 'app';
    return 'dynamo.queue-kiosk.v1.' + encodeURIComponent(appId) + '.' +
      encodeURIComponent(state.branchId) + '.' + state.serviceDate;
  }

  function readCache() {
    try {
      var raw = window.localStorage.getItem(getStorageKey());
      if (!raw) return;
      var cache = JSON.parse(raw);
      if (!cache || cache.serviceDate !== state.serviceDate ||
          !Array.isArray(cache.pendingTickets)) return;
      state.pendingTickets = cache.pendingTickets.filter(function(ticket) {
        return ticket && typeof ticket.clientTicketId === 'string' &&
          Number.isFinite(Number(ticket.sequenceNumber));
      });
      state.lastSequence = Math.max(
        Number(cache.lastSequence) || 0,
        maxSequence(state.pendingTickets)
      );
    } catch (error) {
      showMessage('Could not read saved offline tickets: ' + error.message, 'error');
    }
  }

  function writeCache() {
    try {
      window.localStorage.setItem(getStorageKey(), JSON.stringify({
        serviceDate: state.serviceDate,
        lastSequence: state.lastSequence,
        pendingTickets: state.pendingTickets
      }));
      return true;
    } catch (error) {
      showMessage('Could not save offline ticket data on this device: ' + error.message, 'error');
      return false;
    }
  }

  function toTicketArray(value) {
    if (Array.isArray(value)) return value;
    if (value && Array.isArray(value.data)) return value.data;
    if (value && Array.isArray(value.tickets)) return value.tickets;
    if (value && value.data && Array.isArray(value.data.tickets)) return value.data.tickets;
    return [];
  }

  function maxSequence(tickets) {
    return tickets.reduce(function(maximum, ticket) {
      var sequence = Number(ticket.sequenceNumber);
      return Number.isFinite(sequence) ? Math.max(maximum, sequence) : maximum;
    }, 0);
  }

  function currentTickets() {
    var combined = state.serverTickets.slice();
    var knownIds = new Set(combined.map(function(ticket) {
      return ticket.clientTicketId || ticket._id || '';
    }).filter(Boolean));
    state.pendingTickets.forEach(function(ticket) {
      if (!knownIds.has(ticket.clientTicketId)) combined.push(ticket);
    });
    return combined;
  }

  function ticketStatus(ticket) {
    return String(ticket.status || 'waiting').toLowerCase();
  }

  function isWaiting(ticket) {
    return ['waiting', 'queued', 'pending'].indexOf(ticketStatus(ticket)) >= 0;
  }

  function formatTicketNumber(sequence) {
    var value = Number(sequence);
    return Number.isFinite(value) ? '#' + String(value).padStart(3, '0') : '—';
  }

  function guestDescription(ticket) {
    var adults = Number(ticket.adults);
    var children = Number(ticket.children);
    var hasGuestBreakdown = Number.isFinite(adults) || Number.isFinite(children);
    var total = hasGuestBreakdown
      ? (Number.isFinite(adults) ? adults : 0) + (Number.isFinite(children) ? children : 0)
      : Number(ticket.partySize) || 0;
    return total + (total === 1 ? ' guest' : ' guests');
  }

  function showMessage(message, tone) {
    var notice = byId('qk-sync-notice');
    notice.hidden = !message;
    byId('qk-sync-message').textContent = message || '';
    notice.setAttribute('data-tone', tone || '');
    byId('qk-sync-now').hidden = !navigator.onLine || !state.pendingTickets.length;
  }

  function renderQueue() {
    var waiting = currentTickets().filter(isWaiting).sort(function(first, second) {
      return Number(first.sequenceNumber) - Number(second.sequenceNumber);
    });
    var list = byId('qk-waiting-list');
    list.textContent = '';

    waiting.forEach(function(ticket) {
      var row = document.createElement('li');
      row.className = 'qk-waiting-item';
      var ticketLabel = document.createElement('span');
      ticketLabel.className = 'qk-waiting-number';
      ticketLabel.textContent = formatTicketNumber(ticket.sequenceNumber);
      var pendingTicket = state.pendingTickets.find(function(pending) {
        return pending.clientTicketId && pending.clientTicketId === ticket.clientTicketId;
      });
      if (pendingTicket) {
        var pendingTag = document.createElement('span');
        pendingTag.className = 'qk-local-tag';
        var hasSequenceConflict = state.serverTickets.some(function(serverTicket) {
          return Number(serverTicket.sequenceNumber) === Number(pendingTicket.sequenceNumber) &&
            serverTicket.clientTicketId !== pendingTicket.clientTicketId;
        });
        pendingTag.textContent = hasSequenceConflict ? 'Number conflict' : 'Sync pending';
        if (hasSequenceConflict) pendingTag.setAttribute('title', 'A server ticket already uses this number. Confirm your number with staff.');
        ticketLabel.appendChild(pendingTag);
      }
      var partyLabel = document.createElement('span');
      partyLabel.className = 'qk-waiting-party';
      partyLabel.textContent = guestDescription(ticket);
      row.appendChild(ticketLabel);
      row.appendChild(partyLabel);
      list.appendChild(row);
    });

    byId('qk-waiting-count').textContent = waiting.length;
    byId('qk-waiting-word').textContent = waiting.length === 1 ? 'party' : 'parties';
    byId('qk-next-number').textContent = waiting.length
      ? formatTicketNumber(waiting[0].sequenceNumber)
      : '—';
    byId('qk-empty-queue').hidden = waiting.length > 0;
    byId('qk-waiting-list').hidden = waiting.length === 0;
    byId('qk-updated').textContent = 'Updated ' + new Date().toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit'
    });

    var pendingCount = state.pendingTickets.length;
    if (pendingCount) {
      showMessage(
        pendingCount + (pendingCount === 1 ? ' offline ticket is' : ' offline tickets are') +
          ' saved on this device and waiting to sync.',
        'warning'
      );
    } else if (!state.branchId) {
      showMessage('This kiosk is missing its branch ID. Add a branchId URL parameter to enable ticketing.', 'error');
    } else {
      showMessage('', '');
    }
    if (!state.branchId) {
      byId('qk-footer-note').textContent = 'Open this kiosk with a branchId URL parameter to enable ticketing.';
    }
  }

  function setConnectionStatus() {
    var online = navigator.onLine;
    byId('qk-connection').setAttribute('data-state', online ? 'online' : 'offline');
    byId('qk-connection-label').textContent = online ? 'Connected' : 'Offline mode';
    byId('qk-submit').disabled = state.issuing || !state.branchId;
    if (!online && state.pendingTickets.length) {
      showMessage(state.pendingTickets.length + ' offline ticket(s) are saved on this device.', 'warning');
    } else if (online && state.pendingTickets.length) {
      showMessage(state.pendingTickets.length + ' offline ticket(s) are ready to sync.', 'warning');
    }
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  function makeHeaders() {
    var headers = { 'Content-Type': 'application/json' };
    var token = formData.token || formData.access_token || formData.accessToken;
    if (token) headers.Authorization = 'Bearer ' + token;
    var tenant = formData.tenant;
    if (tenant) headers.tenant = typeof tenant === 'object' ? tenant.name : tenant;
    return headers;
  }

  function getApiOrigin() {
    return String(formData.origin || window.location.origin).replace(/\/+$/, '');
  }

  async function readResponse(response) {
    var body = await response.text();
    var data = {};
    if (body) {
      try {
        data = JSON.parse(body);
      } catch (error) {
        throw new Error('The queue API returned invalid JSON.');
      }
    }
    if (!response.ok) {
      throw new Error(data.message || data.error || 'Queue API returned HTTP ' + response.status + '.');
    }
    return data;
  }

  function getResponseTicket(payload) {
    var ticket = payload.ticket || (payload.data && payload.data.ticket) ||
      (payload.data && !Array.isArray(payload.data) ? payload.data : null);
    if (!ticket || !Number.isFinite(Number(ticket.sequenceNumber))) {
      throw new Error('The queue API response must include ticket.sequenceNumber.');
    }
    return ticket;
  }

  function makeLocalTicket(adults, children, clientTicketId) {
    var serverMaximum = maxSequence(state.serverTickets);
    state.lastSequence = Math.max(state.lastSequence, serverMaximum) + 1;
    return {
      clientTicketId: clientTicketId,
      sequenceNumber: state.lastSequence,
      adults: adults,
      children: children,
      partySize: adults + children,
      status: 'waiting',
      dateTime1: new Date().toISOString(),
      serviceDate: state.serviceDate,
      timeZone: getTimeZone(),
    };
  }

  async function issueTicket(event) {
    event.preventDefault();
    if (state.issuing) return;

    var adults = Number(byId('qk-adults').value);
    var children = Number(byId('qk-children').value);
    var error = byId('qk-form-error');
    error.hidden = true;
    if (!Number.isInteger(adults) || !Number.isInteger(children) ||
        adults < 0 || children < 0 || adults + children < 1 || adults > 20 || children > 20) {
      error.textContent = 'Enter at least one guest. Each guest count must be between 0 and 20.';
      error.hidden = false;
      return;
    }
    if (!state.branchId) {
      showMessage('This kiosk is missing its branch ID. Add a branchId URL parameter to enable ticketing.', 'error');
      return;
    }

    state.issuing = true;
    byId('qk-submit').disabled = true;
    byId('qk-submit').querySelector('span:last-child').textContent = 'Getting your ticket…';
    var clientTicketId = makeId();
    var ticket;
    var provisional = false;

    if (!navigator.onLine) {
      ticket = makeLocalTicket(adults, children, clientTicketId);
      provisional = true;
      state.pendingTickets.push(ticket);
      if (!writeCache()) {
        state.pendingTickets.pop();
        state.lastSequence -= 1;
        state.issuing = false;
        byId('qk-submit').querySelector('span:last-child').textContent = 'Get a queue ticket';
        setConnectionStatus();
        return;
      }
    } else {
      try {
        var issueResponse = await fetch(getApiOrigin() + ISSUE_ENDPOINT, {
          method: 'POST',
          headers: makeHeaders(),
          body: JSON.stringify({
            branchId: state.branchId,
            clientTicketId: clientTicketId,
            adults: adults,
            children: children,
            partySize: adults + children,
            serviceDate: state.serviceDate,
            timeZone: getTimeZone()
          })
        });
        ticket = getResponseTicket(await readResponse(issueResponse));
        ticket.clientTicketId = ticket.clientTicketId || clientTicketId;
        state.serverTickets.push(ticket);
        state.lastSequence = Math.max(state.lastSequence, Number(ticket.sequenceNumber));
        writeCache();
      } catch (requestError) {
        if (requestError instanceof TypeError || !navigator.onLine) {
          ticket = makeLocalTicket(adults, children, clientTicketId);
          provisional = true;
          state.pendingTickets.push(ticket);
          if (!writeCache()) {
            state.pendingTickets.pop();
            state.issuing = false;
            byId('qk-submit').querySelector('span:last-child').textContent = 'Get a queue ticket';
            setConnectionStatus();
            return;
          }
        } else {
          showMessage(requestError.message, 'error');
          state.issuing = false;
          byId('qk-submit').querySelector('span:last-child').textContent = 'Get a queue ticket';
          setConnectionStatus();
          return;
        }
      }
    }

    byId('qk-issued-number').textContent = formatTicketNumber(ticket.sequenceNumber);
    byId('qk-issued-party').textContent = guestDescription(ticket) + ' in your party';
    byId('qk-provisional-note').hidden = !provisional;
    byId('qk-issued-ticket').hidden = false;
    renderQueue();
    setConnectionStatus();
    if (navigator.onLine) {
      refreshTickets().catch(function(error) {
        showMessage('Showing the loaded ticket list; live refresh failed: ' + error.message, 'warning');
      });
    }
    state.issuing = false;
    byId('qk-submit').querySelector('span:last-child').textContent = 'Get a queue ticket';

    if (!provisional) {
      refreshTickets().catch(function(refreshError) {
        showMessage('Ticket issued, but the waiting list could not be refreshed: ' + refreshError.message, 'warning');
      });
    }
  }

  async function syncPendingTickets() {
    if (state.syncing || !state.pendingTickets.length || !navigator.onLine || !state.branchId) return;
    state.syncing = true;
    byId('qk-sync-now').disabled = true;
    showMessage('Syncing offline tickets…', 'warning');
    try {
      var response = await fetch(getApiOrigin() + SYNC_ENDPOINT, {
        method: 'POST',
        headers: makeHeaders(),
        body: JSON.stringify({
          branchId: state.branchId,
          serviceDate: state.serviceDate,
          timeZone: getTimeZone(),
          tickets: state.pendingTickets
        })
      });
      var result = await readResponse(response);
      var synced = toTicketArray(result);
      if (!synced.length) {
        throw new Error('The sync API response must include a tickets array.');
      }
      var syncedIds = new Set(synced.map(function(ticket) {
        return ticket.clientTicketId;
      }).filter(Boolean));
      var previousPending = state.pendingTickets.length;
      var pendingBeforeSync = state.pendingTickets.slice();
      state.pendingTickets = state.pendingTickets.filter(function(ticket) {
        return !syncedIds.has(ticket.clientTicketId);
      });
      if (state.pendingTickets.length === previousPending) {
        throw new Error('The sync response did not acknowledge any clientTicketId values.');
      }
      state.serverTickets = state.serverTickets.concat(synced);
      state.lastSequence = Math.max(state.lastSequence, maxSequence(synced));
      if (!writeCache()) {
        state.pendingTickets = pendingBeforeSync;
        showMessage('Tickets synced, but this device could not update its offline cache. They may be submitted again; the API must deduplicate by clientTicketId.', 'warning');
      }
      renderQueue();
      await refreshTickets();
      showMessage(state.pendingTickets.length
        ? state.pendingTickets.length + ' offline ticket(s) still need to sync.'
        : 'Offline tickets synced successfully.', state.pendingTickets.length ? 'warning' : 'success');
    } catch (error) {
      showMessage('Could not sync offline tickets: ' + error.message, 'error');
    } finally {
      state.syncing = false;
      byId('qk-sync-now').disabled = false;
      setConnectionStatus();
      renderQueue();
    }
  }

  async function refreshTickets() {
    if (!navigator.onLine) {
      renderQueue();
      return;
    }
    var params = new URLSearchParams({
      branchId: state.branchId,
      serviceDate: state.serviceDate,
      timeZone: getTimeZone()
    });
    var response = await fetch(getApiOrigin() + LIST_ENDPOINT + '?' + params.toString(), {
      method: 'GET',
      headers: makeHeaders()
    });
    var result = await readResponse(response);
    var refreshedTickets = toTicketArray(result);
    state.serverTickets = refreshedTickets;
    state.lastSequence = Math.max(state.lastSequence, maxSequence(state.serverTickets));
    writeCache();
    renderQueue();
  }

  function init() {
    root = document.getElementById('queue-kiosk');
    if (!root) return;
    formData = window.form && window.form.data ? window.form.data : {};
    var branch = getBranchContext();
    state.branchId = branch.id;
    state.branchName = branch.name || 'Your branch';
    state.serviceDate = localDateKey(new Date());
    state.serverTickets = toTicketArray(formData.tickets);
    state.lastSequence = maxSequence(state.serverTickets);
    byId('qk-branch-name').textContent = state.branchName;
    readCache();
    state.lastSequence = Math.max(state.lastSequence, maxSequence(state.serverTickets));
    renderQueue();
    setConnectionStatus();

    root.addEventListener('click', function(event) {
      var stepButton = event.target.closest('[data-step-target]');
      if (stepButton) {
        var input = byId(stepButton.getAttribute('data-step-target'));
        var min = Number(input.min);
        var max = Number(input.max);
        input.value = Math.max(min, Math.min(max, Number(input.value) + Number(stepButton.getAttribute('data-step'))));
      } else if (event.target.closest('#qk-another-ticket')) {
        byId('qk-issued-ticket').hidden = true;
      } else if (event.target.closest('#qk-refresh')) {
        refreshTickets().catch(function(error) {
          showMessage('Could not refresh the waiting list: ' + error.message, 'error');
        });
      } else if (event.target.closest('#qk-sync-now')) {
        syncPendingTickets();
      }
    });

    root.addEventListener('submit', function(event) {
      if (event.target.id === 'qk-ticket-form') issueTicket(event);
    });

    window.addEventListener('online', function() {
      setConnectionStatus();
      syncPendingTickets();
      refreshTickets().catch(function(error) {
        showMessage('Could not refresh the waiting list: ' + error.message, 'warning');
      });
    });
    window.addEventListener('offline', setConnectionStatus);
    if (navigator.onLine && state.pendingTickets.length) syncPendingTickets();
    window.setInterval(function() {
      if (navigator.onLine) {
        refreshTickets().catch(function(error) {
          showMessage('Could not refresh the waiting list: ' + error.message, 'warning');
        });
      }
    }, REFRESH_INTERVAL_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
}());
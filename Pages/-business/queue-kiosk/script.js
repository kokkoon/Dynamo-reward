(function() {
  'use strict';

  var ISSUE_ENDPOINT = 'endpoint/queue-number';
  var CANCEL_ENDPOINT = 'endpoint/queue-ticket';
  var SYNC_ENDPOINT = 'endpoint/queue-ticket/sync';
  var LIST_ENDPOINT = 'endpoint/queue-tickets';
  var REFRESH_INTERVAL_MS = 30000;
  var CONFIRM_TIMEOUT_MS = 10000;
  var root;
  var formData;
  var socketRefreshTimeout;
  var ticketConfirmationTimer;
  var ticketCountdownInterval;
  var state = {
    branchId: '',
    branch: null,
    branches: [],
    serviceDate: '',
    serverTickets: [],
    optimisticTickets: [],
    pendingTickets: [],
    pendingConfirmation: null,
    lastSequence: 0,
    syncing: false,
    issuing: false,
    socketConnected: false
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
    return String(formData.branchId || branch._id || branch.id || formData.id ||
      params.get('branchId') || params.get('id') || params.get('branchCode') || '').trim();
  }

  function getBranches() {
    var source = formData.branches;
    if (Array.isArray(source)) return source;
    if (source && Array.isArray(source.data)) return source.data;
    if (source && source.data && Array.isArray(source.data.data)) return source.data.data;
    return [];
  }

  function branchId(branch) {
    return String(branch && (branch._id || branch.id) || '').trim();
  }

  function branchName(branch) {
    return String(branch && (branch.branch || branch.branchName || branch.name) || '').trim();
  }

  function branchAddress(branch) {
    return [branch && branch.address1, branch && branch.address2, branch && branch.country]
      .filter(function(part) { return typeof part === 'string' && part.trim(); })
      .join(', ');
  }

  function findBranch(id) {
    var key = String(id || '').trim();
    return state.branches.find(function(branch) {
      return branchId(branch) === key ||
        String(branch && (branch.branchCode || branch.code || branch.branch) || '').trim() === key;
    }) || null;
  }

  function renderBranchOptions() {
    var select = byId('qk-branch-select');
    state.branches.forEach(function(branch) {
      var id = branchId(branch);
      if (!id) return;
      var option = document.createElement('option');
      option.value = id;
      option.textContent = branchName(branch) || id;
      select.appendChild(option);
    });
  }

  function renderBranchHeader(message) {
    byId('qk-branch-name').textContent = state.branch
      ? branchName(state.branch) || 'Your branch'
      : 'Select your branch';
    var address = branchAddress(state.branch);
    byId('qk-branch-address').textContent = address;
    byId('qk-branch-address').hidden = !address;
    var picker = byId('qk-branch-picker');
    picker.hidden = Boolean(state.branch);
    var branchMessage = byId('qk-branch-message');
    branchMessage.textContent = message || (
      state.branches.length ? 'Select a branch to view its queue and issue a ticket.' :
        'No branches are available. Check the branch list and reload this page.'
    );
    branchMessage.classList.toggle('is-error', Boolean(message));
    byId('qk-branch-select').disabled = !state.branches.length;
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

  function normalizeTicketArray(tickets) {
    var flattened = [];
    tickets.forEach(function(ticket) {
      if (ticket && (Array.isArray(ticket.a) || Array.isArray(ticket.h))) {
        if (Array.isArray(ticket.a)) flattened.push.apply(flattened, ticket.a);
        if (Array.isArray(ticket.h)) flattened.push.apply(flattened, ticket.h);
      } else {
        flattened.push(ticket);
      }
    });
    return flattened.map(function(ticket) {
      if (!ticket || typeof ticket !== 'object' || ticket.sequenceNumber != null ||
          ticket.number == null) return ticket;
      return Object.assign({}, ticket, { sequenceNumber: ticket.number });
    });
  }

  function toTicketArray(value) {
    if (Array.isArray(value)) return normalizeTicketArray(value);
    if (value && Array.isArray(value.tickets)) return normalizeTicketArray(value.tickets);
    if (value && value.data && Array.isArray(value.data.tickets)) {
      return normalizeTicketArray(value.data.tickets);
    }
    if (value && Array.isArray(value.data)) return normalizeTicketArray(value.data);
    return [];
  }

  function ticketsForBranch(branchKey) {
    return toTicketArray(formData.tickets).filter(function(ticket) {
      var ticketBranch = ticket && (ticket.branchId || ticket.branch);
      if (ticketBranch && typeof ticketBranch === 'object') {
        ticketBranch = ticketBranch._id || ticketBranch.id;
      }
      return String(ticketBranch || '') === branchKey;
    });
  }

  function maxSequence(tickets) {
    return tickets.reduce(function(maximum, ticket) {
      var sequence = Number(ticket.sequenceNumber);
      return Number.isFinite(sequence) ? Math.max(maximum, sequence) : maximum;
    }, 0);
  }

  function sameTicket(first, second) {
    if (!first || !second) return false;
    if (first.clientTicketId && second.clientTicketId) {
      return first.clientTicketId === second.clientTicketId;
    }
    if (first._id && second._id) return first._id === second._id;
    var firstSequence = Number(first.sequenceNumber);
    var secondSequence = Number(second.sequenceNumber);
    return Number.isFinite(firstSequence) && Number.isFinite(secondSequence) &&
      firstSequence === secondSequence;
  }

  function currentTickets() {
    var combined = state.serverTickets.slice();
    [state.optimisticTickets, state.pendingTickets].forEach(function(localTickets) {
      localTickets.forEach(function(ticket) {
        if (!combined.some(function(existing) { return sameTicket(existing, ticket); })) {
          combined.push(ticket);
        }
      });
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
      showMessage('Select a branch before viewing or joining its queue.', 'warning');
    } else {
      showMessage('', '');
    }
    if (!state.branchId) {
      byId('qk-footer-note').textContent = 'Choose your branch above to view its queue and get a ticket.';
    } else {
      byId('qk-footer-note').textContent = 'Please listen for your ticket number when it is called.';
    }
  }

  function setConnectionStatus() {
    var online = navigator.onLine;
    byId('qk-connection').setAttribute('data-state', online ? 'online' : 'offline');
    byId('qk-connection-label').textContent = online
      ? (state.socketConnected ? 'Live updates' : 'Connected (polling)')
      : 'Offline mode';
    byId('qk-submit').disabled = state.issuing || !state.branchId;
    byId('qk-refresh').disabled = !state.branchId;
    if (!online && state.pendingTickets.length) {
      showMessage(state.pendingTickets.length + ' offline ticket(s) are saved on this device.', 'warning');
    } else if (online && state.pendingTickets.length) {
      showMessage(state.pendingTickets.length + ' offline ticket(s) are ready to sync.', 'warning');
    }
  }

  function scheduleQueueRefresh() {
    if (socketRefreshTimeout) window.clearTimeout(socketRefreshTimeout);
    socketRefreshTimeout = window.setTimeout(function() {
      socketRefreshTimeout = null;
      if (!navigator.onLine || !state.branchId) return;
      refreshTickets().catch(function(error) {
        showMessage('Could not refresh the waiting list: ' + error.message, 'warning');
      });
    }, 350);
  }

  function getSocketOrigin() {
    var candidate = String(formData.origin || formData.host || '').trim();
    if (!candidate) return window.location.origin;
    try {
      return new URL(candidate, window.location.origin).origin;
    } catch (error) {
      console.warn('Invalid Socket.IO server URL; using the page origin:', error);
      return window.location.origin;
    }
  }

  function connectQueueSocket() {
    if (typeof window.io !== 'function') {
      console.warn('Socket.IO is unavailable; the queue kiosk will use polling.');
      return;
    }

    var socket = window.io(getSocketOrigin(), {
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      timeout: 20000
    });

    socket.on('connect', function() {
      state.socketConnected = true;
      setConnectionStatus();
      console.log("Connected", socket.id);
      scheduleQueueRefresh();
    });
    socket.on('disconnect', function() {
      state.socketConnected = false;
      setConnectionStatus();
    });
    socket.on('connect_error', function(error) {
      console.warn('Queue updates are unavailable; polling will continue:', error.message);
    });
    socket.on('queue_update', scheduleQueueRefresh);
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

  function getEndpointUrl(endpointName, query) {
    var host = String(formData.host || '').replace(/\/+$/, '');
    if (!host) throw new Error('The app host is missing from form.data.host.');
    var url = host + '/' + endpointName.replace(/^\/+/, '');
    if (query) {
      var search = new URLSearchParams(query);
      url += '?' + search.toString();
    }
    return url;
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
    var data = payload && payload.data && !Array.isArray(payload.data) ? payload.data : payload;
    if (data && data.data && !Array.isArray(data.data)) data = data.data;
    var ticket = data && data.ticket || payload && payload.ticket ||
      (data && (data.sequenceNumber != null || data.number != null) ? data : null);
    var sequence = ticket && ticket.sequenceNumber != null ? ticket.sequenceNumber
      : ticket && ticket.number != null ? ticket.number
        : ticket && ticket.queueNo != null ? ticket.queueNo
        : data && data.queueNo != null ? data.queueNo
          : payload && payload.queueNo != null ? payload.queueNo
            : data && data.number;
    if (sequence == null || sequence === '' || !Number.isFinite(Number(sequence))) {
      throw new Error('The queue-number API response must include queueNo or a ticket number.');
    }
    return Object.assign({}, ticket || {}, {
      sequenceNumber: Number(sequence),
      number: Number(sequence),
      estimatedWait: data && data.estimatedWait,
      aheadCount: data && data.aheadCount
    });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function setPrintStatus(message, isError) {
    var status = byId('qk-print-status');
    status.textContent = message;
    status.hidden = !message;
    status.setAttribute('data-tone', isError ? 'error' : 'success');
  }

  function printQueueTicket(ticket, provisional) {
    var iframe;
    try {
      var branch = state.branch || {};
      var printedAt = new Date().toLocaleString();
      var estimatedWait = Number(ticket.estimatedWait);
      var estimateMarkup = Number.isFinite(estimatedWait) && estimatedWait > 0
        ? '<p class="estimate">Estimated wait: ' + escapeHtml(estimatedWait) + ' min</p>'
        : '';
      var provisionalMarkup = provisional
        ? '<p class="provisional">PROVISIONAL — PLEASE CONFIRM WITH STAFF</p>'
        : '';
      var addressMarkup = branchAddress(branch)
        ? '<p class="address">' + escapeHtml(branchAddress(branch)) + '</p>'
        : '';
      var ticketMarkup = '<main>' +
        '<p class="eyebrow">WELCOME TO</p>' +
        '<h1>' + escapeHtml(branchName(branch) || 'Restaurant') + '</h1>' +
        addressMarkup +
        '<hr><p class="label">YOUR QUEUE NUMBER</p>' +
        '<p class="number">' + escapeHtml(formatTicketNumber(ticket.sequenceNumber)) + '</p>' +
        '<p class="party">' + escapeHtml(guestDescription(ticket)) + '</p>' +
        estimateMarkup +
        provisionalMarkup +
        '<hr><p class="footer">Please wait nearby. Your number will be called when your table is ready.</p>' +
        '<p class="time">' + escapeHtml(printedAt) + '</p>' +
        '</main>';
      var printCss = '@page{size:80mm auto;margin:3mm}*{box-sizing:border-box}html,body{width:74mm;margin:0;padding:0;background:#fff;color:#000;font-family:Arial,sans-serif}main{width:100%;text-align:center;padding:2mm 1mm}h1{font-size:17pt;margin:0 0 2mm;font-weight:800}.eyebrow,.label{font-size:9pt;letter-spacing:1px;font-weight:700;margin:0 0 2mm}.address{font-size:9pt;margin:0 0 3mm}.number{font-size:42pt;font-weight:900;line-height:1;margin:2mm 0}.party{font-size:12pt;font-weight:700;margin:3mm 0}.estimate{font-size:10pt;margin:2mm 0}.provisional{font-size:9pt;font-weight:800;border:1px solid #000;padding:2mm;margin:3mm 0}.footer{font-size:9pt;line-height:1.35;margin:3mm 0}.time{font-size:8pt;margin:2mm 0}hr{border:0;border-top:1px dashed #000;margin:3mm 0}';

      iframe = document.getElementById('qk-thermal-print-frame');
      if (iframe) iframe.remove();
      iframe = document.createElement('iframe');
      iframe.id = 'qk-thermal-print-frame';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.cssText = 'position:fixed;left:0;top:0;width:80mm;height:1px;border:0;opacity:0;pointer-events:none;z-index:-1;';
      document.body.appendChild(iframe);

      var doc = iframe.contentDocument || iframe.contentWindow.document;
      doc.open();
      doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Queue ticket</title><style>' +
        printCss + '</style></head><body>' + ticketMarkup + '</body></html>');
      doc.close();

      var finish = function() {
        try {
          var htmlContent = doc.documentElement.outerHTML;
          var printBridge = window.posLauncher &&
            typeof window.posLauncher.silentPrint === 'function'
            ? window.posLauncher
            : window.androidKiosk &&
              typeof window.androidKiosk.silentPrint === 'function'
              ? window.androidKiosk
              : null;

          if (printBridge) {
            printBridge.silentPrint.call(printBridge, htmlContent);
            setPrintStatus('Ticket sent to the printer.', false);
          } else {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
            setPrintStatus('Print dialog opened. Choose a printer to print your ticket.', false);
          }
        } catch (error) {
          console.error('Queue ticket printing failed:', error);
          setPrintStatus('Ticket issued, but printing failed: ' + error.message, true);
        }
        window.setTimeout(function() {
          if (iframe && iframe.parentNode) iframe.remove();
        }, 1500);
      };

      if (doc.readyState === 'complete') {
        window.setTimeout(finish, 120);
      } else {
        iframe.onload = function() { window.setTimeout(finish, 120); };
      }
      setPrintStatus('Preparing your printed ticket…', false);
    } catch (error) {
      console.error('Could not prepare queue ticket for printing:', error);
      setPrintStatus('Ticket issued, but printing could not be prepared: ' + error.message, true);
      if (iframe && iframe.parentNode) iframe.remove();
    }
  }

  function clearTicketConfirmationTimers() {
    if (ticketConfirmationTimer) window.clearTimeout(ticketConfirmationTimer);
    if (ticketCountdownInterval) window.clearInterval(ticketCountdownInterval);
    ticketConfirmationTimer = null;
    ticketCountdownInterval = null;
  }

  function updateTicketCountdown() {
    if (!state.pendingConfirmation) return;
    var remaining = Math.max(
      0,
      Math.ceil((state.pendingConfirmation.expiresAt - Date.now()) / 1000)
    );
    byId('qk-countdown').textContent = String(remaining);
  }

  function showTicketModal(ticket, provisional) {
    clearTicketConfirmationTimers();
    state.pendingConfirmation = {
      ticket: ticket,
      provisional: provisional,
      expiresAt: Date.now() + CONFIRM_TIMEOUT_MS,
      canceling: false
    };
    byId('qk-issued-number').textContent = formatTicketNumber(ticket.sequenceNumber);
    byId('qk-issued-party').textContent = guestDescription(ticket) + ' in your party';
    byId('qk-provisional-note').hidden = !provisional;
    byId('qk-modal-countdown').hidden = false;
    byId('qk-modal-status').hidden = true;
    byId('qk-modal-status').textContent = '';
    byId('qk-print-status').hidden = true;
    byId('qk-print-ticket').disabled = false;
    byId('qk-cancel-retry').hidden = true;
    updateTicketCountdown();

    var dialog = byId('qk-ticket-dialog');
    if (!dialog.open) dialog.showModal();
    ticketCountdownInterval = window.setInterval(updateTicketCountdown, 250);
    ticketConfirmationTimer = window.setTimeout(cancelPendingTicket, CONFIRM_TIMEOUT_MS);
  }

  function confirmTicketPrint() {
    var confirmation = state.pendingConfirmation;
    if (!confirmation || confirmation.canceling) return;
    clearTicketConfirmationTimers();
    state.pendingConfirmation = null;
    byId('qk-cancel-retry').hidden = true;
    var dialog = byId('qk-ticket-dialog');
    if (dialog.open) dialog.close();
    printQueueTicket(confirmation.ticket, confirmation.provisional);
  }

  function removeTicketFromLocalLists(ticket) {
    state.serverTickets = state.serverTickets.filter(function(item) {
      return !sameTicket(item, ticket);
    });
    state.optimisticTickets = state.optimisticTickets.filter(function(item) {
      return !sameTicket(item, ticket);
    });
    state.pendingTickets = state.pendingTickets.filter(function(item) {
      return !sameTicket(item, ticket);
    });
  }

  async function cancelPendingTicket() {
    var confirmation = state.pendingConfirmation;
    if (!confirmation || confirmation.canceling) return;
    clearTicketConfirmationTimers();
    confirmation.canceling = true;
    byId('qk-modal-countdown').hidden = true;
    byId('qk-modal-status').textContent = 'Time expired. Cancelling your ticket…';
    byId('qk-modal-status').hidden = false;
    byId('qk-cancel-retry').hidden = true;
    byId('qk-print-ticket').disabled = true;

    try {
      if (confirmation.provisional) {
        var previousPending = state.pendingTickets.slice();
        removeTicketFromLocalLists(confirmation.ticket);
        if (!writeCache()) {
          state.pendingTickets = previousPending;
          throw new Error('This device could not save the cancellation.');
        }
      } else {
        var response = await fetch(getEndpointUrl(CANCEL_ENDPOINT), {
          method: 'POST',
          headers: makeHeaders(),
          body: JSON.stringify({
            branchId: state.branchId,
            clientTicketId: confirmation.ticket.clientTicketId
          })
        });
        var result = await readResponse(response);
        if (result.cancelled !== true || String(result.status).toUpperCase() !== 'CANCELLED') {
          throw new Error(result.error || 'The server did not confirm cancellation.');
        }
        removeTicketFromLocalLists(confirmation.ticket);
      }

      state.pendingConfirmation = null;
      var dialog = byId('qk-ticket-dialog');
      if (dialog.open) dialog.close();
      renderQueue();
      showMessage('Ticket ' + formatTicketNumber(confirmation.ticket.sequenceNumber) +
        ' was cancelled because it was not printed in time.', 'success');
      if (!confirmation.provisional) {
        refreshTickets().catch(function(error) {
          showMessage('Ticket cancelled, but the waiting list could not be refreshed: ' + error.message, 'warning');
        });
      }
    } catch (error) {
      confirmation.canceling = false;
      byId('qk-modal-status').textContent =
        'The ticket may still be active. Print it to keep the ticket, or retry cancellation. ' + error.message;
      byId('qk-modal-status').hidden = false;
      byId('qk-print-ticket').disabled = false;
      byId('qk-cancel-retry').hidden = false;
    }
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
      branchId: state.branchId,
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
        var issueResponse = await fetch(getEndpointUrl(ISSUE_ENDPOINT), {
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
        ticket.branchId = ticket.branchId || state.branchId;
        ticket.adults = adults;
        ticket.children = children;
        ticket.partySize = adults + children;
        ticket.status = ticket.status || 'WAITING';
        state.optimisticTickets.push(ticket);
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

    renderQueue();
    state.issuing = false;
    byId('qk-submit').querySelector('span:last-child').textContent = 'Get a queue ticket';
    setConnectionStatus();
    showTicketModal(ticket, provisional);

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
      var response = await fetch(getEndpointUrl(SYNC_ENDPOINT), {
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
    if (!navigator.onLine || !state.branchId) {
      renderQueue();
      return;
    }
    var response = await fetch(getEndpointUrl(LIST_ENDPOINT, {
      branchId: state.branchId
    }), {
      method: 'GET',
      headers: makeHeaders()
    });
    var result = await readResponse(response);
    var refreshedTickets = toTicketArray(result);
    state.optimisticTickets = state.optimisticTickets.filter(function(ticket) {
      var serverTicket = refreshedTickets.find(function(item) {
        return sameTicket(item, ticket);
      });
      return !serverTicket || isWaiting(serverTicket);
    });
    state.serverTickets = refreshedTickets;
    state.lastSequence = Math.max(state.lastSequence, maxSequence(state.serverTickets));
    writeCache();
    renderQueue();
    var unconfirmedTickets = state.optimisticTickets.filter(function(ticket) {
      return !refreshedTickets.some(function(item) {
        return sameTicket(item, ticket);
      });
    });
    if (unconfirmedTickets.length) {
      showMessage('The server has not confirmed ticket ' +
        formatTicketNumber(unconfirmedTickets[0].sequenceNumber) +
        ' yet; it remains visible on this kiosk.', 'warning');
    }
  }

  function init() {
    root = document.getElementById('queue-kiosk');
    if (!root) return;
    formData = window.form && window.form.data ? window.form.data : {};
    state.branches = getBranches();
    renderBranchOptions();
    var requestedBranchId = getBranchContext();
    state.branch = findBranch(requestedBranchId);
    if (state.branch) {
      state.branchId = branchId(state.branch);
      state.serverTickets = ticketsForBranch(state.branchId);
    } else {
      state.branchId = '';
      state.serverTickets = [];
    }
    state.serviceDate = localDateKey(new Date());
    if (!state.branch && requestedBranchId) {
      renderBranchHeader('The requested branch was not found. Select an available branch to continue.');
    } else {
      renderBranchHeader('');
    }
    state.lastSequence = maxSequence(state.serverTickets);
    if (state.branchId) readCache();
    state.lastSequence = Math.max(state.lastSequence, maxSequence(state.serverTickets));
    renderQueue();
    setConnectionStatus();
    connectQueueSocket();

    byId('qk-branch-select').addEventListener('change', function(event) {
      var selectedBranch = findBranch(event.target.value);
      if (!selectedBranch) return;
      state.branch = selectedBranch;
      state.branchId = branchId(selectedBranch);
      state.serverTickets = ticketsForBranch(state.branchId);
      state.optimisticTickets = [];
      state.pendingTickets = [];
      state.lastSequence = maxSequence(state.serverTickets);
      readCache();
      state.lastSequence = Math.max(state.lastSequence, maxSequence(state.serverTickets));
      renderBranchHeader('');
      renderQueue();
      setConnectionStatus();
      if (navigator.onLine) {
        refreshTickets().catch(function(error) {
          showMessage('Could not load this branch’s waiting list: ' + error.message, 'warning');
        });
      }
    });

    root.addEventListener('click', function(event) {
      var stepButton = event.target.closest('[data-step-target]');
      if (stepButton) {
        var input = byId(stepButton.getAttribute('data-step-target'));
        var min = Number(input.min);
        var max = Number(input.max);
        input.value = Math.max(min, Math.min(max, Number(input.value) + Number(stepButton.getAttribute('data-step'))));
      } else if (event.target.closest('#qk-print-ticket')) {
        confirmTicketPrint();
      } else if (event.target.closest('#qk-cancel-retry')) {
        cancelPendingTicket();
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

    byId('qk-ticket-dialog').addEventListener('cancel', function(event) {
      event.preventDefault();
      cancelPendingTicket();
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
    if (navigator.onLine && state.branchId) {
      refreshTickets().catch(function(error) {
        showMessage('Could not load this branch’s waiting list: ' + error.message, 'warning');
      });
    }
    document.addEventListener('visibilitychange', function() {
      if (!document.hidden && navigator.onLine && state.branchId) {
        scheduleQueueRefresh();
      }
    });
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
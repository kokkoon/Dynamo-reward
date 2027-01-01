function refreshBoard() {
    fetch(`/reward/endpoint/queue-tickets`, {
        method: "GET",
        headers: { "Content-Type": "application/json" }
    })
        .then(response => {
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        })
        .then(result => {
            console.log('API Response:', result); // Debug log
            
            // Ensure we have an array
            const tickets = result.data || result || [];
            
            // Render the data
            renderBoard(tickets[0]);
            updateCount(tickets[0]);
        })
        .catch(error => {
            console.error('Board Refresh Error:', error);
        });
}

function renderBoard(tickets) {
  console.log('tickets', tickets.a)
  const board = $('#board-content');
  
  const activeTickets = Array.isArray(tickets.a) ? tickets.a : [];
  const historyTickets = Array.isArray(tickets.h) ? tickets.h : [];
  
  board.empty();
  
  let html = `
  <main id="board-content" class="board-content">
  <section class="queue-section">
    <h2 class="section-title">Current Queue</h2>
    <div id="active-list" class="sticky-grid sortable-list">`;
    
  if (activeTickets.length < 6) {
    activeTickets.forEach((x, index) => {
        html += `<div data-id="${x._id}" class="sticky-note ${x.status.toLowerCase()}">
          <div class="q-content">
            <span class="q-number">A${x.number}</span>
          </div>
          <span class="wait-time">Est: ${(index+1) * 3} mins</span>
          <span class="status">${x.status || "WAITING"}</span>
        </div>`
    });
    for (let i = 0; i < (5 - activeTickets.length); i++) {
      html += `<div class="sticky-note placeholder">
          <span class="placeholder-text">Awaiting...</span>
      </div>`
    }
  } else {
    activeTickets.forEach((x, index) => {
        if (index === 9 && activeTickets.length > 10) {
          html += `<div class="sticky-note stack-card">
              <div class="stack-text">${activeTickets.length - 9 } MORE IN QUEUE</div>
          </div>`
          return false;
        }
        if (index < 10) {
          html += `<div data-id="${x._id}" class="sticky-note ${x.status.toLowerCase()}">
            <div class="q-content">
              <span class="q-number">A${x.number}</span>
            </div>
            <span class="wait-time">Est: ${(index+1) * 3} mins</span>
            <span class="status">${x.status || "WAITING"}</span>
          </div>`
        }
    })
  }
  
  html += `  </div>
  </section>
  <section class="queue-section history">
    <h2 class="section-title">Recently Called / Missed</h2>
    <div id="history-list" class="sticky-grid sortable-list">`
  historyTickets.forEach((x, index) => {
        html += `<div data-id="${x._id}" class="sticky-note ${x.status.toLowerCase()}">
          <span class="q-number">A${x.number}</span>
          <span class="status">${x.status}</span>
        </div>`
  });
  html += `   <div class="sticky-note called">
        <span class="q-number">A100</span>
        <span class="status">CALLED</span>
      </div>
      <div class="sticky-note missed">
        <span class="q-number">A099</span>
        <span class="status">MISSED</span>
      </div>
      <div class="sticky-note called">
        <span class="q-number">A098</span>
        <span class="status">CALLED</span>
      </div>
      <div class="sticky-note called">
        <span class="q-number">A097</span>
        <span class="status">CALLED</span>
      </div>
    </div>
  </section>
</main>
  `;
  
  board.html(html);
  
  // --- RE-ATTACH SORTABLE ---
  initSortable();
}

function updateCount(tickets) {
  $('#total-count').text(tickets.a.length)
}

function updateTicketStatus(id, newStatus) {
    fetch('/reward/endpoint/update-ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: id, status: newStatus })
    })
    .then(res => res.json())
    .then(result => {
        console.log("result", result);
        if(result.success) {
            refreshBoard(); // Refresh to sync with DB
        }
    });
}

function initSortable() {
    const lists = document.querySelectorAll('.sortable-list');
    lists.forEach(el => {
        const oldInstance = Sortable.get(el);
        if (oldInstance) oldInstance.destroy();

        new Sortable(el, {
            group: 'queue',
            animation: 150,
            ghostClass: 'sortable-ghost',
            onEnd: function (evt) {
                const itemEl = evt.item;
                const ticketId = $(itemEl).data('id');
                
                // 1. ACTIVE -> HISTORY (The standard workflow)
                if (evt.from.id === 'active-list' && evt.to.id === 'history-list') {
                    const action = confirm("Mark as CALLED? (Cancel to mark as MISSED)");
                    const statusStr = action ? 'CALLED' : 'MISSED';
                    updateTicketStatus(ticketId, statusStr);
                }
                
                // 2. HISTORY -> ACTIVE (The recovery workflow)
                else if (evt.from.id === 'history-list' && evt.to.id === 'active-list') {
                    const revert = confirm("Return this ticket to the active queue (WAITING)?");
                    
                    if (revert) {
                        // Update DB to WAITING
                        updateTicketStatus(ticketId, "WAITING");
                    } else {
                        /** * IMPORTANT: Manual Revert
                         * If user cancels, we must physically move the card back to the history list
                         * because Sortable has already finished the DOM move.
                         */
                        evt.from.appendChild(itemEl); 
                        console.log("Move cancelled, ticket remains in history.");
                    }
                }
            }
        });
    });
}

$(document).ready(function(){
  const socket = io('https://dynamo.glozic.dev', {
    transports: ["websocket"]
  });
  
  socket.on("queue_update", (msg) => {
    console.log("Socket received:", msg);
    refreshBoard();
  });
  
  // Listen for successful connection
  socket.on("connect", () => {
    console.log("Connected to server");
  });
  
  // Listen for disconnection
  socket.on("disconnect", () => {
    console.log("Disconnected from server");
  });

  
  const qrContainer = document.getElementById('qr-container');
  const targetUrl = window.location.origin + "/reward/page/public/join-queue";

  if (qrContainer) {
    // 2. Find the inner div or canvas that holds the QR
    const clickableArea = qrContainer.querySelector('[ref="react-ed6wa3g"]') || qrContainer;

    // 3. Style it to look clickable
    clickableArea.style.cursor = "pointer";
    clickableArea.style.display = "inline-block";

    // 4. Add the click functionality
    clickableArea.addEventListener('click', function() {
      window.open(targetUrl, '_blank');
    });
  }
  
  // Initial call to attach Sortable to the server-rendered HTML
  initSortable();
    
  // Click logic: ONLY for items inside #active-list
  $(document).on('click', '.sticky-note', function(e) {
      // 1. Check if the parent is the active-list
      // If it's in history-list, we stop here.
      if ($(this).closest('#active-list').length === 0) return;
  
      // 2. Skip if it's a placeholder or stack-card
      if ($(this).hasClass('placeholder') || $(this).hasClass('stack-card')) return;
  
      // 3. Skip if the card is currently being dragged
      if ($(this).hasClass('sortable-chosen')) return;
  
      const ticketId = $(this).data('id');
      const currentNum = $(this).find('.q-number').text();
      
      const newStatus = confirm(`Call ${currentNum}? \n\nClick OK to CALL \nClick Cancel to MARK MISSED.`);
      const statusStr = newStatus ? 'CALLED' : 'MISSED';
      
      updateTicketStatus(ticketId, statusStr);
  });
  
})
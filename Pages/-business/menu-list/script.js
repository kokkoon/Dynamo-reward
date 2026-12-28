$(document).ready(function(){
  const currency = form.data.paymentDetails.currency || "USD";
  const app = form.data.app.name || "reward";
  const host = form.data.host;
  const table = new DataTable('#example', {
    processing: true,
    serverSide: true,
    pageLength:15,
    searching: true,
    ordering: true,
    order: [[1, 'desc']],
    // Added the "select" option to enable the DataTables Select extension.
    // The style 'os' provides OS-style selection (e.g., Ctrl/Cmd + click).
    select: {
        style: 'os',
        selector: 'td:first-child' // Target the first cell for the checkbox
    },
    // ** Select END **
    ajax: {
      url: `${host}/endpoint/menu`,
      type: 'POST',
      contentType: 'application/json',
      headers: {
        "tenant" : "dynamo",
        "Authorization": "Bearer 	Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
      },
      data: function (d) {
        // Translate DataTables pagination to your API
        const payload = {
          pageNo: Math.floor(d.start / d.length) + 1,
          pageLength: d.length,
        };
        const keyword = $('#example_filter input').val(); //?.toLowerCase() || '';

        payload.category = formio?.data?.category || "";
        payload.startDate = formio.data.startDate;
        payload.endDate = formio.data.endDate;
        if (keyword != '') {
          payload.search = keyword;
        }
       
        return JSON.stringify(payload); // Send as JSON body
      },
      dataFilter: function (response) {
        const json = JSON.parse(response);
        console.log("json", json)
    
        // Add required fields
        const transformed = {
          data: json.data,
          recordsTotal: json.total || 0,
          recordsFiltered: json.total || 0
        };
    
        return JSON.stringify(transformed);
      },
      dataSrc: function (json) {
        // Map your server's response to DataTables format
        return json.data;
      }
    },
    columns: [
      { data: '_id' },
      { data: 'sid' },
      { data: 'name' },
      { data: 'type', defaultContent: '' },
      { data: 'orderable', defaultContent: '' },
      { data: 'category.label', defaultContent: '' },
      { data: 'shortDescription', defaultContent: '' },
      { data: 'price', defaultContent: 0 },
      { data: 'prepStation', defaultContent: '' },
      { data: '_id' }
    ],
    columnDefs: [
      {
        targets: 0,
        orderable: false,
        className: "select-checkbox",
        //render: () => ''
        // ** FIX START **
        // The render function is no longer needed.
        // The 'select' extension will automatically handle rendering the checkbox.
        render: function (data, type, row, meta) {
          return '';
        }
        // ** FIX END **
      },
      {
        targets: 4,
        render: (data) => {
          const orderable = data ? 'Yes' : 'No';
          return orderable;
        }
      },
      {
        targets: 6,
        className: 'forth-column',
        width: '200px',
        render: function (data, type, row) {
          return data?.length > 60 ? 
            data.substr(0, 60) + '...' :
            data;
        }
      },
      {
        targets: 7,
        render: (data) =>
          Number(data?.grandTotal || 0).toLocaleString("en-GB", {
            style: "currency",
            currency: currency
          })
      },
      {
        "targets": 9,
        "render": function (data, type, row, meta) {
          return `<a target="_self" href="${host}/page/business/menu-item/${data}" class="btn btn-outline-primary btn-sm" role="button" style="padding: .1rem .5rem"><i class="fa fa-expand" style="padding:0px 2px; font-size:12px;"></i></a>`
        }
      }
    ],
    drawCallback: function () {
      $('#download_wrapper').addClass('mr-3').prependTo($('#example_filter'));
      $('#example_filter input').css('width', '180px');
      $('#download_wrapper').css('width', '400px');
    },
  });
  
   // ==========================================
  // MENU EDIT API - PUT
  // URL: menu-edit
  // ==========================================

  $("#example tbody").on("click", ".menu-edit-btn", function () {

    const menuId = $(this).data("menu-id");

    console.log("Menu ID:", menuId);

    if (!menuId) {
      console.error("Menu ID not found");
      return;
    }

    $.ajax({

      // PUT Menu Edit API
      url: `${host}/endpoint/menu-edit`,

      type: "PUT",

      contentType: "application/json",

      headers: authHeaders,

      // Send menu ID
      data: JSON.stringify({
        _id: menuId
      }),

      success: function (response) {

        console.log("Menu Edit API Response:", response);

        // After successful edit API call,
        // open the menu edit page
        window.location.href =
          `${host}/page/business/menu-item/${menuId}`;
      },

      error: function (xhr) {

        console.error(
          "Menu Edit API Error:",
          xhr.responseJSON || xhr.responseText
        );

        alert("Unable to edit menu.");
      }
    });
  });

  // You can listen for 'select' and 'deselect' events to get the selected data
  table.on('select', function (e, dt, type, indexes) {
    const selectedData = table.rows(indexes).data().toArray();
    console.log('Selected Rows:', selectedData);
    // You can now process the selected data here
  });

  table.on('deselect', function (e, dt, type, indexes) {
    const deselectedData = table.rows(indexes).data().toArray();
    console.log('Deselected Rows:', deselectedData);
  });
    
  // Filter UI styling
  const search = document.querySelector("#example_filter");
  search.classList.add("mt-2", "ml-auto", "d-flex");
  document.querySelector("#example_filter>label").classList.add("d-flex");

  // Reload table on form filter change
  formio.on('change', function (event) {
    console.log("event changed", event.changed);
    if (['category', 'endDate', 'startDate'].includes(event?.changed?.component?.key)) {
      table.ajax.reload();
    }
  });
})
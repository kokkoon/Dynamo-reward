$(document).ready(function() {
  var appName = 'reward';
 appName = window.form.data.appDetails.name || 'reward';
    // Listen for Bootstrap tab change instances
    $('button[data-toggle="pill"]').on('shown.bs.tab', function (e) {
        const activeTabId = $(e.target).attr('id');
        const toolbar = $('#hub-action-toolbar');
        
        toolbar.empty();
        
        if (activeTabId === 'stamps-tab') {
            
        } else if (activeTabId === 'campaigns-tab') {
            toolbar.append(`
                <button type="button" id="btn-create-campaign" class="btn btn-primary rounded-pill px-4 d-flex align-items-center gap-2">
                    <span class="material-icons font-size-18">add_box</span> Create Voucher Campaign
                </button>
            `);
        } else if (activeTabId === 'balances-tab') {
            
        }
    });
    
    const campaignModal = $('#campaignModal');

    // --- CASE A: TRIGGER EMPTY ADD MODAL ---
    $(document).on('click', '#btn-create-campaign', function() {
        const $form = $('#campaign-submission-form');
    
        // Check if the form actually exists in the DOM first
        if ($form.length > 0) {
            $form[0].reset();
        } else {
            console.error("DOM Error: #campaign-submission-form was not located on this page instance.");
        }
        $('#campaign-id').val(''); // Empty ID denotes an insert execution
        
        // Update UI Context Strings
        $('#modal-action-title').text('Create New Voucher Campaign');
        $('.bg-navy').removeClass('bg-warning-dark').addClass('bg-navy');
        $('#camp-close').prop('checked', false);
        
        // Auto-assign today's standard ISO format date to start string
        $('#camp-start-date').val(new Date().toISOString().substring(0, 10));
        
        campaignModal.modal('show');
    });

    // --- CASE B: TRIGGER POPULATED EDIT MODAL ---
    $(document).on('click', '.btn-edit-campaign', function() {
        const campaignId = $(this).closest('.campaign-card-wrapper').attr('data-id');
        const campaign = form.data.voucherCampaigns.find(c => c._id === campaignId);

        if (!campaign) return;

        // Populate fields with precision schema layout matching
        $('#campaign-id').val(campaign._id);
        $('#camp-name').val(campaign.name);
        $('#camp-price').val(campaign.price);
        $('#camp-description').val(campaign.description);
        $('#camp-quantity').val(campaign.quantity);
        $('#camp-validity').val(campaign.validityPeriod);
        
        // Substring boundary splits out date timestamps safely
        $('#camp-start-date').val(campaign.startDate ? campaign.startDate.substring(0, 10) : '');
        $('#camp-end-date').val(campaign.endDate ? campaign.endDate.substring(0, 10) : '');
        
        // Set Archived closure toggle state
        $('#camp-close').prop('checked', campaign.close);

        // Bind multi-select array strings values correctly
        $('#camp-applicable-items').val(campaign.applicableItems || []);

        // Update Header UI visuals to show an active mutation state
        $('#modal-action-title').text(`Edit Campaign Properties (#${campaign.sid})`);
        
        campaignModal.modal('show');
    });

    // --- CASE C: AJAX PROCESSING SUBMISSION ROUTINE ---
    $('#campaign-submission-form').on('submit', function(e) {
        e.preventDefault();
        
        const campaignId = $('#campaign-id').val();
        const isEditMode = campaignId !== '';
        
        // Construct transaction object payload matching MongoDB shapes
        const payload = {
            name: $('#camp-name').val(),
            price: parseFloat($('#camp-price').val()),
            description: $('#camp-description').val(),
            quantity: parseInt($('#camp-quantity').val()),
            validityPeriod: parseInt($('#camp-validity').val()),
            startDate: $('#camp-start-date').val() + "T00:00:00+08:00",
            endDate: $('#camp-end-date').val() ? ($('#camp-end-date').val() + "T00:00:00+08:00") : "",
            applicableItems: $('#camp-applicable-items').val() || [],
            close: $('#camp-close').is(':checked')
        };

        const targetUrl = isEditMode ? `/${appName}/endpoint/campaign/update` : `/${appName}/endpoint/campaign/create`;
        if(isEditMode) payload.campaignId = campaignId;

        $.ajax({
            url: targetUrl,
            type: "POST",
            contentType: "application/json",
            headers: {
                "Authorization": "Bearer " + "{{form.data.access_token}}",
                "tenant": "dynamo"
            },
            data: JSON.stringify(payload),
            beforeSend: function() {
                $('#btn-save-campaign-modal').prop('disabled', true).text('Syncing Catalog...');
            },
            success: function(response) {
                campaignModal.modal('hide');
                alert(isEditMode ? "Campaign settings saved!" : "Campaign successfully added!");
                window.location.reload(); // Refresh viewport layout to display new parameters row
            },
            error: function(xhr) {
                alert("Error synchronizing profile data: " + (xhr.responseJSON ? xhr.responseJSON.message : xhr.statusText));
                $('#btn-save-campaign-modal').prop('disabled', false).text('Apply Data Parameters');
            }
        });
    });
    
});
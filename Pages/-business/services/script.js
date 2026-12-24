$(document).ready(function(){const serviceModal = $('#serviceModal');
    var appName = 'reward';
    appName = window.form.data.appDetails.name || 'reward';
    // Safety check cache container reference array 
    // Fallback to empty array if the document compiler template context is missing
    const catalogServices = (typeof form !== 'undefined' && form.data && form.data.services) ? form.data.services : [];

    // ==========================================
    // ACTION A: TRIGGER BLANK INSERT MODAL
    // ==========================================
    $(document).on('click', '#btn-add-service', function() {
        const $form = $('#service-submission-form');
        if ($form.length > 0) $form[0].reset();
        
        $('#service-id').val(''); // Empty string flags system to push a fresh record
        $('#service-modal-title').text('Add New Service Offering');
        $('#service-is-new').prop('checked', false);
        
        serviceModal.modal('show');
    });

    // ==========================================
    // ACTION B: TRIGGER POPULATED EDIT MODAL
    // ==========================================
    $(document).on('click', '.btn-edit-service', function() {
        const serviceId = $(this).closest('.service-management-row').attr('data-id');
        const service = catalogServices.find(s => s._id === serviceId);

        if (!service) {
            console.error("Data mapping error: Target _id was not found inside local arrays.");
            return;
        }

        // Pre-populate input values
        $('#service-id').val(service._id);
        $('#service-name').val(service.name);
        $('#service-code').val(service.serviceCode || '');
        $('#service-price').val(service.price);
        $('#service-time').val(service.standardServiceTime);
        $('#service-buffer').val(service.standardBufferTime);
        $('#service-short-desc').val(service.shortDescription || '');
        $('#service-desc').val(service.description || '');
        
        // Handle custom flag tracking checks
        $('#service-is-new').prop('checked', !!service.isNew);

        $('#service-modal-title').text(`Modify Service Profile — ${service.name}`);
        serviceModal.modal('show');
    });

    // ==========================================
    // ACTION C: AJAX FORM DATA SUBMISSION
    // ==========================================
    $('#service-submission-form').on('submit', function(e) {
        e.preventDefault();

        const serviceId = $('#service-id').val();
        const isEditMode = serviceId !== '';

        // Formulate target document payload matching MongoDB shape structures
        const payload = {
            name: $('#service-name').val(),
            serviceCode: $('#service-code').val().trim(),
            price: parseFloat($('#service-price').val()),
            standardServiceTime: parseInt($('#service-time').val(), 10),
            standardBufferTime: parseInt($('#service-buffer').val(), 10),
            shortDescription: $('#service-short-desc').val(),
            description: $('#service-desc').val(),
            isNew: $('#service-is-new').is(':checked')
        };

        const targetUrl = isEditMode ? `/${appName}/endpoint/service/update` : `/${appName}/endpoint/service/create`;
        if (isEditMode) payload.serviceId = serviceId;

        $.ajax({
            url: targetUrl,
            type: "POST",
            contentType: "application/json",
            headers: {
                "Authorization": "Bearer " + (typeof accessToken !== 'undefined' ? accessToken : ''),
                "tenant": "dynamo",
            },
            data: JSON.stringify(payload),
            beforeSend: function() {
                $('#btn-save-service-modal').prop('disabled', true).text('Updating Catalog...');
            },
            success: function(response) {
                serviceModal.modal('hide');
                alert(isEditMode ? "Service parameters updated successfully!" : "New service compiled into catalog!");
                window.location.reload(); // Hard refresh display parameters
            },
            error: function(xhr) {
                alert("Synchronization error reported: " + (xhr.responseJSON ? xhr.responseJSON.message : xhr.statusText));
                $('#btn-save-service-modal').prop('disabled', false).text('Save Service Profile');
            }
        });
    });
})
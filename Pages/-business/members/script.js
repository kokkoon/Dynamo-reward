$(document).on("click", ".btn-delete-member", async function () {

    const memberId = $(this).closest(".member-management-row").data("id");
    const $btn = $(this);
var appName = 'reward';
 appName = window.form.data.appDetails.name || 'reward';
    $btn.prop("disabled", true);

    try {
        const response = await fetch(
            `${window.location.origin}/${appName}/endpoint/remove-member`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "tenant": "dynamo",
                    "Authorization": "Bearer Qa3h1l2XGoDs8qbGwRXqmRPYQYUEOZWuruGf5ptg"
                },
                body: JSON.stringify({
                    memberId
                })
            }
        );

        const result = await response.json();

        if (result.status) {
            window.location.reload();
        } else {
            console.error(result.message || "Failed to remove member.");
            $btn.prop("disabled", false);
        }

    } catch (error) {
        console.error(error);
        $btn.prop("disabled", false);
    }
});
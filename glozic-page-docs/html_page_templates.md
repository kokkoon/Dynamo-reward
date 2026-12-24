# HTML page templates & JS refresh APIs

Source of truth for Studio HTML pages (`pageType: "html"`), matching Create Page help and the Code editor hints.

## Builder vs custom HTML

- Builder tags use the attribute `data-hb-id`.
- Other tags are custom HTML.
- Templates compile with **Lodash** (`lodash/template`), with Mustache-style `{{ }}` also supported for output.

## Lodash control flow

```html
<% if (data.DataTest && data.DataTest.length) { %>
  <% _.each(data.DataTest, function(item) { %>
    <div data-sid="<%= item.sid %>"><%= item.name %></div>
  <% }); %>
<% } %>
```

- Logic / loops: `<% ... %>`
- Output: `<%= expr %>` **or** `{{ expr }}` (same meaning, inserted as-is, **not** HTML-escaped)
- HTML-escaped output: `<%- expr %>`. Use it for user-entered text.
- Close loops with `<% }); %>` and conditionals with `<% } %>`

## Globals available in HTML templates

| Name | Role |
| --- | --- |
| `form` | Host form object (`window.form`) |
| `data` | Page / variable data (`form.data`) |
| `user` | Current user payload when present |
| `_` | Lodash |
| `moment` | Date/time helpers |
| `bsonObjectid` / `ObjectId` | ObjectId helpers |
| `varVault` | Variable vault helpers (JS context) |

Prefer `data.yourVariable` for Values/Variables bound on the page.

## JS editor APIs (no full page reload)

Call these from the page **JS** file (`script.js`):

```javascript
// Re-call all Variables, then re-render HTML
await refreshVariables();

// Refresh one Variable
await refreshVariables('menuItems');

// Refresh selected Variables
await refreshVariables(['menuItems', 'ItemsCategories']);

// Re-render HTML from current form.data (no Variable re-fetch)
await refreshHtml();
```

## Safe JS patterns

```javascript
var form = window.form || { data: {} };
if (!form.data) form.data = {};

window.myAction = async function () {
  // mutate or trigger side effects, then:
  await refreshVariables(['menuItems']);
};
```

Functions referenced from HTML attributes must be on `window`.

## Payment CDN (optional Page Library)

Library URL (add under page Libraries):

`https://cdn.glozic.dev/libs/react-common-payment/1.0.3/react-common-payment.min.js`

Then use `window.paymentAdapter.createPayment({ ... })` from the JS editor (calls go through `cdn.glozic.dev/api/payment-proxy`).

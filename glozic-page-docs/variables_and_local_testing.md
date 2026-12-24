# Variables (`variables.json`) and local testing (`test-values.json`)

## variables.json: the real page Variables

This is the page's **Variables** list from Studio, exactly as Glozic stores it. On Glozic each Variable runs when the page loads, and its result becomes `form.data.<var>`.

```json
[
  { "var": "category", "type": "Input Variable", "defaultValue": "cat" },
  { "var": "menuItems", "type": "Collection", "connId": "menu_items", "filters": [], "dataOrder": "asc" },
  { "var": "title", "type": "Text", "defaultValue": "Our menu" },
  { "var": "total", "type": "JsExpression", "defaultValue": "return _var.menuItems.length;" }
]
```

| type | Result shape on Glozic |
| --- | --- |
| `Text`, `TextExpression`, `Input Variable` | string (`Input Variable` reads the URL query `?cat=...`) |
| `Number`, `NumberExpression` | number |
| `Json` | parsed JSON from `defaultValue` |
| `Collection`, `UsersData` | array of records |
| `Object` | one record (or `null`) |
| `User`, `App`, `Tenant`, `Document` | object |
| `Web request`, `Sharepoint` | API response |
| `JsExpression` | value returned by the code (`_var` = other Variables) |

Rules:
- Every item needs a unique `var` and a `type`. Order matters: later Variables can use earlier ones (`{{menuItems}}`, `_var.menuItems`).
- `variables.json` **is imported** into Glozic on Git Sync. Keep `connId`, filters and other settings valid.
- Never write `accessToken` here. Glozic keeps it and restores it on sync.

## test-values.json: sample data for local testing

The local preview (`node glozic-preview/server.js`) never calls Glozic. It loads Variables from this file instead:

```json
{
  "variables": {
    "category": "drinks",
    "menuItems": [
      { "_id": "65f0c1a2b3c4d5e6f7a8b9c0", "name": "Latte", "price": 4.5 }
    ],
    "title": "Our menu",
    "total": 1
  },
  "context": {
    "user": { "_id": "000000000000000000000001", "firstName": "Test", "email": "test.user@example.com", "status": true },
    "app": { "id": "", "name": "local-preview" },
    "tenant": { "name": "local" }
  }
}
```

- `variables.<var>` must have the **same shape** the real Variable returns (see the table above). That way code tested locally also works on Glozic.
- `context.user | app | tenant` → `user`, `form.user`, `data.user` (built-in on Glozic).
- When Studio syncs, it adds sample values for new Variables (up to 3 rows per list, from the real Variable when possible). It keeps values you edited and removes values for deleted Variables.
- `test-values.json` is **never imported** into Glozic.

## Writing code that works locally and on Glozic

```javascript
var items = (form.data.menuItems || []);          // real data may be empty
if (!items.length) { /* render empty state */ }

window.reloadMenu = async function () {
  await refreshVariables(['menuItems']);           // Glozic: re-calls the Variable; local: re-reads test-values.json
};
```

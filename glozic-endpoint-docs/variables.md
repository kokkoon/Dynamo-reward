# Endpoint Variables (`variables.json`)

This file is the endpoint **Variables** list. Glozic loads the array from top to bottom before the flow runs. A later Variable can use an earlier one. Flow nodes read a loaded Variable as `{{variableName}}`. JavaScript reads `_var.variableName`.

```json
[
  { "var": "req", "type": "Request" },
  { "var": "label", "type": "Input Variable", "defaultValue": "label", "version": "v2" },
  { "var": "menuItems", "type": "Collection", "connId": "paste-collection-id", "filters": [], "dataOrder": "asc" },
  { "var": "title", "type": "Text", "defaultValue": "Menu" },
  { "var": "total", "type": "JsExpression", "defaultValue": "return (_var.menuItems || []).length;" }
]
```

## Types

| type | What Glozic stores in `var` | Fields to set |
| --- | --- | --- |
| `Request` | Request object: `headers`, `body`, `params`, `query` | `var` only. Common name: `req`. Then `{{req.body.email}}` or `_var.req.body` |
| `Input Variable` | String from the query string or path | `defaultValue` is the **key**, not the value. `?label=Tea` with `"defaultValue": "label"` stores `Tea`. Missing key stores `""`. Set `"version": "v2"` |
| `Text` | `defaultValue` string | `defaultValue` |
| `Number` | `defaultValue` | `defaultValue` |
| `Json` | `defaultValue` | JSON text or object in `defaultValue` |
| `JsExpression` | Value returned by the script | `defaultValue` is JavaScript. `_var` is the Variables already loaded |
| `TextExpression` | Expression result as text | `defaultValue` |
| `NumberExpression` | Expression result as number | `defaultValue` |
| `Collection` | Array of records, or `[]` | `connId` is the collection `_id`. Optional `filters`, `dataOrder`, `isAllowPagination` |
| `Object` | One record, or empty | `connId` is the collection `_id`. `filters` select the record |
| `Web request` | API response | `url`, `reqMethod`, `reqHeaders`, `reqBody`, `contentType` |
| `User` | Current user object | `var` |
| `UsersData` | User list | `role_id` when the Studio Variable has one |
| `Tenant` | Tenant object | `var` |
| `App` | App object | `var` |
| `Document` | Document data | keep the fields Studio saved |

`user`, `tenant`, `app`, `request`, and `baseUrl` are also available as built-ins. See [schema.md](./schema.md).

## Collection and Object ids

`connId` is the collection `_id`, the same id Studio stores. It is not the collection name.

To use a collection:

1. Find a Variable or Collection node in this repository that already uses that collection.
2. Copy its `connId` or `collectionId`.
3. If no file has that id, add the Variable in Studio, sync, then edit the synced file.

Do not copy a `connId` from another app.

## Add a Variable

1. Append one object. `var` must be new. Names are compared exactly, and Studio also rejects a name that differs only by case.
2. Set `type` from the table.
3. Fill the fields for that type. For Collection and Object, copy a real `connId`.
4. Put it after every Variable it reads, and before every Variable or node that reads it.
5. Add the same key to `test-values.json` → `variables`. Use `""` for Text and Input Variable, `0` for Number, `[]` for Collection, `{}` for Object, Request, User, App, and Tenant.
6. Use the name in `flow.json` as `{{var}}`.

Input Variable example. The caller sends `?sku=A1`:

```json
{ "var": "sku", "type": "Input Variable", "defaultValue": "sku", "version": "v2" }
```

Wrong: `"defaultValue": "A1"`. That looks up a query key named `A1`.

Request body example. Add a Request Variable, then read the body in JS Editor:

```json
{ "var": "req", "type": "Request" }
```

```javascript
return { email: _var.req.body.email };
```

## Edit a Variable

Change its settings. Keep `var` unless you mean to rename it.

If you rename `var`:

1. Change `var` in `variables.json`.
2. Replace every `{{oldName}}` and `_var.oldName` in `flow.json` and in other Variables.
3. Rename the key in `test-values.json`.

If you change `type`, replace the settings with the fields of the new type, and change the test value to the new shape.

Keep `version`, `filters`, `collection_opration_version`, and other keys already on the object.

## Remove a Variable

1. Delete the object from `variables.json`.
2. Remove or rewrite every Variable and node that uses `{{thatName}}` or `_var.thatName`.
3. Delete the key from `test-values.json`.

## Rules

1. The file is a JSON array. Every item needs `var` and `type`.
2. `var` names are unique.
3. Load order is array order. Do not reference a Variable that appears later in the file.
4. Never write `accessToken`.
5. `variables.json` is imported on Git Sync. `test-values.json` is not.
6. An unused Variable is allowed. A node that reads a missing Variable is not.
7. Do not remove built-in names from the flow just because they are absent from this file. `request` exists without a Request Variable. A Request Variable is only needed when you want that object under another name, such as `req`.

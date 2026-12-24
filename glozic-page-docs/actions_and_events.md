# Actions and Page events (`actions.json`, `events.json`)

These files hold the page's action and event **logic**, exactly as Glozic Studio saves it. Glozic runs them in the browser on the live page. The local preview does **not** run them.

## `actions.json` — manual actions

A JSON array. Each item is one named action that HTML / Form.io buttons trigger by name:

```json
[
  {
    "name": "saveOrder",
    "description": "Save the order and show a toast",
    "type": "manual",
    "actions": [
      {
        "id": "a1",
        "configuration": {
          "nodeType": "Collection",
          "isDisabled": false,
          "properties": { "...": "settings of this step" }
        },
        "branches": []
      },
      {
        "id": "a2",
        "configuration": { "nodeType": "Toast", "properties": { "message": "Saved" } }
      }
    ]
  }
]
```

- `name` is required and must be unique. Buttons and events call the action by this name, so do not rename it unless you also change every caller.
- `actions` is the ordered list of steps. A step runs when `configuration.properties` exists and `configuration.isDisabled` is not `true`.
- `nodeType` values Glozic runs: `Call Web Service`, `Collection`, `Get Sharepoint List`, `Set Form Component`, `Form variable`, `Query Json`, `Toast`, `Redirect`, `Condition`, `Switch Branch`, `Loop`, `JS Editor`, `External Login`, `Logout`.
- `Condition` / `Switch Branch` / `Loop` steps keep their child steps in `branches`.

## `events.json` — page lifecycle events

```json
{
  "pageBeingLoaded": [ { "id": 0, "name": "pageBeingLoaded", "type": "event", "eventName": "Page being loaded", "actions": [] } ],
  "pageLoaded":      [ { "id": 0, "name": "pageLoaded", "type": "eventafter", "eventName": "Page loaded", "actions": [] } ]
}
```

- `pageBeingLoaded` runs before the page renders; `pageLoaded` runs after it renders.
- Each event's `actions` uses the same step format as `actions.json`.
- Older pages may store `nodes` + `edges` (flow graph) instead of `actions`. Keep that format if you find it; do not mix both in one event.
- Both keys must stay. A value can be `null` when the page never had that event.

## Rules

1. Edit logic (properties, order of steps, add/remove steps). Keep every step's `id` stable — Glozic uses ids to restore secrets and the Studio flow editor uses them for layout.
2. **Secrets**: plain-text values of keys like `password`, `token`, `apiKey`, `secret` are written to Git as `"__GLOZIC_SECRET__"`. Leave the placeholder as is; Glozic restores the real value on sync. A **new** step cannot use the placeholder — use an expression such as `{{ form.data.password }}` or set the secret in Studio.
3. Variables referenced by steps must exist in `variables.json`.
4. Both files must stay valid JSON. Glozic rejects the whole sync for the page if either file is invalid, so the live page never gets a half-applied change.
5. Do not paste actions from another page without checking the collection / connection ids inside `properties` — they are app-specific.

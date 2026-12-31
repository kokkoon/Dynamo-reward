# Endpoint file schema

Glozic imports `endpoint.json`, `flow.json`, and `variables.json`. It never imports `test-values.json`.

## endpoint.json

JSON object.

| Field | Required | Allowed values |
| --- | --- | --- |
| `endpointName` | yes | letters, numbers, hyphens. Unique together with `requestMethod` in the app |
| `requestMethod` | yes | `GET`, `POST`, `PUT`, `DELETE`, `PATCH` |
| `responseType` | no | `json`, `text`, `html`, `xml`. Default `json` |
| `title` | no | display name. Defaults to `endpointName` |
| `description` | no | text |
| `endpointScope` | no | `1` Public, `2` Private |
| `externalAccess` | no | boolean |
| `enableLogs` | no | boolean |
| `pathName` | no | Studio path. Use `root` when there is no path |

Changing the folder name does not rename a linked endpoint. Change `endpointName` or `requestMethod` inside this file.

## flow.json

JSON array. Current endpoints have one item:

```json
[
  {
    "id": 0,
    "name": "pageBeingLoaded",
    "type": "event",
    "eventName": "Page being loaded",
    "actions": []
  }
]
```

`actions` is required and must be an array. An empty array is valid and does nothing.

### Node object

```json
{
  "number": 0,
  "next": 1,
  "previous": null,
  "parent": "",
  "configuration": {
    "actionID": "node-0",
    "actionTitle": "JS Editor",
    "isHidden": false,
    "nodeType": "JS Editor",
    "actionName": "js_editor",
    "isDisabled": false,
    "properties": {
      "variable": "result",
      "value": "return { ok: true };"
    }
  },
  "branches": null,
  "taskType": "function",
  "datatype": { "type": "jseditor", "parent": "Functions" }
}
```

| Field | Rule |
| --- | --- |
| `number` | Unique integer. Studio canvas id is `node-` + this number |
| `configuration.actionID` | Must be `node-{number}` |
| `configuration.nodeType` | Exact runtime name. See nodes.md |
| `configuration.isDisabled` | Must be `false` or the node is skipped |
| `configuration.properties` | Object of settings for that node type |
| `branches` | `null` when the node has no children. An array of branch objects when it does |
| `datatype.type` and `datatype.parent` | Canvas type. Copy from the table in nodes.md |
| `next` | Next node `number`, or `null` at the end of that list |
| `previous` | Previous node `number`, or `null` at the start |
| `parent` | Parent branch node `actionID`, or `""` at the top level |

`next`, `previous`, and `parent` help Studio redraw the canvas. Runtime uses array order, not `next`. After you insert or remove a node, rewrite `next` and `previous` for that list so each item points at its neighbors.

### Branch object

```json
{ "condition": true, "name": "Yes_Branch", "actions": [] }
```

`actions` must be an array. Child nodes use the same node object. Their `parent` is the branch node `actionID`.

### What Git Sync rejects

- Invalid JSON
- `flow.json` that is not an array, or an event with no `actions` array and no `nodes` array
- A node with no `configuration.nodeType`
- A node with no `configuration.actionID` and no `id`
- The same `actionID` twice anywhere in the flow
- `branches` that is not `null` and not an array
- A branch that is not an object
- `"__GLOZIC_SECRET__"` on a node that has no saved secret in Studio

`branches: null` is valid. Studio writes that on every node that has no children.

## variables.json

JSON array. Each item:

| Field | Required | Rule |
| --- | --- | --- |
| `var` | yes | Unique name. Later steps use `{{var}}` |
| `type` | yes | One type from variables.md |

Other fields depend on `type`. Keep fields you do not understand when you edit an existing Variable. Do not drop `connId`, `filters`, `url`, or `version`.

Glozic rejects a non-array, a missing `var` or `type`, and a duplicate `var`.

Never include `accessToken`.

## test-values.json

Local only.

```json
{
  "$comment": "Local testing only. Not imported into Glozic.",
  "request": { "method": "POST", "query": {}, "body": {} },
  "variables": {}
}
```

`variables` keys must match `var` names. The value shape must match what that Variable type returns. See variables.md.

## Built-in values

These exist when the endpoint runs, even if they are not in `variables.json`:

| Name | What it is |
| --- | --- |
| `request` | `{ headers, body, params, query, queryString }` |
| `baseUrl` | Current host URL |
| `user` | Logged-in user, when the call has one |
| `tenant` | Tenant |
| `app` | App |

A **Request** Variable copies `request` into the name you choose, commonly `req`.

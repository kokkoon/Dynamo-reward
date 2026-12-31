# Flow nodes (`flow.json`)

Glozic runs `actions` from top to bottom. A node runs only when `configuration.isDisabled` is `false`. Settings are `configuration.properties`. Read [schema.md](./schema.md) for the node object.

## Canvas identity

Studio draws a node from `number` and `datatype`.

- New node: pick the next unused integer. If the highest `number` in the file is `7`, the new node is `8`.
- `configuration.actionID` must be `node-8`.
- Do not reuse a number, including numbers inside branches.
- Keep the `number` and `actionID` of every node you are not replacing.

## Node types

`nodeType` is the value Glozic runs. The palette title can differ. Use the `nodeType` column.

| Palette title | nodeType | datatype.type | datatype.parent | taskType |
| --- | --- | --- | --- | --- |
| JS Editor | `JS Editor` | `jseditor` | `Functions` | `function` |
| Query Json | `Query Json` | `queryJson` | `Functions` | `function` |
| Set Variable | `Set Variable` | `setVariable` | `Functions` | `function` |
| Application variable | `Application variable` | `applicationvariable` | `Functions` | `function` |
| Log Message | `Log Message` | `logMessage` | `Functions` | `function` |
| PDF Generate | `PDF Generate` | `pdfGenerate` | `Functions` | `function` |
| Base64 To URL | `Base64 To URL` | `base64tourl` | `Functions` | `function` |
| Send Email | `Send Email` | `sendEmail` | `Services` | `service` |
| Send SMS | `Send SMS` | `sendSms` | `Services` | `service` |
| If Else | `Condition` | `IF_ELSE` | `Logic and controls` | `logic` |
| Loop | `Loop` | `WHILE` | `Logic and controls` | `logic` |
| Branch | `Switch Branch` | `SWITCH_BRANCH` | `Logic and controls` | `logic` |
| Collection | `Collection` | `collectionOperation` | `Integration` | `function` |
| Call Web Service | `Call Web Service` | `callWebService` | `Integration` | `service` |
| Render Content | `Render Content` | `renderwebcontent` | `Integration` | `function` |
| Sharepoint Operations | `Sharepoint Operations` | `SharepointService` | `Integration` | `service` |
| SQL Service | `SQL Service` | `SQLService` | `Integration` | `service` |
| QR Code | `QR Code` | `qrcode` | `Integration` | `function` |
| Cron Job | `Cronjob` | `cronjob` | `Integration` | `function` |

Do not add **Cronjob** for endpoint logic. Glozic skips it when an endpoint runs.

`Redirect` exists in the runtime. The endpoint palette does not offer it. Prefer **Render Content** with `"type": "REDIRECT"`.

## Properties by node type

Copy these keys. A node copied from this endpoint may have extra keys. Keep those extra keys when you edit that node.

### JS Editor

```json
{ "variable": "result", "value": "return { ok: true, items: _var.menuItems || [] };" }
```

`value` is JavaScript. Use `_var.name` for Variables and earlier node results. `return` is the result stored in `variable`.

### Query Json

```json
{ "variable": "firstItem", "formatType": "2", "jsonData": "menuItems", "query": "$[0]", "type": "queryJson" }
```

- `formatType` `"1"`: `jsonData` is a JSON string.
- `formatType` `"2"`: `jsonData` is a Variable name, without `{{ }}`.
- `query` is a JSONPath, for example `$.data` or `$[0].name`.
- Result is stored in `variable`.

### Set Variable

Create:

```json
{ "requestType": "1", "variable_name": "total", "variable_datatype": "number", "variable_value": "10", "arrayMethod": "new" }
```

`variable_datatype`: `string`, `number`, `object`, `array`, `boolean`, `JSExpression`.

Update an existing flow Variable: `"requestType": "2"`. For an array, `"arrayMethod": "push"` appends `variable_value`.

### Application variable

```json
{ "variable": "appCounter", "value": "return Number(_var.value || 0) + 1;" }
```

`variable` is an app Variable key. `value` is JavaScript. `_var.value` is the current app value. The script return value is saved back to the app Variable.

### Log Message

```json
{ "variable": "logLine", "value": "{{result}}" }
```

### Call Web Service

```json
{
  "apiUrl": "https://api.example.com/items/{{itemId}}",
  "reqMethod": "GET",
  "contentType": "application/json",
  "reqHeaders": "{}",
  "reqBody": "",
  "isRequestHeaders": false,
  "isRequestBody": false,
  "variable": "apiResult",
  "requestType": 1,
  "responseType": "responseBody",
  "type": "callwebservice"
}
```

Result is stored in `variable`. `reqMethod` is `GET`, `POST`, `PUT`, `PATCH`, or `DELETE`.

### Collection

`collectionId` is the collection `_id`. Copy it from a Collection or Object Variable `connId` in this app, or from an existing Collection node. Do not use the collection display name.

Create (`requestType` `"1"`) and update (`"3"`) need `reqBody` as a JSON string.

Read (`"2"`) uses `filters` or `jsonquery`.

Update and delete (`"4"`) need `fetchRecordField` and `fetchRecordValue`.

```json
{
  "requestType": "2",
  "collectionId": "paste-collection-id-from-this-app",
  "variable": "rows",
  "filters": [],
  "reqBody": "{}",
  "fetchRecordField": "",
  "fetchRecordValue": "",
  "type": "collection_operation",
  "isjsonquery": false,
  "jsonquery": null
}
```

`"1"` create, `"2"` read, `"3"` update, `"4"` delete. Result is stored in `variable`.

### Render Content

This node sends the HTTP response and stops the flow.

```json
{
  "type": "JSON",
  "subType": "",
  "variable": "",
  "value": "{{result}}",
  "custom_content_type": "",
  "status_code": "200",
  "render_status": "success"
}
```

`type` is `JSON`, `TEXT`, `HTML`, `IMAGE`, `REDIRECT`, or `OTHER`.

- `JSON`: `value` must be valid JSON, or one `{{variable}}` that holds JSON.
- `TEXT` and `HTML`: `value` is the body. `{{name}}` is replaced.
- `REDIRECT`: `value` is the URL.
- `status_code` is a string, for example `"200"`.

### If Else (`Condition`)

```json
{
  "type": "variable",
  "whencondition": "{{status}}",
  "operator": "equals",
  "value": "active",
  "variable": "isActive"
}
```

`type` is `variable`, `string`, or `numeric`. `variable` stores the true/false result.

Operators: `equals`, `not_equals`, `less_then`, `less_then_equals`, `greater_than`, `greater_than_equals`, `is_empty`, `is_not_empty`. `is_empty` and `is_not_empty` do not use `value`.

Branches, in this order:

```json
"branches": [
  { "condition": false, "name": "No_Branch", "actions": [] },
  { "condition": true, "name": "Yes_Branch", "actions": [] }
]
```

False path is `condition: false`. True path is `condition: true`. Glozic chooses the branch by that boolean, not by array position. Keep both branches.

### Loop

```json
{
  "type": "variable",
  "selected_variable": "{{menuItems}}",
  "variable": "menuItem",
  "value": "",
  "operator": "variable"
}
```

- `"type": "variable"`: loop `selected_variable`. Each pass writes the current item to `variable`.
- `"type": "json"`: `value` is a JSON array string. Loop length is that array length.

One branch:

```json
"branches": [
  { "condition": true, "name": "While_branch", "actions": [] }
]
```

Child nodes run once per item. Inside the loop, read `{{menuItem}}`.

### Switch Branch

```json
{
  "value": "{{status}}",
  "branchCase": [
    { "label": "branch0", "value": "open" },
    { "label": "branch1", "value": "closed" }
  ]
}
```

`branches` has one object per `branchCase` item, same order:

```json
"branches": [
  { "name": "branch0", "actions": [] },
  { "name": "branch1", "actions": [] }
]
```

Glozic runs the branch whose `branchCase.value` equals the resolved `value`. The branch `name` must equal `branchCase.label`.

### Send Email

```json
{
  "sendTo": "{{email}}",
  "sendType": 1,
  "ccTo": "",
  "bccTo": "",
  "subject": "Order received",
  "bodyType": "HTML",
  "messageBody": "<p>{{result}}</p>",
  "templateType": "",
  "attachmentUrls": []
}
```

`bodyType` is `HTML`, `Text`, or `Template`.

### Send SMS

```json
{ "sendTo": "{{phone}}", "messageBody": "Your code is {{code}}" }
```

### PDF Generate

```json
{
  "variable": "pdfFile",
  "templateType": "Invoice",
  "templateId": "paste-template-id-from-an-existing-PDF-node",
  "templateData": "{}"
}
```

`templateId` must be a PDF template id from this app. Copy it from an existing PDF Generate node. `templateData` is a JSON string.

### Base64 To URL

```json
{ "url": "{{base64Value}}", "variable": "fileUrl" }
```

### QR Code

Copy an existing QR Code node. Required keys include `formatType`, `variable`, `value`, `image_format`, `dark_color`, `light_color`. Result is stored in `variable`.

### SQL Service

```json
{ "requestType": "1", "variable": "sqlRows", "value": "select 1" }
```

`value` is the SQL text. Result is stored in `variable`.

### Sharepoint Operations

Copy an existing Sharepoint Operations node from this app. It reads the webhook payload of the current request. Store the result in `variable`.

## Add a node

1. Read `flow.json` and note the highest `number`.
2. Copy the leaf-node shape from [schema.md](./schema.md), or copy an existing node of the same type.
3. Set `number` to the next unused integer and `actionID` to `node-{number}`.
4. Set `nodeType`, `actionTitle`, `actionName`, `taskType`, and `datatype` from the table above.
5. Set `isDisabled` to `false`.
6. Fill `properties` with the keys for that type.
7. Set `"branches": null`, unless the type is If Else, Loop, or Switch Branch. Those types need the branch array from this file, even when the child lists are empty.
8. Insert the node in the correct `actions` array. Top-level order is run order. Inside If Else, put it in the true or false branch.
9. Set `parent` to `""` at the top level, or to the branch node `actionID` inside a branch.
10. Update `next` and `previous` in that list.
11. If the node writes a Variable, later nodes may use `{{thatName}}`.
12. Keep **Render Content** after the steps that build the response.

## Edit a node

Change only `configuration.properties`, or `actionTitle`. Do not change `number`, `actionID`, `nodeType`, or `datatype` unless you are replacing the node with a different type. If you change `nodeType`, also change `datatype`, `taskType`, `properties`, and `branches` to match the new type.

## Remove a node

1. Delete that object from its `actions` array.
2. If it was a branch node, its child nodes are removed with it. Move any child you still need before deleting.
3. Repair `next` and `previous` in that list.
4. Remove or rewrite later nodes that read a Variable only the deleted node created.
5. Do not renumber the remaining nodes.

## Move a node

Remove it from the old `actions` array and insert it in the new one. Keep its `number` and `actionID`. Update `parent`, `next`, and `previous`.

## Secrets

Leave `"__GLOZIC_SECRET__"` unchanged. For a new secret, use `{{apiToken}}` or set the value in Studio after sync.

## Example: read a query value and return JSON

Variable:

```json
{ "var": "label", "type": "Input Variable", "defaultValue": "label", "version": "v2" }
```

Flow nodes, in order:

1. **JS Editor** `node-0` writes `result` from `_var.label`.
2. **Render Content** `node-1` returns `{{result}}` as JSON.

The template in `templates/new-endpoint/` is this flow.

# AI agent guide — Glozic endpoints (Git)

Read this file first. Then read the doc for the file you are about to change. Do not invent a node or Variable shape. Copy a node already in the synced `flow.json`, or use the exact shape in [nodes.md](./nodes.md).

## What an endpoint is

An endpoint is an HTTP API. When it is called, Glozic:

1. Loads every Variable in `variables.json`, in file order.
2. Runs `flow.json` → `actions` from top to bottom.
3. Stops when a **Render Content** node sends the HTTP response.

The live endpoint runs `actions`. It does not run a separate `nodes` / `edges` graph.

## Layout

```
Endpoints/{PathName}/{EndpointName}-{METHOD}/
  endpoint.json     name, method, response type, description, path
  flow.json         the nodes the endpoint runs
  variables.json    endpoint Variables — imported into Glozic
  test-values.json  sample request + Variable values — LOCAL ONLY, never imported
```

Folder name is `{endpointName}-{METHOD}`, for example `get-menuitems-GET`. `PathName` is the Studio path, or `root`.

## Read these before editing

| Doc | Use it for |
| --- | --- |
| [schema.md](./schema.md) | Exact JSON schema of every file, and what Glozic rejects |
| [add_and_edit_endpoints.md](./add_and_edit_endpoints.md) | Add a new endpoint, or edit settings and sync |
| [nodes.md](./nodes.md) | Add, edit, or remove a node. Property keys of each node type |
| [variables.md](./variables.md) | Add, edit, or remove a Variable. What each type returns |

## Workflow

1. Read `endpoint.json`, `flow.json`, and `variables.json` of the endpoint you are changing.
2. Make the edit. Keep every existing id that you are not removing.
3. Run `node glozic-endpoint-check/validate.js` from the repository root.
4. Fix every `FAIL` line. Do not push a file that fails.
5. Commit and push.
6. In Studio open the endpoint and click **Git Sync**, or sync from **App Settings → Git**. A new folder is imported with **Import**. The webhook also pulls.

Save the endpoint in Studio before Git Sync. Sync uses the last saved version. If the same file changed in Studio and in Git, Studio asks to **Keep Studio** or **Keep Git**.

## Hard rules

1. Every JSON file must stay valid JSON. Glozic rejects the whole file if it is invalid. It does not apply a partial file.
2. `flow.json` is a JSON array with one event. That event has an `actions` array. Run order is array order.
3. A node runs only when `configuration.isDisabled` is exactly `false`. A missing or `true` value skips the node.
4. `configuration.nodeType` must be one of the names in [nodes.md](./nodes.md). The Studio title **If Else** is stored as `nodeType` `Condition`.
5. Node id rules, used by the Studio canvas:
   - `number` is a unique integer in the whole flow, including inside branches.
   - `configuration.actionID` is `node-` plus that number, for example `node-4`.
   - Do not change `number` or `actionID` of a node you are only editing.
   - A new node uses the next unused number.
6. `branches` is `null` on a node that has no children. Studio writes `null`. `[]` is also accepted. Never write `branches` as an object, a string, or a number.
7. **If Else**, **Loop**, and **Switch Branch** keep child nodes in `branches[].actions`. See [nodes.md](./nodes.md).
8. Node settings live in `configuration.properties`. Use the property keys of that node type. Do not put settings on the node root.
9. `variables.json` is a JSON array. Every item needs a unique `var` and a `type` from [variables.md](./variables.md).
10. For `Input Variable`, `defaultValue` is the query or path key, not the sample value. To read `?label=...`, write `"defaultValue": "label"`.
11. A node reads a Variable as `{{variableName}}`. JavaScript in **JS Editor** reads `_var.variableName`. The name must exist in `variables.json`, be a built-in (`request`, `user`, `tenant`, `app`), or be written by an earlier node.
12. Leave `"__GLOZIC_SECRET__"` unchanged. A new secret must be a `{{ }}` expression, or set in Studio after sync.
13. Never write `accessToken` in `variables.json`.
14. Do not put permissions or authentication profiles in these files. Those stay in Studio.
15. `test-values.json` is never imported. When you add, rename, or remove a Variable, update `test-values.json` → `variables` with a value of the same shape that Variable returns.
16. Collection ids, PDF template ids, and connection ids belong to this app. Copy them from an existing Variable or node in this repository. Do not invent them.
17. End the flow with **Render Content** when the caller needs a response. The first **Render Content** that runs stops the rest of the flow.
18. Keep `datatype` on every node. The Studio canvas uses `datatype.type` and `datatype.parent` to draw the node. The table in [nodes.md](./nodes.md) gives the pair for each node type.

## Before you finish an edit

- Every `{{name}}` in `flow.json` resolves.
- Every new node has `number`, `actionID`, `nodeType`, `isDisabled: false`, `properties`, `branches`, and `datatype`.
- `node-` ids and `number` values are unique.
- Branch nodes have the branch array described in [nodes.md](./nodes.md). Leaf nodes have `"branches": null`.
- The checker prints `OK`.

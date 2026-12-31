# Add and edit endpoints locally

Endpoints use the same Git repository as Pages. Connect the repo in **App Settings → Git**, then clone it.

Before editing, read [AGENTS.md](./AGENTS.md), [schema.md](./schema.md), [nodes.md](./nodes.md), and [variables.md](./variables.md).

## Edit an existing endpoint

1. Open the endpoint in Studio and click **Git Sync**. The first sync creates:

   ```
   Endpoints/{PathName}/{endpointName}-{METHOD}/
     endpoint.json
     flow.json
     variables.json
     test-values.json
   ```

2. Edit the files:
   - `endpoint.json` — title, description, method, response type, path. Schema: [schema.md](./schema.md)
   - `flow.json` — add, edit, move, or remove nodes. Rules: [nodes.md](./nodes.md)
   - `variables.json` — add, edit, or remove Variables. Rules: [variables.md](./variables.md)
3. Run `node glozic-endpoint-check/validate.js`
4. `git add`, `git commit`, `git push`
5. In Studio, open the endpoint and click **Git Sync**, or sync it from **App Settings → Git**. If the webhook is set, the push is pulled automatically.

Save the endpoint in Studio before Git Sync. Sync uses the last saved version.

If the same file changed in Studio and in Git, Studio asks you to **Keep Studio** or **Keep Git**.

### Edit checklist

- Existing `number` and `actionID` values are unchanged, except for nodes you removed.
- New nodes use the next unused number and `actionID` `node-{number}`.
- Leaf nodes have `"branches": null`. If Else, Loop, and Switch Branch have a `branches` array.
- Every `{{name}}` exists.
- Input Variable `defaultValue` is the query key.
- The checker prints `OK`.

## Add a new endpoint locally

1. Copy the template folder:

   ```
   glozic-endpoint-docs/templates/new-endpoint/
   ```

   to:

   ```
   Endpoints/{PathName}/{endpointName}-{METHOD}/
   ```

   Example: `Endpoints/inventory/create-invoice-POST/`

2. Edit `endpoint.json`:

   ```json
   {
     "title": "Create invoice",
     "endpointName": "create-invoice",
     "requestMethod": "POST",
     "responseType": "json",
     "description": "Creates an invoice and returns the saved record",
     "endpointScope": 1,
     "externalAccess": false,
     "enableLogs": true,
     "pathName": "inventory"
   }
   ```

   - `endpointName` is the URL name. Use letters, numbers, and hyphens.
   - `requestMethod` is `GET`, `POST`, `PUT`, `DELETE`, or `PATCH`.
   - `responseType` is `json`, `text`, `html`, or `xml`.
   - `endpointScope` is `1` (Public) or `2` (Private).
   - `pathName` is the Studio path. Use `root` when the endpoint has no path. A missing path is created on import.
   - The pair `endpointName` + `requestMethod` must be unique in the app.

3. Add Variables in `variables.json`. For a POST body, add `{ "var": "req", "type": "Request" }`. For a query key, add an Input Variable whose `defaultValue` is that key.
4. Replace the template nodes in `flow.json`, or add nodes after them. Follow [nodes.md](./nodes.md). The last node that should answer the caller is **Render Content**.
5. Update `test-values.json` so `request` and `variables` match the new endpoint.
6. Run `node glozic-endpoint-check/validate.js`
7. Commit and push.
8. In Studio open **App Settings → Git**. The folder appears under **New endpoints in Git**. Click **Import**. You can also click **Import new endpoints**.

The webhook imports a new folder as well, when `endpoint.json`, `flow.json`, and `variables.json` are present and valid.

## What Git does not change

Permissions, authentication profile, and checkout flags stay in Studio. Changing the folder name does not move a linked endpoint. The linked path is stored on the first sync. To rename, change `endpointName` or `requestMethod` inside `endpoint.json`.

## After sync

Open the endpoint in Studio. Check the Action flow and the Variables panel. Each node should appear on the canvas. Then call the endpoint and confirm the response.

The call URL is:

```
/{applicationName}/endpoint/{endpointName}
```

Use the same HTTP method as `requestMethod`. Send Input Variables as query keys, and send a POST body when the flow reads `req.body`.

# Glozic Pages and Endpoints (Git)

Edit Glozic pages and endpoints locally, then push and sync.

## Structure

```
glozic.app.yml                     # app + linked pages and endpoints (generated)
glozic-page-docs/                  # AI + developer rules for editing pages
glozic-endpoint-docs/              # AI + developer rules for editing endpoints
glozic-preview/                    # local page preview tool (node, no install)
glozic-endpoint-check/             # local endpoint JSON checker (node, no install)
Pages/{PathName}/{PageName}/
  index.html      (HTML pages)     # Lodash template
  form.json       (Form.io pages)  # Form.io schema
  style.css
  script.js
  variables.json                   # page Variables (logic / schema)
  actions.json                     # manual actions (logic, runs on Glozic only)
  events.json                      # Page being loaded / Page loaded events (logic)
  test-values.json                 # sample values for local testing only
Endpoints/{PathName}/{EndpointName}-{METHOD}/
  endpoint.json                    # name, method, response type, description
  flow.json                        # endpoint nodes (actions the endpoint runs)
  variables.json                   # endpoint Variables
  test-values.json                 # sample request and Variable values (local only)
```

## Test locally

```bash
node glozic-preview/server.js
# open http://localhost:4300
```

The preview renders each page with `test-values.json` instead of calling Glozic,
and reloads automatically when you save a file.

## Publish back to Glozic

1. `git commit` and `git push`
2. In Studio open the page and click **Git Sync**, or sync from App Settings → Git (the webhook there pulls automatically)

`test-values.json` is never imported into Glozic; on Glozic the real Variables run.

## Endpoints

1. Sync an endpoint from Studio (**Git Sync**) so its folder appears under `Endpoints/`.
2. Read `glozic-endpoint-docs/AGENTS.md`, then edit `endpoint.json`, `flow.json`, and `variables.json`.
3. Check the files: `node glozic-endpoint-check/validate.js`
4. Commit, push, then Git Sync the endpoint (or let the webhook pull).

To add a new endpoint locally, copy `glozic-endpoint-docs/templates/new-endpoint/` to
`Endpoints/{PathName}/{EndpointName}-{METHOD}/`, edit the files, push, then click **Import new endpoints** in App Settings → Git.

Start at [`glozic-endpoint-docs/AGENTS.md`](./glozic-endpoint-docs/AGENTS.md).

## AI / coding assistants

Pages: [`glozic-page-docs/AGENTS.md`](./glozic-page-docs/AGENTS.md).
Endpoints: [`glozic-endpoint-docs/AGENTS.md`](./glozic-endpoint-docs/AGENTS.md).

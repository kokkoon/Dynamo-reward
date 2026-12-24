# Glozic Pages (Git)

Edit Glozic pages locally, test them with sample data, then push.

## Structure

```
glozic.app.yml                     # app + linked pages (generated)
glozic-page-docs/                  # AI + developer rules for editing pages
glozic-preview/                    # local preview tool (node, no install)
Pages/{PathName}/{PageName}/
  index.html      (HTML pages)     # Lodash template
  form.json       (Form.io pages)  # Form.io schema
  style.css
  script.js
  variables.json                   # page Variables (logic / schema)
  actions.json                     # manual actions (logic, runs on Glozic only)
  events.json                      # Page being loaded / Page loaded events (logic)
  test-values.json                 # sample values for local testing only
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

## AI / coding assistants

Start at [`glozic-page-docs/AGENTS.md`](./glozic-page-docs/AGENTS.md).

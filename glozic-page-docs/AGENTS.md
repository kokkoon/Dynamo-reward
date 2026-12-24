# AI agent guide — Glozic pages (Git)

Use this folder when editing files under `Pages/{PathName}/{PageName}/`.

## Layout

```
Pages/{PathName}/{PageName}/
  index.html        HTML pages only   → Lodash template
  form.json         Form.io pages only → Form.io schema { display, components }
  style.css         scoped CSS
  script.js          page JavaScript
  variables.json    page Variables (logic + schema) — imported into Glozic
  actions.json      manual actions (logic) — imported into Glozic
  events.json       Page being loaded / Page loaded events (logic) — imported into Glozic
  test-values.json  sample Variable values — LOCAL TESTING ONLY, never imported
```

A folder has either `index.html` or `form.json`, never both. Do not switch a page between the two types.

## Workflow

1. Edit the files.
2. Test locally: `node glozic-preview/server.js`, then open `http://localhost:4300`.
3. Commit and push.
4. In Glozic Studio, open the page and click **Git Sync**, or let the webhook pull the change.

## Read these docs before editing

| Doc | When |
| --- | --- |
| [html_page_templates.md](./html_page_templates.md) | `index.html` syntax, globals, `refreshVariables` / `refreshHtml` |
| [formio_pages.md](./formio_pages.md) | Editing `form.json` |
| [formio_component_reference.md](./formio_component_reference.md) | Form.io component JSON shapes |
| [variables_and_local_testing.md](./variables_and_local_testing.md) | `variables.json` and `test-values.json` |
| [actions_and_events.md](./actions_and_events.md) | `actions.json` and `events.json` |
| [css_scoping_rules.md](./css_scoping_rules.md) | Always scope CSS; never style `html`/`body`/`#root` |
| [javascript_runtime_rules.md](./javascript_runtime_rules.md) | `window` helpers, init guards, host redirects |
| [host_framework_and_dom.md](./host_framework_and_dom.md) | Where markup is injected in the live shell |

## Hard rules

1. HTML pages use **Lodash templates**, not EJS or Handlebars: `<% %>`, `<%= %>`, `{{ }}`.
2. `form.json` must stay valid JSON with a `components` array. Keep existing component `key`s stable, because data, actions and `viewField` depend on them.
3. `variables.json` must be a JSON array; every item needs a unique `var` and a `type`. Never add `accessToken`. Glozic keeps it and restores it on sync.
4. When you add, rename or remove a Variable in `variables.json`, update `test-values.json` → `variables` with a value of the **same shape** the Variable returns.
5. Code must work with real data on Glozic, not just the test values. Guard for empty arrays and missing fields.
6. Wrap HTML markup in a unique root class and prefix every CSS rule with it.
7. Attach functions used from HTML attributes (`onclick=...`) to `window`.
8. Actions and events live only in `actions.json` / `events.json`. Keep action `name`s and step `id`s stable, and leave `"__GLOZIC_SECRET__"` placeholders untouched.
9. Do not put other Studio-only settings (SEO, permissions, navigation) into these files.
10. Actions and events do not run in the local preview; test them on Glozic after Git Sync.

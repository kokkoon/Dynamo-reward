# Form.io pages (`form.json`)

Form.io pages (`pageType: "formio"`) store their designer schema in `form.json`:

```json
{
  "display": "form",
  "components": [
    { "type": "textfield", "key": "fullName", "label": "Full Name", "input": true },
    { "type": "button", "key": "submit", "label": "Submit", "action": "submit", "input": true }
  ]
}
```

- `display` is `"form"`, `"wizard"`, or `"pdf"`.
- `components` is required, except when `display` is `"pdf"`.
- See [formio_component_reference.md](./formio_component_reference.md) for component JSON.

## Variables inside Form.io

On Glozic and in the local preview, the page Variables are available in Form.io JS contexts such as `calculateValue`, `customDefaultValue`, `conditional.json` and `custom` scripts:

```javascript
// form = schema root; Variables are copied onto it
value = form.data.menuItems.length;   // or form.menuItems
show = form.user && form.user.status === true;
```

In Form.io templates (for example `htmlelement` `content` or a component `label`), use `{{ form.data.<var> }}`. Inside Form.io, `data` is the **submission** (the values the user enters in the fields), not the Variables. `{{ data.title }}` therefore reads a field with key `title`, not the `title` Variable.

From `script.js` use `window.form.data.<var>`, and `await refreshVariables([...])` to re-call Variables.

## Rules

1. Keep component `key`s unique and stable. Renaming a key breaks saved data, actions and `viewField`.
2. Add new inputs with `"input": true`; layout components (`columns`, `panel`, `fieldset`) nest children in `components` / `columns[].components`.
3. Do not paste the hidden `_varComp` component. Glozic injects it at runtime.
4. Glozic custom components (`dataTableCustomComp`, `tocCustomComp`, `progressBarCustomComp`) render only on Glozic, not in the local preview.
5. Styling goes in `style.css`, scoped under a page root class or `.formio-component-<key>`.

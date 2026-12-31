# Check endpoint files

From the repository root:

```bash
node glozic-endpoint-check/validate.js
```

The script reads every folder under `Endpoints/` and checks `endpoint.json`, `flow.json`, and `variables.json`. It does not call Glozic and it does not run the flow.

It checks:

- JSON is valid
- method, response type, and Variable names
- Input Variable `defaultValue` is present
- each node has `number`, `actionID` `node-{number}`, `nodeType`, `isDisabled: false`, `properties`, and `datatype`
- `branches` is `null` or an array
- If Else has true and false branches, Loop has one branch
- node ids and numbers are unique

A `FAIL` line names the file and the rule. Fix it before push. Editing rules are in `glozic-endpoint-docs/AGENTS.md`.

`branches: null` is valid. That is what Studio writes on a node with no children.

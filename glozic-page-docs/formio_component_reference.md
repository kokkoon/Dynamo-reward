# Form.io Full Component Reference & Rendered DOM Guide

## 1. Top-Level Form & DOM Wrapper Architecture

Form.io definitions always wrap in a root form descriptor:
```json
{
  "display": "form",
  "components": [ ... ]
}
```

### Generated DOM Hierarchy
Formio renders elements inside standard class wrappers:
```html
<div class="formio-component formio-component-[type] formio-component-[key] [customClass]">
  <label class="col-form-label">[label]</label>
  <div ref="element">
    <!-- Component input / structure -->
  </div>
  <div class="formio-errors invalid-feedback" ref="messageContainer"></div>
</div>
```

---

## 2. Basic Components

### Textfield (`textfield`)
- **JSON:**
```json
{
  "type": "textfield",
  "key": "fullName",
  "label": "Full Name",
  "placeholder": "Enter name",
  "input": true,
  "validate": { "required": true }
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-textfield formio-component-fullName">
  <label class="col-form-label">Full Name</label>
  <input type="text" class="form-control" name="data[fullName]">
</div>
```

### Text Area (`textarea`)
- **JSON:**
```json
{
  "type": "textarea",
  "key": "notes",
  "label": "Notes / Description",
  "rows": 3,
  "input": true
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-textarea formio-component-notes">
  <label class="col-form-label">Notes / Description</label>
  <textarea class="form-control" name="data[notes]" rows="3"></textarea>
</div>
```

### Password (`password`)
- **JSON:**
```json
{
  "type": "password",
  "key": "userPassword",
  "label": "Password",
  "input": true,
  "protected": true
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-password formio-component-userPassword">
  <input type="password" class="form-control" name="data[userPassword]">
</div>
```

### Number (`number`)
- **JSON:**
```json
{
  "type": "number",
  "key": "qty",
  "label": "Quantity",
  "input": true,
  "validate": { "min": 1, "integer": true }
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-number formio-component-qty">
  <input type="number" class="form-control" inputmode="numeric">
</div>
```

### Checkbox (`checkbox`)
- **JSON:**
```json
{
  "type": "checkbox",
  "key": "agreeTerms",
  "label": "I agree to the Terms & Conditions",
  "inputType": "checkbox",
  "input": true,
  "defaultValue": false
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-checkbox formio-component-agreeTerms form-check">
  <label class="form-check-label">
    <input type="checkbox" class="form-check-input" name="data[agreeTerms]">
    <span>I agree to the Terms & Conditions</span>
  </label>
</div>
```

### Select Boxes (`selectboxes`)
Multiple selectable options storing a key-boolean dictionary `{ optionA: true, optionB: false }`:
- **JSON:**
```json
{
  "type": "selectboxes",
  "key": "addons",
  "label": "Optional Addons",
  "input": true,
  "values": [
    { "label": "Extra Egg", "value": "egg" },
    { "label": "Chashu Pork", "value": "chashu" }
  ]
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-selectboxes formio-component-addons">
  <div class="form-check checkbox">
    <label class="form-check-label"><input type="checkbox" value="egg"> Extra Egg</label>
  </div>
</div>
```

### Radio (`radio`)
Single selection among multiple radio buttons:
- **JSON:**
```json
{
  "type": "radio",
  "key": "deliveryMethod",
  "label": "Delivery Method",
  "input": true,
  "values": [
    { "label": "Standard Delivery", "value": "standard" },
    { "label": "Express Courier", "value": "express" }
  ]
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-radio formio-component-deliveryMethod">
  <div class="form-check radio">
    <label class="form-check-label"><input type="radio" value="standard"> Standard Delivery</label>
  </div>
</div>
```

### Select / Dropdown (`select` & `customDropdown`)
- **JSON (Static or Custom Data Source):**
```json
{
  "type": "select",
  "key": "paymentMethod",
  "label": "Payment Method",
  "input": true,
  "widget": "choicesjs",
  "dataSrc": "values",
  "data": {
    "values": [
      { "label": "PayNow", "value": "paynow" },
      { "label": "Credit Card", "value": "cc" }
    ]
  }
}
```
*Glozic Custom Dropdown referencing `form.data`*:
```json
{
  "type": "customDropdown",
  "key": "customer",
  "label": "Select Customer",
  "input": true,
  "dataSrc": "custom",
  "data": {
    "custom": "values = (form.data.customers || []).map(x => ({ 'value': x.sid, 'label': x.name }))"
  }
}
```
- **Rendered DOM:** Uses Choices.js or React-Select containers:
```html
<div class="formio-component formio-component-select formio-component-paymentMethod">
  <div class="choices form-group formio-choices">
    <div class="form-control choices__inner">...</div>
  </div>
</div>
```

### Button (`button`)
- **JSON:**
```json
{
  "type": "button",
  "key": "submitBtn",
  "label": "Submit Order",
  "action": "submit",
  "theme": "primary",
  "block": true,
  "input": true
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-button formio-component-submitBtn">
  <button type="submit" class="btn btn-primary btn-block">Submit Order</button>
</div>
```

---

## 3. Advanced Components

### Email, URL, Phone Number (`email`, `url`, `phoneNumber`)
- **JSON:**
```json
{ "type": "email", "key": "userEmail", "label": "Email Address", "input": true }
```
```json
{ "type": "url", "key": "companyWebsite", "label": "Website", "input": true }
```
```json
{ "type": "phoneNumber", "key": "contactPhone", "label": "Phone Number", "input": true, "inputMask": "(999) 999-9999" }
```
- **Rendered DOM:** Standard `<input type="email">`, `<input type="url">`, or masked text input with `.form-control`.

### Tags (`tags`)
Interactive tag/chip token field:
- **JSON:**
```json
{
  "type": "tags",
  "key": "orderTags",
  "label": "Order Tags",
  "input": true,
  "delimiters": [",", " "]
}
```
- **Rendered DOM:** Renders an internal Choices.js multi-tag input container (`.choices__list--multiple`).

### Address (`address`)
Structured address input or manual lookup:
- **JSON:**
```json
{
  "type": "address",
  "key": "shippingAddress",
  "label": "Delivery Address",
  "provider": "manual",
  "input": true
}
```
- **Rendered DOM:** An address group wrapper with child inputs for street, city, state, postal code, and country.

### DateTime & Time (`datetime`, `time`, `day`)
- **JSON (`datetime`):**
```json
{
  "type": "datetime",
  "key": "deliveryDate",
  "label": "Delivery Date",
  "input": true,
  "format": "dd-MM-yyyy",
  "enableDate": true,
  "enableTime": false,
  "widget": { "type": "calendar", "format": "dd-MM-yyyy" }
}
```
- **JSON (`time`):**
```json
{
  "type": "time",
  "key": "pickupTime",
  "label": "Pickup Time",
  "input": true,
  "inputType": "time",
  "format": "HH:mm"
}
```
- **Rendered DOM:** Flatpickr input with suffix calendar icon `.input-group-append > .input-group-text > i.fa-calendar`.

### Currency (`currency`)
Formatted numeric currency input:
- **JSON:**
```json
{
  "type": "currency",
  "key": "amountPaid",
  "label": "Amount Paid",
  "currency": "SGD",
  "prefix": "$",
  "input": true
}
```
- **Rendered DOM:**
```html
<div class="input-group">
  <div class="input-group-prepend"><span class="input-group-text">$</span></div>
  <input type="text" class="form-control" inputmode="decimal">
</div>
```

### Survey (`survey`)
Matrix of questions and rating options:
- **JSON:**
```json
{
  "type": "survey",
  "key": "serviceSatisfaction",
  "label": "Service Feedback",
  "input": true,
  "questions": [
    { "label": "Food Quality", "value": "food" },
    { "label": "Delivery Speed", "value": "speed" }
  ],
  "values": [
    { "label": "Poor", "value": "1" },
    { "label": "Neutral", "value": "3" },
    { "label": "Excellent", "value": "5" }
  ]
}
```
- **Rendered DOM:** Renders an HTML table matrix (`<table class="table table-striped table-bordered">`) with radio buttons inside `<td>` cells.

### Signature (`signature`)
Digital signature canvas:
- **JSON:**
```json
{
  "type": "signature",
  "key": "receiverSignature",
  "label": "Customer Signature",
  "width": "100%",
  "height": "150px",
  "input": true
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-signature">
  <div class="signature-pad-body">
    <canvas class="signature-pad-canvas"></canvas>
  </div>
  <a class="btn btn-sm btn-secondary">Clear</a>
</div>
```

---

## 4. Data Components

### Hidden (`hidden`)
Stores internal state without displaying on canvas:
- **JSON:**
```json
{
  "type": "hidden",
  "key": "orderRefId",
  "input": true
}
```
- **Rendered DOM:** Formio attaches `.formio-hidden` or an `<input type="hidden">`.

### Container (`container`)
Groups child values into a nested JSON object payload `{ "billing": { "name": "...", "city": "..." } }`:
- **JSON:**
```json
{
  "type": "container",
  "key": "billing",
  "label": "Billing Information",
  "input": true,
  "components": [ ... ]
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-container formio-component-billing">
  <!-- Nested child inputs -->
</div>
```

### Data Map (`datamap`)
Key-value mapping editor:
- **JSON:**
```json
{
  "type": "datamap",
  "key": "customHeaders",
  "label": "Metadata Headers",
  "input": true,
  "valueComponent": { "type": "textfield", "key": "value" }
}
```
- **Rendered DOM:** Key/value tabular row generator with Add Another row buttons.

### DataGrid (`datagrid`)
Repeater table for repeating line items.
CRITICAL: Child fields MUST be placed in `components: [...]`, NOT `columns`.
```json
{
  "type": "datagrid",
  "key": "items",
  "label": "Line Items",
  "input": true,
  "components": [
    { "type": "textfield", "key": "description", "label": "Description", "input": true },
    { "type": "number", "key": "qty", "label": "Qty", "input": true },
    { "type": "number", "key": "unitPrice", "label": "Unit Price", "input": true },
    {
      "type": "number",
      "key": "amount",
      "label": "Amount",
      "input": true,
      "disabled": true,
      "calculateValue": "value = (row.qty || 0) * (row.unitPrice || 0);"
    }
  ]
}
```
- **Rendered DOM:**
```html
<table class="table datagrid-table table-bordered">
  <thead>...</thead>
  <tbody ref="datagrid-lineItems-tbody">...</tbody>
  <tfoot>
    <tr><td><button class="btn btn-primary formio-button-add-row"><i class="fa fa-plus"></i> Add Another</button></td></tr>
  </tfoot>
</table>
```

### EditGrid (`editgrid`)
Alternative to DataGrid where each entry expands into a modal or inline row editor card:
- **JSON:**
```json
{
  "type": "editgrid",
  "key": "attendees",
  "label": "Attendees",
  "input": true,
  "components": [
    { "type": "textfield", "key": "name", "label": "Name", "input": true }
  ]
}
```
- **Rendered DOM:** Renders list cards (`.editgrid-listgroup`) with Edit/Remove action buttons.

---

## 5. Layout Components

### HTML Element & Content (`htmlelement` & `content`)
Static markup, headers, and callouts:
- **JSON:**
```json
{
  "type": "htmlelement",
  "key": "banner",
  "tag": "div",
  "className": "section-header-badge",
  "content": "<h3>Delivery Manifest</h3><span class=\"badge\">Active</span>",
  "input": false
}
```
- **Rendered DOM:** Formio injects `<div class="formio-component formio-component-htmlelement formio-component-banner">` with your exact inner HTML tags.

### Columns (`columns`)
Grid system using Bootstrap column splits:
- **JSON:**
```json
{
  "type": "columns",
  "key": "twoCols",
  "input": false,
  "columns": [
    { "width": 8, "size": "md", "components": [ ... ] },
    { "width": 4, "size": "md", "components": [ ... ] }
  ]
}
```
- **Rendered DOM:**
```html
<div class="row formio-component formio-component-columns formio-component-twoCols">
  <div class="col-md-8">...</div>
  <div class="col-md-4">...</div>
</div>
```

### Panel (`panel`)
Card container with header, body, and collapsible toggle:
- **JSON:**
```json
{
  "type": "panel",
  "key": "driverPanel",
  "title": "Driver Assignment",
  "theme": "default",
  "collapsible": true,
  "input": false,
  "components": [ ... ]
}
```
- **Rendered DOM:**
```html
<div class="card panel panel-default formio-component formio-component-panel">
  <div class="card-header panel-heading"><h4 class="card-title panel-title">Driver Assignment</h4></div>
  <div class="card-body panel-body">...</div>
</div>
```

### FieldSet (`fieldset`)
Semantic `<fieldset>` legend wrapper:
- **JSON:**
```json
{
  "type": "fieldset",
  "key": "personalInfo",
  "legend": "Personal Details",
  "input": false,
  "components": [ ... ]
}
```
- **Rendered DOM:**
```html
<fieldset class="formio-component formio-component-fieldset">
  <legend>Personal Details</legend>
  <!-- Components -->
</fieldset>
```

### Table (`table`)
Rigid layout table for fixed grid alignments:
- **JSON:**
```json
{
  "type": "table",
  "key": "metricsTable",
  "numRows": 2,
  "numCols": 2,
  "input": false,
  "rows": [
    [ { "components": [ ... ] }, { "components": [ ... ] } ],
    [ { "components": [ ... ] }, { "components": [ ... ] } ]
  ]
}
```
- **Rendered DOM:** Standard HTML `<table><tbody><tr><td>...</td></tr></tbody></table>`.

### Tabs (`tabs`)
Tabbed interface:
- **JSON:**
```json
{
  "type": "tabs",
  "key": "mainTabs",
  "input": false,
  "components": [
    { "label": "Customer", "key": "tabCustomer", "components": [ ... ] },
    { "label": "Logistics", "key": "tabLogistics", "components": [ ... ] }
  ]
}
```
- **Rendered DOM:**
```html
<div class="formio-component formio-component-tabs">
  <ul class="nav nav-tabs">
    <li class="nav-item"><a class="nav-link active">Customer</a></li>
  </ul>
  <div class="tab-content">...</div>
</div>
```

### Well (`well`)
Recessed callout container with inset border:
- **JSON:**
```json
{
  "type": "well",
  "key": "infoNotice",
  "input": false,
  "components": [ ... ]
}
```
- **Rendered DOM:**
```html
<div class="card card-body bg-light well formio-component formio-component-well">
  <!-- Content -->
</div>
```

### Glozic Container (`divcomponent`)
Glozic's preferred structural wrapper for custom styled sections:
- **JSON:**
```json
{
  "type": "divcomponent",
  "key": "divCard",
  "customClass": "form-container container pt-2 my-2",
  "input": true,
  "components": [ ... ]
}
```
- **Rendered DOM:**
```html
<div class="form-container container pt-2 my-2" id="divCard">
  <div ref="nested-divCard">...</div>
</div>
```

---

## 6. CSS Targeting Quick Sheet

To apply themes (dark mode, layout grids, or spacing) to Form.io components, use these exact selectors:

| Component Target | CSS Selector |
| :--- | :--- |
| **All Input Boxes** | `.form-control, input, select, textarea` |
| **Active / Focus Input** | `.form-control:focus, input:focus` |
| **Disabled / Readonly** | `.form-control[disabled], .form-control[readonly], input[disabled]` |
| **Specific Field by Key** | `.formio-component-[key]` (e.g. `.formio-component-qty`) |
| **DataGrid Table** | `.table.datagrid-table` |
| **DataGrid Add Row Button** | `.formio-button-add-row` |
| **DataGrid Delete Button** | `.formio-button-remove-row` |
| **Dropdown Menus (Choices)**| `.choices__inner`, `.choices__list--dropdown` |
| **Date Pickers (Flatpickr)**| `.flatpickr-calendar`, `.flatpickr-day.selected` |
| **Checkboxes / Radios** | `.form-check-input`, `.form-check-label` |
| **Tabs Navigation** | `.nav-tabs .nav-link`, `.nav-tabs .nav-link.active` |
| **Card / Panel Headers** | `.panel-heading, .card-header` |
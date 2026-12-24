# Host Framework, Master DOM & Rendering Contract

## 1. System Overview & Shell Architecture
All generated pages operate inside the Glozic application framework. The host application runs as a Single Page Application (SPA) with a fixed shell, header, and collapsible sidebar navigation.

### Master DOM Hierarchy
```html
<html lang="en">
  <head>
    <!-- System stylesheets, Ace editor CSS, icons, and libraries -->
  </head>
  <body data-topbar="dark" class="scrollbar">
    <div id="root">
      <!-- Layout shell -->
      <div class="induvial-layout Live-Layout-Stick">
        <div id="layout-wrapper">
          
          <!-- Master Collapsible Sidebar Navigation -->
          <div id="sidebar" class="side-navbar navbar-with-topnav-2 ...">
            <nav id="sidebar" class="SideNavStickLive">
              <ul id="side-menu" class="metismenu ...">...</ul>
            </nav>
          </div>

          <!-- Main Content Stage -->
          <div class="main-content">
            <div id="main-page-content" class="main-content">
              <div class="container-fluid">
                <div class="view-page-layout">
                  <div class="bg-white home-page-remove-margin-default">
                    
                    <!-- INSERTION TARGET -->
                    <div class="html-page-content" data-hb-validation-delegation="true">
                      <!-- Generated EJS / HTML is injected here -->
                    </div>

                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  </body>
</html>
```

---

## 2. Injection Points & Code Lifecycle

The platform executes custom code across three distinct targets:

| Code Type | Injection Target | Runtime Lifecycle |
| :--- | :--- | :--- |
| **HTML / Template** | Injected directly into `.html-page-content[data-hb-validation-delegation="true"]` | Compiled server-side or client-side using **EJS 3.1.8** before DOM mount. |
| **CSS** | Appended inside dynamic `<style type="text/css">` blocks within `<head>` | Parsed globally by the browser; strict scoping required. |
| **JavaScript** | Appended inside dynamic `<script type="text/javascript">` blocks within `<head>` | Executed on page load; must handle `DOMContentLoaded` and post-render bindings. |

---

## 3. Template Engine: Lodash (HTML pages)

Studio **HTML pages** (`pageType: "html"`) and Git-managed `index.html` files use **Lodash templates** (plus `{{ expr }}` output). See [html_page_templates.md](./html_page_templates.md).

> Note: Older agent prompts may mention EJS. For HTML / Git pages, use Lodash. In Glozic, `<%- %>` means **escaped** output, which is the opposite of EJS.

### Data Context
Data is bound to the root variable `data` (also `form`, `user`, `_`, `moment`, `ObjectId`):
- `<%= data.propertyName %>` or `{{ data.propertyName }}`: raw output (not escaped).
- `<%- data.userText %>`: HTML-escaped output.
- `<% /* JS logic */ %>`: Control flow (loops, conditionals, assignments).

### Common Data Shapes:
- **Member Information**:
  - `data.member.firstName`, `data.member.lastName`, `data.member.email`, `data.member.sid`, `data.member.createdTime`
  - Photos: `data.member.photo[0].url`
- **User Authentication**:
  - `data.user && data.user.status === true` (used to toggle guest vs. member states)
- **Vouchers & Campaigns**:
  - `data.vouchers`: Array of `{ _id, name, description, price }`
  - `data.memberVouchers`: Array of `{ campaignId, remainingQuantity, initialQuantity }`
- **Gamification / Loyalty**:
  - `data.stamps`: Integer (e.g., current stamp count out of 10)
  - `data.paymentDetails`: `{ name, ... }`

---

## 4. Preloaded Libraries & Global Assets

The host frame automatically loads the following assets. Do not re-include these via `<script>` or `<link>` tags:

1. **Icons**: Google Material Icons (`<span class="material-icons">icon_name</span>`).
2. **CSS Grid / Layout**: Bootstrap 4.5.2 grid system (`container-fluid`, `row`, `col-*`).
3. **Libraries**:
   - `jQuery` (v3.5.1 slim)
   - `Formio.js` (v4.17.1)
   - `DataTables` (v1.11.3)
   - `flatpickr`
   - `dropzone` (v5.9.3)
   - `ejs` (v3.1.8)
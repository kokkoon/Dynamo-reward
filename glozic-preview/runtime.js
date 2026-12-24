/*
 * Glozic local preview runtime — mirrors Glozic ViewPage behaviour:
 *  - HTML pages: Lodash template (<% %>, <%= %>, {{ }}) rendered into .html-page-content
 *  - Form.io pages: Formio.createForm with Variables available as form.data / form.<var>
 *  - Globals: form, data, varVault, user, refreshVariables(), refreshHtml()
 * Variables come from test-values.json (never from Glozic APIs).
 */
(function () {
    'use strict';

    var PAGE = window.__GLOZIC_PAGE__;
    var mount = document.getElementById('glozic-page-mount');
    var errorsEl = document.getElementById('glozic-preview-errors');
    var dataEl = document.getElementById('glozic-preview-data');
    var state = { payload: null, formio: null, iframe: null, jsLoaded: false };

    /* ---------------- helpers ---------------- */

    var ObjectId = function (id) {
        if (id) return String(id);
        var hex = Math.floor(Date.now() / 1000).toString(16);
        while (hex.length < 24) hex += Math.floor(Math.random() * 16).toString(16);
        return hex;
    };
    var HELPERS = { _: window._, moment: window.moment, bsonObjectid: ObjectId, ObjectId: ObjectId };

    var showError = function (title, message) {
        var div = document.createElement('div');
        div.className = 'gp-error';
        div.textContent = title + (message ? '\n' + message : '');
        errorsEl.appendChild(div);
    };

    window.__glozicToggleData = function () {
        var open = dataEl.style.display === 'block';
        dataEl.style.display = open ? 'none' : 'block';
        if (!open) dataEl.textContent = JSON.stringify((window.form && window.form.data) || {}, null, 2);
    };

    var fetchPayload = function () {
        return fetch('/__glozic/api/page?p=' + encodeURIComponent(PAGE), { cache: 'no-store' }).then(function (r) { return r.json(); });
    };

    var loadLibraries = function (libs) {
        return (libs || []).reduce(function (p, link) {
            return p.then(function () {
                return new Promise(function (resolve) {
                    if (/\.css(\?|$)/i.test(link)) {
                        var l = document.createElement('link');
                        l.rel = 'stylesheet';
                        l.href = link;
                        document.head.appendChild(l);
                        return resolve();
                    }
                    var s = document.createElement('script');
                    s.src = link;
                    s.onload = resolve;
                    s.onerror = function () { showError('Page library failed to load', link); resolve(); };
                    document.head.appendChild(s);
                });
            });
        }, Promise.resolve());
    };

    var injectCss = function (css) {
        var style = document.getElementById('glozic-page-css');
        if (!style) {
            style = document.createElement('style');
            style.id = 'glozic-page-css';
            document.head.appendChild(style);
        }
        style.textContent = css || '';
    };

    var runPageJs = function (js) {
        if (!js || state.jsLoaded) return;
        state.jsLoaded = true;
        var script = document.createElement('script');
        script.type = 'text/javascript';
        script.appendChild(document.createTextNode(js + '\n//# sourceURL=script.js'));
        document.head.appendChild(script);
    };

    /* ---------------- Variables (test-values.json) ---------------- */

    var buildVariables = function (testValues) {
        var tv = testValues || {};
        var ctx = tv.context || {};
        var vars = tv.variables || {};
        var data = Object.assign({ app: ctx.app || {}, tenant: ctx.tenant || {}, user: ctx.user || {} }, vars);
        return { data: data, ctx: ctx };
    };

    var setGlobals = function (data, ctx) {
        var form = {
            type: 'var',
            key: '_varComp',
            data: data,
            user: ctx.user || {},
            tenant: ctx.tenant || {},
            app: ctx.app || {},
            pathname: window.location.pathname,
            applicationName: (ctx.app && ctx.app.name) || 'local-preview',
            host: ''
        };
        Object.keys(data).forEach(function (key) {
            if (!(key in form)) form[key] = data[key];
        });
        var varVault = {};
        Object.keys(data).forEach(function (key) {
            varVault[key] = typeof data[key] === 'object' ? JSON.stringify(data[key]) : data[key];
        });
        varVault._baseurl = window.location.origin;
        varVault._appname = form.applicationName;
        window.form = form;
        window.data = data;
        window.varVault = varVault;
        window.jquery = window.jQuery;
        window.toast = function (msg, type) { console.log('[toast:' + (type || 'info') + ']', msg); };
        return form;
    };

    /* ---------------- HTML template engine (same rules as Studio) ---------------- */

    var decodeTagEntities = function (tag) {
        var out = tag || '';
        for (var i = 0; i < 3; i++) {
            var next = out.replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&lt;/g, '<')
                .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'");
            if (next === out) break;
            out = next;
        }
        return out;
    };

    var decodeTemplateEntities = function (html) {
        var source = html || '';
        for (var i = 0; i < 3; i++) {
            var next = source
                .replace(/&amp;lt;%=/g, '&lt;%=').replace(/&amp;lt;%-/g, '&lt;%-').replace(/&amp;lt;%/g, '&lt;%')
                .replace(/%&amp;gt;/g, '%&gt;')
                .replace(/&lt;%=/g, '<%=').replace(/&lt;%-/g, '<%-').replace(/&lt;%/g, '<%').replace(/%&gt;/g, '%>');
            if (next === source) break;
            source = next;
        }
        return source.replace(/<%[\s\S]*?%>/g, decodeTagEntities);
    };

    var convertMustache = function (html) {
        var slots = [];
        var withSlots = (html || '').replace(/<%[\s\S]*?%>/g, function (m) {
            slots.push(m);
            return '\u0000HB_LODASH_' + (slots.length - 1) + '\u0000';
        });
        var converted = withSlots.replace(/\{\{([\s\S]*?)\}\}/g, function (_m, expr) { return '<%= ' + String(expr).trim() + ' %>'; });
        return converted.replace(/\u0000HB_LODASH_(\d+)\u0000/g, function (_m, i) { return slots[Number(i)] || ''; });
    };

    var stripLineComments = function (code) {
        return (code || '').split(/\r?\n/).map(function (line) {
            var quote = null;
            for (var i = 0; i < line.length - 1; i++) {
                var ch = line[i];
                if (quote) {
                    if (ch === '\\') i++;
                    else if (ch === quote) quote = null;
                    continue;
                }
                if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
                if (ch === '/' && line[i + 1] === '/') return line.slice(0, i);
            }
            return line;
        }).join('\n');
    };

    var TEMPLATE_OPTIONS = {
        interpolate: /<%=([\s\S]+?)%>/g,
        evaluate: /<%(?![=-])([\s\S]+?)%>/g,
        escape: /<%-([\s\S]+?)%>/g,
        imports: HELPERS
    };

    var hasTemplate = function (html) { return /<%[\s\S]*?%>|\{\{[\s\S]*?\}\}/.test(html || ''); };

    var renderTemplate = function (html, form) {
        var source = convertMustache(decodeTemplateEntities(html))
            .replace(/<%(?![=-])([\s\S]*?)%>/g, function (_m, code) { return '<%' + stripLineComments(code) + '%>'; });
        if (!hasTemplate(source)) return html || '';
        var ctx = Object.assign({
            form: form,
            data: form.data,
            user: form.user,
            tenant: form.tenant,
            app: form.app,
            varVault: window.varVault,
            submission: { data: form.data }
        }, HELPERS);
        try {
            return window._.template(source, TEMPLATE_OPTIONS)(ctx);
        } catch (err) {
            showError('HTML template error (same error would show on Glozic)', err && err.message);
            console.error(err);
            return '';
        }
    };

    var isFullDocument = function (html) {
        var t = (html || '').trim();
        return /<!DOCTYPE\s+html/i.test(t) || /^<html[\s>]/i.test(t);
    };

    var renderHtmlPage = function () {
        var p = state.payload;
        var rendered = renderTemplate(p.html, window.form);
        if (isFullDocument(p.html)) {
            // Document mode: rendered inside an iframe; page JS is expected inside the document (as on Glozic).
            if (!state.iframe) {
                state.iframe = document.createElement('iframe');
                state.iframe.style.cssText = 'width:100%;min-height:calc(100vh - 40px);border:0;display:block';
                mount.appendChild(state.iframe);
            }
            var doc = rendered;
            if (p.css) {
                doc = doc.indexOf('</head>') >= 0
                    ? doc.replace('</head>', '<style>' + p.css + '</style></head>')
                    : '<style>' + p.css + '</style>' + doc;
            }
            state.iframe.onload = function () {
                var w = state.iframe.contentWindow;
                ['form', 'data', 'varVault', 'refreshVariables', 'refreshHtml', 'toast'].forEach(function (k) { w[k] = window[k]; });
            };
            state.iframe.srcdoc = doc;
            return;
        }
        var container = mount.querySelector('.html-page-content');
        if (!container) {
            container = document.createElement('div');
            container.className = 'html-page-content';
            container.setAttribute('data-hb-validation-delegation', 'true');
            mount.appendChild(container);
        }
        container.innerHTML = rendered;
    };

    /* ---------------- Form.io pages ---------------- */

    var renderFormioPage = function () {
        var p = state.payload;
        var schema = Object.assign({}, window.form, p.form || {});
        if (!window.Formio) {
            showError('Formio.js failed to load from CDN');
            return Promise.resolve();
        }
        mount.innerHTML = '<div id="glozic-formio"></div>';
        return window.Formio.createForm(document.getElementById('glozic-formio'), schema, {})
            .then(function (instance) {
                state.formio = instance;
                window.formioInstance = instance;
            })
            .catch(function (err) {
                showError('Form.io render error', err && err.message);
            });
    };

    /* ---------------- JS APIs (same names as Glozic) ---------------- */

    var rerender = function () {
        if (state.payload.kind === 'html') {
            renderHtmlPage();
            return Promise.resolve();
        }
        return renderFormioPage();
    };

    window.refreshHtml = function () {
        return rerender().then(function () { return window.form.data; });
    };

    /** Re-read test-values.json (all, one name, or a list) and re-render. */
    window.refreshVariables = function (varNames) {
        return fetchPayload().then(function (payload) {
            var fresh = buildVariables(payload.testValues).data;
            var names = varNames == null || varNames === ''
                ? Object.keys(fresh)
                : (Array.isArray(varNames) ? varNames : [varNames]).map(String);
            names.forEach(function (n) {
                if (Object.prototype.hasOwnProperty.call(fresh, n)) {
                    window.form.data[n] = fresh[n];
                    window.form[n] = fresh[n];
                    window.varVault[n] = typeof fresh[n] === 'object' ? JSON.stringify(fresh[n]) : fresh[n];
                }
            });
            return rerender();
        }).then(function () { return window.form.data; });
    };

    /* ---------------- boot ---------------- */

    var lastVersion = null;
    var watch = function () {
        setInterval(function () {
            fetch('/__glozic/api/version?p=' + encodeURIComponent(PAGE), { cache: 'no-store' })
                .then(function (r) { return r.json(); })
                .then(function (res) {
                    if (lastVersion !== null && res.v !== lastVersion) location.reload();
                    lastVersion = res.v;
                })
                .catch(function () { /* server stopped */ });
        }, 1000);
    };

    fetchPayload()
        .then(function (payload) {
            if (payload.error) throw new Error(payload.error);
            state.payload = payload;
            (payload.errors || []).forEach(function (e) { showError('File error', e); });

            var definedVars = (payload.variables || []).map(function (v) { return v && v.var; }).filter(Boolean);
            var testVars = Object.keys((payload.testValues && payload.testValues.variables) || {});
            var missing = definedVars.filter(function (v) { return testVars.indexOf(v) < 0; });
            if (missing.length) {
                showError('test-values.json is missing values for: ' + missing.join(', '),
                    'Add them under "variables" (same shape the Variable returns on Glozic).');
            }

            var vars = buildVariables(payload.testValues);
            setGlobals(vars.data, vars.ctx);
            injectCss(payload.css);
            return loadLibraries(payload.libraries);
        })
        .then(function () { return rerender(); })
        .then(function () {
            var p = state.payload;
            if (!(p.kind === 'html' && isFullDocument(p.html))) {
                setTimeout(function () { runPageJs(p.js); }, p.kind === 'formio' ? 300 : 100);
            }
            watch();
        })
        .catch(function (err) {
            showError('Preview failed', err && err.message);
            watch();
        });
})();

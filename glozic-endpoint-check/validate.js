#!/usr/bin/env node
/**
 * Check Endpoints/{Path}/{Folder}/ files before push.
 * Usage: node glozic-endpoint-check/validate.js
 * Rules: glozic-endpoint-docs/AGENTS.md
 */
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const endpointsDir = path.join(root, 'Endpoints');
const methods = { GET: 1, POST: 1, PUT: 1, DELETE: 1, PATCH: 1 };
const responseTypes = { json: 1, text: 1, html: 1, xml: 1 };
const branchTypes = { Condition: 1, Loop: 1, 'Switch Branch': 1, Branch: 1 };
let errors = 0;

const fail = (file, message) => {
  errors += 1;
  console.error('FAIL  ' + file + ': ' + message);
};

const readJson = (file) => {
  if (!fs.existsSync(file)) {
    fail(file, 'missing');
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    fail(file, 'invalid JSON: ' + e.message);
    return null;
  }
};

const walkActions = (actions, file, trail, ids, numbers) => {
  if (!Array.isArray(actions)) {
    fail(file, trail + ' must be an array');
    return;
  }
  actions.forEach((action, i) => {
    const here = trail + '[' + i + ']';
    if (!action || typeof action !== 'object' || Array.isArray(action)) {
      fail(file, here + ' must be an object');
      return;
    }
    const cfg = action.configuration;
    if (!cfg || typeof cfg !== 'object') {
      fail(file, here + ' needs configuration');
      return;
    }
    if (!cfg.nodeType) fail(file, here + ' needs configuration.nodeType');
    const id = cfg.actionID || action.id;
    if (!id) fail(file, here + ' needs configuration.actionID');
    else if (ids[id]) fail(file, 'duplicate node id ' + id);
    else ids[id] = true;

    if (typeof action.number !== 'number' || !Number.isInteger(action.number) || action.number < 0) {
      fail(file, here + ' needs an integer number. Studio canvas id is node-{number}');
    } else if (numbers[action.number]) {
      fail(file, here + ' duplicate number ' + action.number);
    } else {
      numbers[action.number] = true;
    }
    if (id && typeof action.number === 'number' && id !== 'node-' + action.number) {
      fail(file, here + ' configuration.actionID must be node-' + action.number);
    }
    if (cfg.isDisabled !== false) {
      fail(file, here + ' needs configuration.isDisabled = false or the node will not run');
    }
    if (!cfg.properties || typeof cfg.properties !== 'object' || Array.isArray(cfg.properties)) {
      fail(file, here + ' needs configuration.properties object');
    }
    if (!action.datatype || !action.datatype.type || !action.datatype.parent) {
      fail(file, here + ' needs datatype.type and datatype.parent. See glozic-endpoint-docs/nodes.md');
    }

    if (action.branches !== undefined && action.branches !== null && !Array.isArray(action.branches)) {
      fail(file, here + '.branches must be null or an array. Studio writes null when the node has no children');
      return;
    }
    const branches = Array.isArray(action.branches) ? action.branches : [];
    if (cfg.nodeType && branchTypes[cfg.nodeType] && branches.length === 0) {
      fail(file, here + ' ' + cfg.nodeType + ' needs a branches array. See glozic-endpoint-docs/nodes.md');
    }
    if (cfg.nodeType && !branchTypes[cfg.nodeType] && branches.length > 0) {
      fail(file, here + ' ' + cfg.nodeType + ' must use branches: null. Child nodes belong only on Condition, Loop, or Switch Branch');
    }
    if (cfg.nodeType === 'Condition') {
      const flags = branches.map((b) => b && b.condition);
      if (branches.length !== 2 || flags.indexOf(true) < 0 || flags.indexOf(false) < 0) {
        fail(file, here + ' Condition needs two branches, one with condition true and one with condition false');
      }
    }
    if (cfg.nodeType === 'Loop' && branches.length !== 1) {
      fail(file, here + ' Loop needs exactly one branch');
    }
    branches.forEach((branch, b) => {
      if (!branch || typeof branch !== 'object') {
        fail(file, here + '.branches[' + b + '] must be an object');
        return;
      }
      if (!Array.isArray(branch.actions)) {
        fail(file, here + '.branches[' + b + '].actions must be an array');
        return;
      }
      walkActions(branch.actions, file, here + '.branches[' + b + '].actions', ids, numbers);
    });
  });
};

const checkFolder = (folder) => {
  const metaFile = path.join(folder, 'endpoint.json');
  const flowFile = path.join(folder, 'flow.json');
  const varsFile = path.join(folder, 'variables.json');
  const meta = readJson(metaFile);
  const flow = readJson(flowFile);
  const vars = readJson(varsFile);

  if (meta) {
    if (!meta.endpointName) fail(metaFile, 'needs endpointName');
    if (!methods[String(meta.requestMethod || '').toUpperCase()]) fail(metaFile, 'requestMethod must be GET, POST, PUT, DELETE, or PATCH');
    if (meta.responseType && !responseTypes[String(meta.responseType).toLowerCase()]) fail(metaFile, 'responseType must be json, text, html, or xml');
    if (meta.endpointScope !== undefined && meta.endpointScope !== null && meta.endpointScope !== '' && [1, 2].indexOf(Number(meta.endpointScope)) < 0) {
      fail(metaFile, 'endpointScope must be 1 (Public) or 2 (Private)');
    }
  }

  const varNames = {};
  if (vars) {
    if (!Array.isArray(vars)) fail(varsFile, 'must be a JSON array');
    else vars.forEach((v, i) => {
      if (!v || !v.var || !v.type) fail(varsFile, 'item ' + (i + 1) + ' needs var and type');
      else if (varNames[v.var]) fail(varsFile, 'duplicate variable ' + v.var);
      else varNames[v.var] = true;
      if (v && v.accessToken) fail(varsFile, 'do not put accessToken in variables.json');
      if (v && v.type === 'Input Variable' && (v.defaultValue === undefined || v.defaultValue === null || String(v.defaultValue).trim() === '')) {
        fail(varsFile, 'Input Variable ' + (v.var || i + 1) + ' needs defaultValue set to the query or path key');
      }
      if (v && (v.type === 'Collection' || v.type === 'Object') && !v.connId) {
        fail(varsFile, (v.var || 'item ' + (i + 1)) + ' needs connId (collection id of this app)');
      }
    });
  }

  if (flow) {
    const list = Array.isArray(flow) ? flow : [flow];
    if (!list.length) fail(flowFile, 'must contain the endpoint event');
    list.forEach((ev, i) => {
      if (!ev || typeof ev !== 'object') {
        fail(flowFile, 'item ' + (i + 1) + ' must be an object');
        return;
      }
      if (!Array.isArray(ev.actions) && !Array.isArray(ev.nodes)) {
        fail(flowFile, 'item ' + (i + 1) + ' needs an actions array');
        return;
      }
      if (Array.isArray(ev.actions)) walkActions(ev.actions, flowFile, 'item ' + (i + 1) + '.actions', {}, {});
      if (Array.isArray(ev.nodes)) {
        const nodeIds = {};
        ev.nodes.forEach((node, n) => {
          if (!node || !node.id) fail(flowFile, 'node ' + (n + 1) + ' needs id');
          else nodeIds[node.id] = true;
        });
        (ev.edges || []).forEach((edge, e) => {
          if (!edge || !nodeIds[edge.from] || !nodeIds[edge.to]) fail(flowFile, 'edge ' + (e + 1) + ' must connect existing node ids');
        });
      }
    });
  }
};

if (!fs.existsSync(endpointsDir)) {
  console.log('No Endpoints/ folder yet. Sync an endpoint from Studio, or add one from glozic-endpoint-docs/templates/new-endpoint/.');
  process.exit(0);
}

const folders = [];
fs.readdirSync(endpointsDir).forEach((pathName) => {
  const pathDir = path.join(endpointsDir, pathName);
  if (!fs.statSync(pathDir).isDirectory()) return;
  fs.readdirSync(pathDir).forEach((name) => {
    const folder = path.join(pathDir, name);
    if (fs.statSync(folder).isDirectory()) folders.push(folder);
  });
});

if (!folders.length) {
  console.log('No endpoint folders under Endpoints/.');
  process.exit(0);
}

folders.forEach(checkFolder);
if (errors) {
  console.error(errors + ' problem(s). Read glozic-endpoint-docs/AGENTS.md.');
  process.exit(1);
}
console.log('OK  ' + folders.length + ' endpoint folder(s).');

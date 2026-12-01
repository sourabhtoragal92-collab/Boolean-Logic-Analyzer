// Loads the ORIGINAL script.js + Batch 1 core + Batch 2 engine for Node tests.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
const { S, A } = require('./p2-harness.js');
const B = require(path.join(root, 'b2-core.js')).create(S, A);
let tools = null;
try { tools = require(path.join(root, 'b2-tools.js')); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
if (tools) tools.extend(B, S, A);
module.exports = { S, A, B };

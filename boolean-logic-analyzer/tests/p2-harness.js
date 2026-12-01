// Loads the ORIGINAL script.js into an isolated context and builds the Phase 2 core on top of it.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'script.js'), 'utf8');
const ctx = vm.createContext({});
const S = vm.runInContext(src + '\n;({tokenize,checkParentheses,parse,evaluate,collectVars,envFor,compileExpression,findPrimeImplicants,simplify,buildKmap,analyzeExpression,parseIndexList,BooleanError,MAX_VARS})', ctx);
module.exports = { S, A: require(path.join(root, 'p2-core.js')).create(S) };

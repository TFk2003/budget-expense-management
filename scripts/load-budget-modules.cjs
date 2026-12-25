const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  module._compile(js, filename);
};
module.exports = {
  rules: require('../src/lib/budget-rules.ts'),
  replay: require('../src/lib/ami-replay.ts'),
  report: require('../src/lib/monthly-report.ts'),
  father: require('../src/lib/father-ledger.ts'),
  family: require('../src/lib/family-dashboard.ts')
};

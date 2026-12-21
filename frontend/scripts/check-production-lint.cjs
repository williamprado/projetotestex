/* Same react-app ESLint configuration used by the production build, without bundling. */
const path = require("path");
process.env.NODE_ENV = "production";
const { ESLint } = require("../node_modules/eslint");
const root = path.resolve(__dirname, "..");

(async () => {
  const engine = new ESLint({ cwd: root });
  const files = process.argv.slice(2);
  const results = await engine.lintFiles(files.length ? files : ["src/routes/index.js", "src/index.js"]);
  const errors = results.reduce((count, result) => count + result.errorCount, 0);
  const formatter = await engine.loadFormatter("stylish");
  const output = formatter.format(results);
  if (output) process.stdout.write(output);
  console.log(`Production ESLint: ${results.length} file(s), ${errors} error(s)`);
  process.exitCode = errors ? 1 : 0;
})().catch(error => { console.error(error.message); process.exitCode = 1; });

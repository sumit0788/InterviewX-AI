const { getPracticeProblem } = require('./src/lib/coding-practice/problem-bank.ts');
const { execSync } = require('child_process');
const fs = require('fs');

const twoSum = getPracticeProblem('two-sum');
console.log('Available languages for Two Sum:', Object.keys(twoSum.harnesses || {}));

// 1. JS
try {
  const jsHarness = twoSum.harnesses.javascript;
  const jsCode = 'function twoSum(nums, target) { return [0, 1]; }';
  const fullJs = jsHarness.replace('{{CANDIDATE_CODE}}', jsCode);
  fs.writeFileSync('temp_test.js', fullJs);
  const jsOut = execSync('node temp_test.js', { input: '[[2,7,11,15],9]' }).toString();
  console.log('✓ JS Output:', jsOut);
} catch (e) {
  console.error('✗ JS error:', e.message);
}

// 2. Python
try {
  const pyHarness = twoSum.harnesses.python;
  const pyCode = 'def twoSum(nums, target):\n    return [0, 1]';
  const fullPy = pyHarness.replace('{{CANDIDATE_CODE}}', pyCode);
  fs.writeFileSync('temp_test.py', fullPy);
  const pyOut = execSync('python temp_test.py', { input: '[[2,7,11,15],9]' }).toString();
  console.log('✓ Python Output:', pyOut);
} catch (e) {
  console.error('✗ Python error:', e.message);
}

// Clean up
try { fs.unlinkSync('temp_test.js'); } catch {}
try { fs.unlinkSync('temp_test.py'); } catch {}

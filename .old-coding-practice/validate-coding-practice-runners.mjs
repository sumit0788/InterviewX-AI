import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import nextEnv from "@next/env";
import { CODING_PRACTICE_PROBLEMS } from "../src/lib/coding-practice/problem-bank.ts";
const { loadEnvConfig } = nextEnv;

const compilers = { c: ["gcc", "-std=c11", "-Wall", "-c"], cpp: ["g++", "-std=c++17", "-Wall", "-c"], java: ["javac", "-Xlint:all", "-d"] };
const failures = [];
let checked = 0;
let localChecks = 0;
let noLocalCompiler = 0;

function compile(language, source, dir) {
  const input = join(dir, language === "java" ? "Main.java" : `runner.${language === "cpp" ? "cpp" : language === "javascript" ? "js" : language === "typescript" ? "ts" : language === "python" ? "py" : language}`);
  writeFileSync(input, source);
  if (language === "c" || language === "cpp") execFileSync(compilers[language][0], [...compilers[language].slice(1), input, "-o", join(dir, "runner.o")], { stdio: "pipe" });
  else if (language === "java") execFileSync("javac", ["-Xlint:all", "-d", dir, input], { stdio: "pipe" });
  else if (language === "typescript") {
    const result = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }, reportDiagnostics: true });
    const errors = result.diagnostics?.filter((d) => d.category === ts.DiagnosticCategory.Error) || [];
    if (errors.length) throw new Error(ts.formatDiagnostics(errors, { getCanonicalFileName: (x) => x, getCurrentDirectory: process.cwd, getNewLine: () => "\n" }));
  } else if (language === "javascript") execFileSync(process.execPath, ["--check", input], { stdio: "pipe" });
  else if (language === "python") execFileSync("python", ["-c", "import ast,sys; ast.parse(open(sys.argv[1], encoding='utf8').read())", input], { stdio: "pipe" });
  else if (["go", "csharp", "rust", "php"].includes(language)) noLocalCompiler++;
  else noLocalCompiler++;
}

if (!process.argv.includes("--discover-only")) {
  for (const problem of CODING_PRACTICE_PROBLEMS) {
    for (const [language, starter] of Object.entries(problem.starterCode)) {
      checked++;
      const harness = problem.harnesses?.[language];
      if (typeof starter !== "string" || typeof harness !== "string" || harness.split("{{CANDIDATE_CODE}}").length !== 2) {
        failures.push(`${problem.slug}/${language}: missing starter or incomplete harness`);
        continue;
      }
      const dir = mkdtempSync(join(process.cwd(), ".runner-validation-"));
      try { compile(language, harness.replace("{{CANDIDATE_CODE}}", starter), dir); if (!["go", "csharp", "rust", "php"].includes(language)) localChecks++; }
      catch (error) { failures.push(`${problem.slug}/${language}: ${(error instanceof Error ? error.message : String(error)).slice(0, 1800)}`); }
      finally { rmSync(dir, { recursive: true, force: true }); }
    }
  }
  console.log(JSON.stringify({ problems: CODING_PRACTICE_PROBLEMS.length, generatedPairs: checked, locallyCompiledOrSyntaxCheckedPairs: localChecks, pairsWithoutLocalCompiler: noLocalCompiler, failedPairs: failures.length, failures }, null, 2));
}

if (process.argv.includes("--judge0")) {
  loadEnvConfig(process.cwd());
  const base = process.env.JUDGE0_API_URL?.trim().replace(/\/+$/, "");
  if (!base) throw new Error("JUDGE0_API_URL is required for the live Judge0 check.");
  const headers = { "Content-Type": "application/json" };
  const apiKey = process.env.JUDGE0_API_KEY?.trim();
  const rapidHost = process.env.JUDGE0_RAPIDAPI_HOST?.trim();
  if (apiKey && rapidHost) { headers["X-RapidAPI-Key"] = apiKey; headers["X-RapidAPI-Host"] = rapidHost; }
  else if (apiKey) headers["X-Auth-Token"] = apiKey;
  const languageResponse = await fetch(`${base}/languages/`, { headers, signal: AbortSignal.timeout(8000) });
  if (!languageResponse.ok) throw new Error(`Judge0 language discovery failed (HTTP ${languageResponse.status}).`);
  const available = await languageResponse.json();
  if (process.argv.includes("--discover-only")) { console.log(JSON.stringify({ discoveredJudge0Languages: available.map((item) => item.name) }, null, 2)); process.exit(0); }
  const patterns = { c: /^C\s*\(GCC/i, cpp: /^C\+\+\s*\(/i, java: /^Java\s*\(/i, javascript: /^JavaScript\s*\(Node\.js/i, python: /^Python\s*\(3/i, typescript: /^TypeScript\s*\(/i, go: /^Go\s*\(/i, csharp: /^C#\s*\(/i, rust: /^Rust\s*\(/i, php: /^PHP\s*\(/i };
  const js = {
    "two-sum": "function twoSum(nums,target){const m=new Map();for(let i=0;i<nums.length;i++){const d=target-nums[i];if(m.has(d))return [m.get(d),i];m.set(nums[i],i)}return []}",
    "best-time-to-buy-sell-stock": "function maxProfit(prices){let min=Infinity,best=0;for(const p of prices){min=Math.min(min,p);best=Math.max(best,p-min)}return best}",
    "contains-duplicate": "function containsDuplicate(numbers){return new Set(numbers).size!==numbers.length}",
    "valid-parentheses": "function isValid(text){const s=[],m={')':'(',']':'[','}':'{'};for(const c of text){if(c in m){if(s.pop()!==m[c])return false}else s.push(c)}return s.length===0}",
    "maximum-subarray": "function maxSubArray(numbers){let b=numbers[0],c=b;for(let i=1;i<numbers.length;i++){c=Math.max(numbers[i],c+numbers[i]);b=Math.max(b,c)}return b}",
    "binary-search": "function search(numbers,target){let l=0,r=numbers.length-1;while(l<=r){const m=(l+r)>>1;if(numbers[m]===target)return m;if(numbers[m]<target)l=m+1;else r=m-1}return -1}",
    "reverse-linked-list": "function reverseList(values){return values.slice().reverse()}",
    "merge-two-sorted-lists": "function mergeTwoLists(left,right){const o=[];let i=0,j=0;while(i<left.length||j<right.length)o.push(j>=right.length||(i<left.length&&left[i]<=right[j])?left[i++]:right[j++]);return o}",
    "longest-substring-without-repeating": "function lengthOfLongestSubstring(text){let l=0,b=0;const m=new Map();for(let r=0;r<text.length;r++){if(m.has(text[r]))l=Math.max(l,m.get(text[r])+1);m.set(text[r],r);b=Math.max(b,r-l+1)}return b}",
    "three-sum": "function threeSum(numbers){const a=[...numbers].sort((x,y)=>x-y),o=[];for(let i=0;i<a.length-2;i++){if(i&&a[i]===a[i-1])continue;let l=i+1,r=a.length-1;while(l<r){const s=a[i]+a[l]+a[r];if(s===0){o.push([a[i],a[l],a[r]]);while(l<r&&a[l]===a[l+1])l++;while(l<r&&a[r]===a[r-1])r--;l++;r--}else if(s<0)l++;else r--}}return o}",
    "product-except-self": "function productExceptSelf(numbers){const o=Array(numbers.length).fill(1);let p=1;for(let i=0;i<numbers.length;i++){o[i]=p;p*=numbers[i]}p=1;for(let i=numbers.length-1;i>=0;i--){o[i]*=p;p*=numbers[i]}return o}",
    "container-with-most-water": "function maxArea(h){let l=0,r=h.length-1,b=0;while(l<r){b=Math.max(b,(r-l)*Math.min(h[l],h[r]));if(h[l]<h[r])l++;else r--}return b}",
    "search-rotated-sorted-array": "function searchRotated(a,t){let l=0,r=a.length-1;while(l<=r){let m=(l+r)>>1;if(a[m]===t)return m;if(a[l]<=a[m]){if(a[l]<=t&&t<a[m])r=m-1;else l=m+1}else{if(a[m]<t&&t<=a[r])l=m+1;else r=m-1}}return -1}",
    "lowest-common-ancestor": "function lowestCommonAncestor(a,p,q){function f(i){if(i>=a.length||a[i]===null)return null;if(a[i]===p||a[i]===q)return a[i];const l=f(2*i+1),r=f(2*i+2);if(l!==null&&r!==null)return a[i];return l!==null?l:r}return f(0)}",
    "number-of-islands": "function numIslands(g){let n=0;for(let i=0;i<g.length;i++)for(let j=0;j<g[i].length;j++)if(g[i][j]==='1'){n++;const s=[[i,j]];g[i][j]='0';while(s.length){const [r,c]=s.pop();for(const [x,y] of [[r+1,c],[r-1,c],[r,c+1],[r,c-1]])if(g[x]?.[y]==='1'){g[x][y]='0';s.push([x,y])}}}return n}",
    "course-schedule": "function canFinish(n,pre){const g=Array.from({length:n},()=>[]),d=Array(n).fill(0);for(const [a,b] of pre){g[b].push(a);d[a]++}const q=[];for(let i=0;i<n;i++)if(!d[i])q.push(i);for(let i=0;i<q.length;i++)for(const v of g[q[i]])if(--d[v]===0)q.push(v);return q.length===n}",
    "coin-change": "function coinChange(coins,amount){const d=Array(amount+1).fill(Infinity);d[0]=0;for(let x=1;x<=amount;x++)for(const c of coins)if(c<=x)d[x]=Math.min(d[x],d[x-c]+1);return Number.isFinite(d[amount])?d[amount]:-1}",
    "longest-increasing-subsequence": "function lengthOfLIS(a){const t=[];for(const x of a){let l=0,r=t.length;while(l<r){const m=(l+r)>>1;if(t[m]<x)l=m+1;else r=m}t[l]=x}return t.length}",
    "trapping-rain-water": "function trap(a){let l=0,r=a.length-1,L=0,R=0,b=0;while(l<r)if(a[l]<a[r]){L=Math.max(L,a[l]);b+=L-a[l++]}else{R=Math.max(R,a[r]);b+=R-a[r--]}return b}",
    "median-two-sorted-arrays": "function findMedianSortedArrays(a,b){const c=[...a,...b].sort((x,y)=>x-y),m=c.length>>1;return c.length%2?c[m]:(c[m-1]+c[m])/2}",
  };
  const py = {
    "two-sum": "def twoSum(nums,target):\n m={}\n for i,x in enumerate(nums):\n  d=target-x\n  if d in m:return [m[d],i]\n  m[x]=i\n return []",
    "best-time-to-buy-sell-stock": "def max_profit(prices):\n lo=float('inf');best=0\n for p in prices:lo=min(lo,p);best=max(best,p-lo)\n return best",
    "contains-duplicate": "def contains_duplicate(numbers):return len(set(numbers))!=len(numbers)",
    "valid-parentheses": "def is_valid(text):\n s=[];m={')':'(',']':'[','}':'{'}\n for c in text:\n  if c in m:\n   if not s or s.pop()!=m[c]:return False\n  else:s.append(c)\n return not s",
    "maximum-subarray": "def max_sub_array(numbers):\n b=c=numbers[0]\n for x in numbers[1:]:c=max(x,c+x);b=max(b,c)\n return b",
    "binary-search": "def search(numbers,target):\n l=0;r=len(numbers)-1\n while l<=r:\n  m=(l+r)//2\n  if numbers[m]==target:return m\n  if numbers[m]<target:l=m+1\n  else:r=m-1\n return -1",
    "reverse-linked-list": "def reverse_list(values):return values[::-1]",
    "merge-two-sorted-lists": "def merge_two_lists(left,right):\n o=[];i=j=0\n while i<len(left) or j<len(right):\n  if j==len(right) or (i<len(left) and left[i]<=right[j]):o.append(left[i]);i+=1\n  else:o.append(right[j]);j+=1\n return o",
    "longest-substring-without-repeating": "def length_of_longest_substring(text):\n l=b=0;m={}\n for r,c in enumerate(text):\n  if c in m:l=max(l,m[c]+1)\n  m[c]=r;b=max(b,r-l+1)\n return b",
    "three-sum": "def three_sum(numbers):\n a=sorted(numbers);o=[]\n for i in range(len(a)-2):\n  if i and a[i]==a[i-1]:continue\n  l=i+1;r=len(a)-1\n  while l<r:\n   s=a[i]+a[l]+a[r]\n   if s==0:\n    o.append([a[i],a[l],a[r]])\n    while l<r and a[l]==a[l+1]:l+=1\n    while l<r and a[r]==a[r-1]:r-=1\n    l+=1;r-=1\n   elif s<0:l+=1\n   else:r-=1\n return o",
    "product-except-self": "def product_except_self(a):\n o=[1]*len(a);p=1\n for i,x in enumerate(a):o[i]=p;p*=x\n p=1\n for i in range(len(a)-1,-1,-1):o[i]*=p;p*=a[i]\n return o",
    "container-with-most-water": "def max_area(h):\n l=0;r=len(h)-1;b=0\n while l<r:\n  b=max(b,(r-l)*min(h[l],h[r]))\n  if h[l]<h[r]:l+=1\n  else:r-=1\n return b",
    "search-rotated-sorted-array": "def search_rotated(a,t):\n l=0;r=len(a)-1\n while l<=r:\n  m=(l+r)//2\n  if a[m]==t:return m\n  if a[l]<=a[m]:\n   if a[l]<=t<a[m]:r=m-1\n   else:l=m+1\n  else:\n   if a[m]<t<=a[r]:l=m+1\n   else:r=m-1\n return -1",
    "lowest-common-ancestor": "def lowest_common_ancestor(a,p,q):\n def f(i):\n  if i>=len(a) or a[i] is None:return None\n  if a[i]==p or a[i]==q:return a[i]\n  l=f(2*i+1);r=f(2*i+2)\n  if l is not None and r is not None:return a[i]\n  return l if l is not None else r\n return f(0)",
    "number-of-islands": "def num_islands(g):\n n=len(g);m=len(g[0]) if n else 0;count=0\n for i in range(n):\n  for j in range(m):\n   if g[i][j]=='1':\n    count+=1;g[i][j]='0';s=[(i,j)]\n    while s:\n     r,c=s.pop()\n     for x,y in ((r+1,c),(r-1,c),(r,c+1),(r,c-1)):\n      if 0<=x<n and 0<=y<m and g[x][y]=='1':g[x][y]='0';s.append((x,y))\n return count",
    "course-schedule": "def can_finish(n,pre):\n g=[[] for _ in range(n)];d=[0]*n\n for a,b in pre:g[b].append(a);d[a]+=1\n q=[i for i,x in enumerate(d) if x==0];i=0\n while i<len(q):\n  u=q[i];i+=1\n  for v in g[u]:\n   d[v]-=1\n   if d[v]==0:q.append(v)\n return len(q)==n",
    "coin-change": "def coin_change(coins,amount):\n d=[float('inf')]*(amount+1);d[0]=0\n for x in range(1,amount+1):\n  for c in coins:\n   if c<=x:d[x]=min(d[x],d[x-c]+1)\n return d[amount] if d[amount]!=float('inf') else -1",
    "longest-increasing-subsequence": "def length_of_lis(a):\n import bisect\n t=[]\n for x in a:\n  i=bisect.bisect_left(t,x)\n  if i==len(t):t.append(x)\n  else:t[i]=x\n return len(t)",
    "trapping-rain-water": "def trap(a):\n l=0;r=len(a)-1;L=R=b=0\n while l<r:\n  if a[l]<a[r]:L=max(L,a[l]);b+=L-a[l];l+=1\n  else:R=max(R,a[r]);b+=R-a[r];r-=1\n return b",
    "median-two-sorted-arrays": "def find_median_sorted_arrays(a,b):\n c=sorted(a+b);m=len(c)//2\n return c[m] if len(c)%2 else (c[m-1]+c[m])/2",
  };
  const candidates = {
    c: { "two-sum": "int* twoSum(int* nums,int numsSize,int target,int* returnSize){int* out=(int*)malloc(sizeof(int)*2);for(int i=0;i<numsSize;i++)for(int j=i+1;j<numsSize;j++)if(nums[i]+nums[j]==target){out[0]=i;out[1]=j;*returnSize=2;return out;}*returnSize=0;return NULL;}" },
    cpp: { "two-sum": "class Solution { public: vector<int> twoSum(vector<int>& nums,int target){unordered_map<int,int> m;for(int i=0;i<(int)nums.size();i++){int d=target-nums[i];if(m.count(d))return {m[d],i};m[nums[i]]=i;}return {};}};" },
    java: { "two-sum": "class Solution { public int[] twoSum(int[] nums,int target){Map<Integer,Integer> m=new HashMap<>();for(int i=0;i<nums.length;i++){int d=target-nums[i];if(m.containsKey(d))return new int[]{m.get(d),i};m.put(nums[i],i);}return new int[]{};} }" },
    javascript: js, typescript: js, python: py,
    go: { "two-sum": "func TwoSum(nums []int,target int) []int{m:=map[int]int{};for i,x:=range nums{d:=target-x;if j,ok:=m[d];ok{return []int{j,i}};m[x]=i};return []int{}}" },
    csharp: { "two-sum": "public class Solution{public int[] TwoSum(int[] nums,int target){var m=new Dictionary<int,int>();for(int i=0;i<nums.Length;i++){int d=target-nums[i];if(m.ContainsKey(d))return new int[]{m[d],i};m[nums[i]]=i;}return Array.Empty<int>();}}" },
    rust: { "two-sum": "fn two_sum(nums:Vec<i64>,target:i64)->Vec<i64>{let mut m=std::collections::HashMap::new();for(i,x)in nums.iter().enumerate(){let d=target-*x;if let Some(j)=m.get(&d){return vec![*j as i64,i as i64]}m.insert(*x,i);}vec![]}" },
    php: { "two-sum": "function twoSum($nums,$target){$m=[];foreach($nums as $i=>$x){$d=$target-$x;if(array_key_exists($d,$m))return [$m[$d],$i];$m[$x]=$i;}return [];}" },
  };
  const liveResults = [];
  for (const [key, pattern] of Object.entries(patterns)) {
    const lang = available.filter((item) => pattern.test(item.name)).sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }))[0];
    if (!lang) { liveResults.push({ language: key, status: "not-present-on-configured-Judge0" }); continue; }
    for (const problem of CODING_PRACTICE_PROBLEMS) {
      const candidate = candidates[key]?.[problem.slug];
      if (!candidate) { liveResults.push({ problem: problem.slug, language: key, status: "compiled-only-no-reference-fixture" }); continue; }
      const harness = problem.harnesses[key].replace("{{CANDIDATE_CODE}}", candidate);
      const cases = problem.slug === "two-sum" ? [...problem.publicTests, ...problem.hiddenTests] : problem.publicTests;
      for (let i = 0; i < cases.length; i++) {
      const test = cases[i];
      const submitted = await fetch(`${base}/submissions/?base64_encoded=true&wait=false`, { method: "POST", headers, signal: AbortSignal.timeout(10000), body: JSON.stringify({ language_id: lang.id, source_code: Buffer.from(harness).toString("base64"), stdin: Buffer.from(test.input).toString("base64"), cpu_time_limit: 3, wall_time_limit: 6 }) });
      if (!submitted.ok) throw new Error(`Judge0 rejected ${key} probe (HTTP ${submitted.status}).`);
      const created = await submitted.json();
      if (typeof created.token !== "string") throw new Error(`Judge0 returned no token for ${key}.`);
      let result;
      const end = Date.now() + 12000;
      while (Date.now() < end) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        const poll = await fetch(`${base}/submissions/${encodeURIComponent(created.token)}?base64_encoded=false&fields=stdout,stderr,compile_output,status`, { headers, signal: AbortSignal.timeout(8000) });
        if (!poll.ok) throw new Error(`Judge0 poll failed for ${key} (HTTP ${poll.status}).`);
        result = await poll.json();
        if (result.status?.id > 2) break;
      }
      const passed = result?.status?.id === 3 && (result.stdout || "").trim() === test.expectedOutput.trim();
      liveResults.push({ problem: problem.slug, language: key, case: i + 1, passed, status: result?.status?.description || "timeout", ...(passed ? {} : { diagnostic: result?.compile_output || result?.stderr || "output mismatch" }) });
      if (liveResults.filter((item) => item.passed !== undefined).length % 10 === 0) console.log(`Judge0 sample cases checked: ${liveResults.filter((item) => item.passed !== undefined).length}`);
      }
    }
  }
  const failed = liveResults.filter((item) => item.passed === false);
  const passed = liveResults.filter((item) => item.passed === true);
  console.log(JSON.stringify({ discoveredJudge0Languages: available.map((item) => item.name), liveJudge0Cases: liveResults.filter((item) => item.passed !== undefined).length, liveJudge0Passed: passed.length, liveJudge0Failed: failed.length, compiledOnlyPairs: liveResults.filter((item) => item.status === "compiled-only-no-reference-fixture").length, absentLanguages: liveResults.filter((item) => item.status === "not-present-on-configured-Judge0").map((item) => item.language), liveJudge0: liveResults }, null, 2));
  if (failed.length) process.exitCode = 1;
}
if (failures.length) process.exitCode = 1;

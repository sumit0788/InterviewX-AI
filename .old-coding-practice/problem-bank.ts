import type { CodingLanguageKey } from "@/lib/coding/types";
import type { PracticeDifficulty, PracticePackage, PracticeProblem } from "./types";
import { generateAdditionalHarness, generateAdditionalStarter, generateCPracticeHarness, generateNativeHarness, generateNativeStarter, getPracticeRunnerContract } from "./native-runners.ts";

type CaseDef = { args: unknown[]; output: unknown };
type Def = Omit<PracticeProblem, "starterCode" | "harnesses" | "publicTests" | "hiddenTests"> & { public: CaseDef[]; hidden: CaseDef[] };

const easy: PracticePackage[] = ["0-10", "10-20"];
const medium: PracticePackage[] = ["0-10", "10-20", "20-30", "30-40"];
const hard: PracticePackage[] = ["10-20", "20-30", "30-40", "40-50"];
const advanced: PracticePackage[] = ["30-40", "40-50"];
const c = (args: unknown[], output: unknown): CaseDef => ({ args, output });

const defs: Def[] = [
  { slug:"two-sum",title:"Two Sum",difficulty:"Easy",packages:easy,topics:["Arrays","Hashing"],statement:"Return the indices of two distinct values whose sum equals target. Exactly one answer exists; return either index order.",inputFormat:"JSON argument array: [numbers, target]",outputFormat:"Two integer indices.",examples:[{input:"[[2,7,11,15],9]",output:"[0,1]",explanation:"The values at indices 0 and 1 sum to 9."}],constraints:["2 <= numbers.length <= 100,000","Values fit signed 32-bit integers."],complexity:{time:"O(n)",space:"O(n)"},public:[c([[2,7,11,15],9],[0,1]),c([[3,2,4],6],[1,2])],hidden:[c([[3,3],6],[0,1]),c([[0,4,3,0],0],[0,3])]},
  { slug:"best-time-to-buy-sell-stock",title:"Best Time to Buy and Sell Stock",difficulty:"Easy",packages:easy,topics:["Arrays","Greedy"],statement:"Choose one day to buy and a later day to sell. Return the largest possible profit, or zero when no profitable trade exists.",inputFormat:"JSON argument array: [prices]",outputFormat:"One integer profit.",examples:[{input:"[[7,1,5,3,6,4]]",output:"5",explanation:"Buy at 1 and sell later at 6."}],constraints:["1 <= prices.length <= 100,000","0 <= prices[i] <= 100,000"],complexity:{time:"O(n)",space:"O(1)"},public:[c([[7,1,5,3,6,4]],5),c([[7,6,4,3,1]],0)],hidden:[c([[2,4,1]],2),c([[3,3,3]],0)]},
  { slug:"contains-duplicate",title:"Contains Duplicate",difficulty:"Easy",packages:easy,topics:["Arrays","Hashing"],statement:"Return true if any value appears at least twice; otherwise return false.",inputFormat:"JSON argument array: [numbers]",outputFormat:"A boolean.",examples:[{input:"[[1,2,3,1]]",output:"true",explanation:"The value 1 occurs twice."}],constraints:["0 <= numbers.length <= 100,000","Values fit signed 32-bit integers."],complexity:{time:"O(n)",space:"O(n)"},public:[c([[1,2,3,1]],true),c([[1,2,3,4]],false)],hidden:[c([[0,0]],true),c([[]],false)]},
  { slug:"valid-parentheses",title:"Valid Parentheses",difficulty:"Easy",packages:easy,topics:["Strings","Stack and Queue"],statement:"For a string containing only (), {}, and [], return whether every opener is closed by its matching type in the correct order.",inputFormat:"JSON argument array: [text]",outputFormat:"A boolean.",examples:[{input:'["([])"]',output:"true",explanation:"Each closing bracket matches the most recent opener."}],constraints:["0 <= text.length <= 10,000","text contains only bracket characters."],complexity:{time:"O(n)",space:"O(n)"},public:[c(["([])"],true),c(["([)]"],false)],hidden:[c([""] ,true),c(["((("] ,false)]},
  { slug:"maximum-subarray",title:"Maximum Subarray",difficulty:"Medium",packages:medium,topics:["Arrays","Dynamic Programming","Greedy"],statement:"Find the non-empty contiguous subarray with the greatest sum and return that sum.",inputFormat:"JSON argument array: [numbers]",outputFormat:"One integer sum.",examples:[{input:"[[-2,1,-3,4,-1,2,1,-5,4]]",output:"6",explanation:"The subarray [4,-1,2,1] sums to 6."}],constraints:["1 <= numbers.length <= 100,000","Values fit signed 32-bit integers."],complexity:{time:"O(n)",space:"O(1)"},public:[c([[-2,1,-3,4,-1,2,1,-5,4]],6),c([[1]],1)],hidden:[c([[5,4,-1,7,8]],23),c([[-3,-2,-5]],-2)]},
  { slug:"binary-search",title:"Binary Search",difficulty:"Easy",packages:easy,topics:["Arrays","Binary Search"],statement:"Given an ascending sorted array and a target, return its index or -1 when absent.",inputFormat:"JSON argument array: [sortedNumbers, target]",outputFormat:"One integer index or -1.",examples:[{input:"[[-1,0,3,5,9,12],9]",output:"4",explanation:"The target appears at index 4."}],constraints:["0 <= numbers.length <= 100,000","numbers is sorted ascending."],complexity:{time:"O(log n)",space:"O(1)"},public:[c([[-1,0,3,5,9,12],9],4),c([[5],2],-1)],hidden:[c([[1,2,3,4],1],0),c([[],0],-1)]},
  { slug:"reverse-linked-list",title:"Reverse Linked List",difficulty:"Easy",packages:easy,topics:["Linked Lists"],statement:"Reverse a singly linked list and return the resulting values. This platform represents the list as an array.",inputFormat:"JSON argument array: [values]",outputFormat:"The reversed values array.",examples:[{input:"[[1,2,3,4,5]]",output:"[5,4,3,2,1]",explanation:"The list node order is reversed."}],constraints:["0 <= values.length <= 100,000"],complexity:{time:"O(n)",space:"O(1) extra for in-place linked list"},public:[c([[1,2,3,4,5]],[5,4,3,2,1]),c([[]],[])],hidden:[c([[1]],[1]),c([[1,2]],[2,1])]},
  { slug:"merge-two-sorted-lists",title:"Merge Two Sorted Lists",difficulty:"Easy",packages:easy,topics:["Linked Lists","Sorting"],statement:"Merge two non-decreasing integer sequences into one non-decreasing sequence. The platform represents each list as an array.",inputFormat:"JSON argument array: [left, right]",outputFormat:"One merged integer array.",examples:[{input:"[[1,2,4],[1,3,4]]",output:"[1,1,2,3,4,4]",explanation:"Repeatedly take the smaller available head."}],constraints:["0 <= each list length <= 50,000","Both inputs are sorted."],complexity:{time:"O(n+m)",space:"O(n+m) for returned array"},public:[c([[1,2,4],[1,3,4]],[1,1,2,3,4,4]),c([[],[]],[])],hidden:[c([[0],[0]],[0,0]),c([[1,5],[2,3,8]],[1,2,3,5,8])]},
  { slug:"longest-substring-without-repeating",title:"Longest Substring Without Repeating Characters",difficulty:"Medium",packages:medium,topics:["Strings","Sliding Window","Hashing"],statement:"Return the length of the longest substring containing no repeated character.",inputFormat:"JSON argument array: [text]",outputFormat:"One integer length.",examples:[{input:'["abcabcbb"]',output:"3",explanation:"The substring abc has length three."}],constraints:["0 <= text.length <= 100,000"],complexity:{time:"O(n)",space:"O(k), character set size"},public:[c(["abcabcbb"],3),c(["bbbbb"],1)],hidden:[c(["pwwkew"],3),c([""],0)]},
  { slug:"three-sum",title:"3Sum",difficulty:"Medium",packages:medium,topics:["Arrays","Two Pointers","Sorting"],statement:"Return all unique triplets whose values sum to zero. Each triplet must be sorted ascending and duplicate triplets are not allowed.",inputFormat:"JSON argument array: [numbers]",outputFormat:"A list of unique ascending triplets, sorted lexicographically.",examples:[{input:"[[-1,0,1,2,-1,-4]]",output:"[[-1,-1,2],[-1,0,1]]",explanation:"These are the distinct combinations summing to zero."}],constraints:["3 <= numbers.length <= 3,000","-100,000 <= numbers[i] <= 100,000"],complexity:{time:"O(n^2)",space:"O(1) extra, excluding output"},public:[c([[-1,0,1,2,-1,-4]],[[-1,-1,2],[-1,0,1]]),c([[0,1,1]],[])],hidden:[c([[0,0,0]],[[0,0,0]]),c([[-2,0,1,1,2]],[[-2,0,2],[-2,1,1]])]},
  { slug:"product-except-self",title:"Product of Array Except Self",difficulty:"Medium",packages:medium,topics:["Arrays","Prefix and Suffix"],statement:"Return an array where each position contains the product of all input values except that position. Do not use division.",inputFormat:"JSON argument array: [numbers]",outputFormat:"An integer array of equal length.",examples:[{input:"[[1,2,3,4]]",output:"[24,12,8,6]",explanation:"Every output position multiplies all other values."}],constraints:["2 <= numbers.length <= 100,000","Products fit signed 32-bit integers."],complexity:{time:"O(n)",space:"O(1) extra, excluding output"},public:[c([[1,2,3,4]],[24,12,8,6]),c([[-1,1,0,-3,3]],[0,0,9,0,0])],hidden:[c([[2,3,4,5]],[60,40,30,24]),c([[0,0]],[0,0])]},
  { slug:"container-with-most-water",title:"Container With Most Water",difficulty:"Medium",packages:medium,topics:["Arrays","Two Pointers","Greedy"],statement:"Choose two vertical lines that contain the greatest area with the horizontal axis and return that area.",inputFormat:"JSON argument array: [heights]",outputFormat:"One integer area.",examples:[{input:"[[1,8,6,2,5,4,8,3,7]]",output:"49",explanation:"The lines with heights 8 and 7 are seven positions apart."}],constraints:["2 <= heights.length <= 100,000","0 <= heights[i] <= 10,000"],complexity:{time:"O(n)",space:"O(1)"},public:[c([[1,8,6,2,5,4,8,3,7]],49),c([[1,1]],1)],hidden:[c([[4,3,2,1,4]],16),c([[1,2,1]],2)]},
  { slug:"search-rotated-sorted-array",title:"Search in Rotated Sorted Array",difficulty:"Medium",packages:medium,topics:["Arrays","Binary Search"],statement:"A unique-valued ascending array was rotated at an unknown pivot. Return target's index, or -1 if absent.",inputFormat:"JSON argument array: [numbers, target]",outputFormat:"One integer index or -1.",examples:[{input:"[[4,5,6,7,0,1,2],0]",output:"4",explanation:"The target appears at index four."}],constraints:["1 <= numbers.length <= 100,000","All values are distinct."],complexity:{time:"O(log n)",space:"O(1)"},public:[c([[4,5,6,7,0,1,2],0],4),c([[4,5,6,7,0,1,2],3],-1)],hidden:[c([[1],0],-1),c([[5,1,3],3],2)]},
  { slug:"lowest-common-ancestor",title:"Lowest Common Ancestor of a Binary Tree",difficulty:"Medium",packages:medium,topics:["Trees","Depth First Search"],statement:"Given a binary tree serialized in level order with null markers and two present, unique node values, return their lowest common ancestor's value.",inputFormat:"JSON argument array: [levelOrderTree, p, q]",outputFormat:"One node value.",examples:[{input:"[[3,5,1,6,2,0,8,null,null,7,4],5,1]",output:"3",explanation:"The root is the lowest node containing both targets."}],constraints:["2 <= node count <= 10,000","Both target values exist and are unique."],complexity:{time:"O(n)",space:"O(h) recursion stack"},public:[c([[3,5,1,6,2,0,8,null,null,7,4],5,1],3),c([[3,5,1,6,2,0,8,null,null,7,4],5,4],5)],hidden:[c([[1,2],1,2],1),c([[1,2,3],2,3],1)]},
  { slug:"number-of-islands",title:"Number of Islands",difficulty:"Medium",packages:medium,topics:["Graphs","Depth First Search","Breadth First Search"],statement:"Count groups of '1' cells in a rectangular grid. Cells connect horizontally or vertically, not diagonally.",inputFormat:"JSON argument array: [grid]",outputFormat:"One integer count.",examples:[{input:'[[["1","1","0"],["0","1","0"],["1","0","1"]]]',output:"3",explanation:"There are three disconnected land groups."}],constraints:["1 <= rows, columns <= 300","Each cell is '0' or '1'."],complexity:{time:"O(rows × columns)",space:"O(rows × columns)"},public:[c([[ ["1","1","0"],["0","1","0"],["1","0","1"] ]],3),c([[ ["1","1"],["1","1"] ]],1)],hidden:[c([[ ["0"] ]],0),c([[ ["1","0","1"],["0","1","0"] ]],3)]},
  { slug:"course-schedule",title:"Course Schedule",difficulty:"Medium",packages:medium,topics:["Graphs","Topological Sort","Depth First Search"],statement:"There are n courses and prerequisite pairs [course, prerequisite]. Return true if all courses can be completed.",inputFormat:"JSON argument array: [n, prerequisites]",outputFormat:"A boolean.",examples:[{input:"[2,[[1,0]]]",output:"true",explanation:"Take course 0 before course 1."}],constraints:["1 <= n <= 2,000","0 <= prerequisite count <= 5,000"],complexity:{time:"O(V+E)",space:"O(V+E)"},public:[c([2,[[1,0]]],true),c([2,[[1,0],[0,1]]],false)],hidden:[c([1,[]],true),c([3,[[1,0],[2,1]]],true)]},
  { slug:"coin-change",title:"Coin Change",difficulty:"Medium",packages:medium,topics:["Dynamic Programming","Breadth First Search"],statement:"Return the fewest coins needed to make amount, using unlimited coins of each denomination. Return -1 when impossible.",inputFormat:"JSON argument array: [coins, amount]",outputFormat:"One integer count or -1.",examples:[{input:"[[1,2,5],11]",output:"3",explanation:"11 = 5 + 5 + 1."}],constraints:["1 <= coins.length <= 12","0 <= amount <= 10,000","Coin values are positive."],complexity:{time:"O(amount × coin count)",space:"O(amount)"},public:[c([[1,2,5],11],3),c([[2],3],-1)],hidden:[c([[1],0],0),c([[1,3,4],6],2)]},
  { slug:"longest-increasing-subsequence",title:"Longest Increasing Subsequence",difficulty:"Medium",packages:medium,topics:["Dynamic Programming","Binary Search"],statement:"Return the length of the longest strictly increasing subsequence. Chosen elements need not be adjacent.",inputFormat:"JSON argument array: [numbers]",outputFormat:"One integer length.",examples:[{input:"[[10,9,2,5,3,7,101,18]]",output:"4",explanation:"One longest subsequence is [2,3,7,18]."}],constraints:["1 <= numbers.length <= 2,500","Values fit signed 32-bit integers."],complexity:{time:"O(n log n) target",space:"O(n)"},public:[c([[10,9,2,5,3,7,101,18]],4),c([[0,1,0,3,2,3]],4)],hidden:[c([[7,7,7,7]],1),c([[-2,-1,0,1]],4)]},
  { slug:"trapping-rain-water",title:"Trapping Rain Water",difficulty:"Hard",packages:hard,topics:["Arrays","Two Pointers","Dynamic Programming"],statement:"Given non-negative bar heights of unit width, return the total water that remains after rain.",inputFormat:"JSON argument array: [heights]",outputFormat:"One integer volume.",examples:[{input:"[[0,1,0,2,1,0,1,3,2,1,2,1]]",output:"6",explanation:"The elevations form basins holding six units."}],constraints:["1 <= heights.length <= 200,000","0 <= heights[i] <= 100,000"],complexity:{time:"O(n)",space:"O(1)"},public:[c([[0,1,0,2,1,0,1,3,2,1,2,1]],6),c([[4,2,0,3,2,5]],9)],hidden:[c([[2,0,2]],2),c([[3,0,1,3,0,5]],8)]},
  { slug:"median-two-sorted-arrays",title:"Median of Two Sorted Arrays",difficulty:"Advanced",packages:advanced,topics:["Arrays","Binary Search"],statement:"Return the median of two sorted arrays. Aim for a logarithmic partition strategy on the shorter array.",inputFormat:"JSON argument array: [left, right]",outputFormat:"One numeric median.",examples:[{input:"[[1,3],[2]]",output:"2",explanation:"The combined order is [1,2,3]."}],constraints:["0 <= each array length <= 1,000","Inputs are not both empty."],complexity:{time:"O(log(min(n,m))) target",space:"O(1)"},public:[c([[1,3],[2]],2),c([[1,2],[3,4]],2.5)],hidden:[c([[0,0],[0,0]],0),c([[2],[]],2)]},
];

const jsHarness = (name:string) => `const fs=require('fs');const args=JSON.parse(fs.readFileSync(0,'utf8'));\n{{CANDIDATE_CODE}}\nprocess.stdout.write(JSON.stringify(${name}(...args)));`;
const tsHarness = (name:string) => `/// <reference lib="es2015" />\ndeclare const require:(id:string)=>{readFileSync:(fd:number,encoding:string)=>string};declare const process:{stdout:{write:(s:string)=>void}};const args:unknown[]=JSON.parse(require('fs').readFileSync(0,'utf8'));\n{{CANDIDATE_CODE}}\nconst candidate=${name} as (...args:any[])=>unknown;process.stdout.write(JSON.stringify(candidate(...args)));`;
const pyHarness = (name:string) => `import json,sys\nargs=json.load(sys.stdin)\n{{CANDIDATE_CODE}}\nprint(json.dumps(${name}(*args),separators=(',',':')))\n`;
const twoSumHarnesses:Partial<Record<CodingLanguageKey,string>> = {
  c:`#include <stdio.h>\n#include <stdlib.h>\n{{CANDIDATE_CODE}}\nint main(void){int vals[100005],n=0,ch,sign=1,value=0,in=0;while((ch=getchar())!=EOF){if(ch=='-'){sign=-1;value=0;in=1;}else if(ch>='0'&&ch<='9'){value=value*10+(ch-'0');in=1;}else if(in){vals[n++]=sign*value;sign=1;value=0;in=0;}}if(in)vals[n++]=sign*value;if(n<3)return 2;int size=n-1,returnSize=0;int *answer=twoSum(vals,size,vals[n-1],&returnSize);if(!answer||returnSize<2)return 3;printf("[%d,%d]",answer[0],answer[1]);free(answer);return 0;}`,
  cpp:`#include <iostream>\n#include <string>\n#include <vector>\n#include <cctype>\nusing namespace std;\n{{CANDIDATE_CODE}}\nint main(){string s((istreambuf_iterator<char>(cin)),{});vector<int> v;for(size_t i=0;i<s.size();){if(s[i]=='-'||(s[i]>='0'&&s[i]<='9')){size_t j=i+(s[i]=='-');while(j<s.size()&&isdigit(static_cast<unsigned char>(s[j])))j++;v.push_back(stoi(s.substr(i,j-i)));i=j;}else i++;}if(v.size()<3)return 2;vector<int> nums(v.begin(),v.end()-1);Solution solution;vector<int> answer=solution.twoSum(nums,v.back());if(answer.size()<2)return 3;cout<<"["<<answer[0]<<","<<answer[1]<<"]";}`,
  java:`import java.io.*;import java.util.*;\n{{CANDIDATE_CODE}}\nclass Main{public static void main(String[]z)throws Exception{String s=new String(System.in.readAllBytes());java.util.regex.Matcher m=java.util.regex.Pattern.compile("-?\\\\d+").matcher(s);List<Integer> v=new ArrayList<>();while(m.find())v.add(Integer.parseInt(m.group()));if(v.size()<3)throw new IllegalArgumentException("Expected nums and target");int[] nums=new int[v.size()-1];for(int i=0;i<nums.length;i++)nums[i]=v.get(i);int[] answer=new Solution().twoSum(nums,v.get(v.size()-1));if(answer==null||answer.length<2)throw new IllegalStateException("twoSum must return two indices");System.out.print("["+answer[0]+","+answer[1]+"]");}}`,
};
const signatures: Record<string,[string,string,string]> = {
  "two-sum":["twoSum(nums, target)","twoSum(nums: number[], target: number): number[]","twoSum(nums: list[int], target: int) -> list[int]"],
  "best-time-to-buy-sell-stock":["maxProfit(prices)","maxProfit(prices: number[]): number","max_profit(prices: list[int]) -> int"],
  "contains-duplicate":["containsDuplicate(numbers)","containsDuplicate(numbers: number[]): boolean","contains_duplicate(numbers: list[int]) -> bool"],
  "valid-parentheses":["isValid(text)","isValid(text: string): boolean","is_valid(text: str) -> bool"],
  "maximum-subarray":["maxSubArray(numbers)","maxSubArray(numbers: number[]): number","max_sub_array(numbers: list[int]) -> int"],
  "binary-search":["search(numbers, target)","search(numbers: number[], target: number): number","search(numbers: list[int], target: int) -> int"],
  "reverse-linked-list":["reverseList(values)","reverseList(values: number[]): number[]","reverse_list(values: list[int]) -> list[int]"],
  "merge-two-sorted-lists":["mergeTwoLists(left, right)","mergeTwoLists(left: number[], right: number[]): number[]","merge_two_lists(left: list[int], right: list[int]) -> list[int]"],
  "longest-substring-without-repeating":["lengthOfLongestSubstring(text)","lengthOfLongestSubstring(text: string): number","length_of_longest_substring(text: str) -> int"],
  "three-sum":["threeSum(numbers)","threeSum(numbers: number[]): number[][]","three_sum(numbers: list[int]) -> list[list[int]]"],
  "product-except-self":["productExceptSelf(numbers)","productExceptSelf(numbers: number[]): number[]","product_except_self(numbers: list[int]) -> list[int]"],
  "container-with-most-water":["maxArea(heights)","maxArea(heights: number[]): number","max_area(heights: list[int]) -> int"],
  "search-rotated-sorted-array":["searchRotated(numbers, target)","searchRotated(numbers: number[], target: number): number","search_rotated(numbers: list[int], target: int) -> int"],
  "lowest-common-ancestor":["lowestCommonAncestor(levelOrder, p, q)","lowestCommonAncestor(levelOrder: Array<number | null>, p: number, q: number): number","lowest_common_ancestor(level_order: list[int | None], p: int, q: int) -> int"],
  "number-of-islands":["numIslands(grid)","numIslands(grid: string[][]): number","num_islands(grid: list[list[str]]) -> int"],
  "course-schedule":["canFinish(courseCount, prerequisites)","canFinish(courseCount: number, prerequisites: number[][]): boolean","can_finish(course_count: int, prerequisites: list[list[int]]) -> bool"],
  "coin-change":["coinChange(coins, amount)","coinChange(coins: number[], amount: number): number","coin_change(coins: list[int], amount: int) -> int"],
  "longest-increasing-subsequence":["lengthOfLIS(numbers)","lengthOfLIS(numbers: number[]): number","length_of_lis(numbers: list[int]) -> int"],
  "trapping-rain-water":["trap(heights)","trap(heights: number[]): number","trap(heights: list[int]) -> int"],
  "median-two-sorted-arrays":["findMedianSortedArrays(left, right)","findMedianSortedArrays(left: number[], right: number[]): number","find_median_sorted_arrays(left: list[int], right: list[int]) -> float"],
};
function startersFor(slug:string):Partial<Record<CodingLanguageKey,string>>{
  const names=signatures[slug];
  if(!names)return {};
  const [js,ts,py]=names;
  const starter:Partial<Record<CodingLanguageKey,string>>={
    javascript:`function ${js} {\n  // Implement the requested algorithm.\n}`,
    typescript:`function ${ts} {\n  // Implement the requested algorithm.\n}`,
    python:`def ${py}:\n    # Implement the requested algorithm.\n    pass`,
  };
  const name=js.match(/^([A-Za-z_]\w*)/)?.[1];
  if(name){
    const parameters=js.match(/\(([^)]*)\)/)?.[1].split(",").map((part)=>part.trim())||[];
    const c=generateNativeStarter(slug,"c",name,parameters);if(c)starter.c=c;
    const cpp=generateNativeStarter(slug,"cpp",name,parameters);const java=generateNativeStarter(slug,"java",name,parameters);
    if(cpp)starter.cpp=cpp;if(java)starter.java=java;
    for(const language of ["go","csharp","rust","php"] as const){const value=generateAdditionalStarter(slug,language,name,parameters);if(value)starter[language]=value;}
  }
  return starter;
}

function contractFor(declaration:string,language:"javascript"|"typescript"|"python",expected:unknown){
  const match=declaration.match(/^([A-Za-z_]\w*)\((.*)\)(?:\s*:\s*(.+)|\s*->\s*(.+))?$/);
  if(!match)return null;
  const parameters=(match[2]||"").split(",").map((part)=>part.trim()).filter(Boolean).map((part)=>part.split(":")[0].trim());
  const inferred=Array.isArray(expected)?(Array.isArray(expected[0])?"number[][]":"number[]"):typeof expected;
  return {name:match[1],parameters,returnType:match[3]||match[4]||(language==="javascript"?inferred:"unknown"),declaration};
}

function contractsFor(slug:string,expected:unknown){
  const declarations=signatures[slug];
  if(!declarations)return {};
  const [javascript,typescript,python]=declarations;
  const contracts:NonNullable<PracticeProblem["functionContracts"]>={
    javascript:contractFor(javascript,"javascript",expected)||undefined,
    typescript:contractFor(typescript,"typescript",expected)||undefined,
    python:contractFor(python,"python",expected)||undefined,
  };
  const spec=getPracticeRunnerContract(slug);
  if(spec){
    const name=(javascript||"").match(/^([A-Za-z_]\w*)/)?.[1]||"";
    const parameterNames=(javascript||"").match(/\(([^)]*)\)/)?.[1].split(",").map((part)=>part.trim())||[];
    const cppTypes:Record<string,string>={int:"int",double:"double",bool:"bool",string:"string","int[]":"vector<int>","nullableInt[]":"vector<int>","int[][]":"vector<vector<int>>","string[][]":"vector<vector<string>>"};
    const javaTypes:Record<string,string>={int:"int",double:"double",bool:"boolean",string:"String","int[]":"int[]","nullableInt[]":"Integer[]","int[][]":"int[][]","string[][]":"String[][]"};
    const goTypes:Record<string,string>={int:"int",double:"float64",bool:"bool",string:"string","int[]":"[]int","nullableInt[]":"[]*int","int[][]":"[][]int","string[][]":"[][]string"};
    const csharpTypes:Record<string,string>={int:"int",double:"double",bool:"bool",string:"string","int[]":"int[]","nullableInt[]":"int?[]","int[][]":"int[][]","string[][]":"string[][]"};
    const rustTypes:Record<string,string>={int:"i64",double:"f64",bool:"bool",string:"String","int[]":"Vec<i64>","nullableInt[]":"Vec<Option<i64>>","int[][]":"Vec<Vec<i64>>","string[][]":"Vec<Vec<String>>"};
    const cTypes:Record<string,string>={int:"int",double:"double",bool:"int",string:"char*","int[]":"int*","nullableInt[]":"int*","int[][]":"int**","string[][]":"char***"};
    const cppReturn=cppTypes[spec.result],javaReturn=javaTypes[spec.result];
    const args=(types:typeof spec.params,map:Record<string,string>,byReference=false)=>types.map((type,index)=>`${map[type]}${byReference&&type.endsWith("[]")?"&":""} ${parameterNames[index]||`arg${index}`}`).join(", ");
    contracts.cpp={name,parameters:parameterNames,returnType:cppReturn,declaration:`${cppReturn} ${name}(${args(spec.params,cppTypes,true)})`};
    contracts.java={name,parameters:parameterNames,returnType:javaReturn,declaration:`${javaReturn} ${name}(${args(spec.params,javaTypes)})`};
    const goName=name[0].toUpperCase()+name.slice(1),rustName=name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase(),csName=goName;
    contracts.go={name:goName,parameters:parameterNames,returnType:goTypes[spec.result],declaration:`func ${goName}(${args(spec.params,goTypes)}) ${goTypes[spec.result]}`};
    contracts.csharp={name:csName,parameters:parameterNames,returnType:csharpTypes[spec.result],declaration:`${csharpTypes[spec.result]} ${csName}(${args(spec.params,csharpTypes)})`};
    contracts.rust={name:rustName,parameters:parameterNames,returnType:rustTypes[spec.result],declaration:`fn ${rustName}(${args(spec.params,rustTypes)}) -> ${rustTypes[spec.result]}`};
    contracts.php={name,parameters:parameterNames,returnType:spec.result,declaration:`function ${name}(${parameterNames.map((x)=>`$${x}`).join(", ")})`};
    const cParams=spec.params.flatMap((type,index)=>{const n=parameterNames[index]||`arg${index}`;if(type==="int[]"||type==="nullableInt[]")return[`int* ${n}`,`int ${n}Size`];if(type==="int[][]")return[`int** ${n}`,`int ${n}Rows`,`int* ${n}ColumnSizes`];if(type==="string[][]")return[`char*** ${n}`,`int ${n}Rows`,`int* ${n}ColumnSizes`];return[`${cTypes[type]} ${n}`];});
    const cReturn=spec.result==="bool"?"int":cTypes[spec.result];if(spec.result==="int[]")cParams.push("int* returnSize");if(spec.result==="int[][]")cParams.push("int* returnSize","int** returnColumnSizes");
    contracts.c={name,parameters:parameterNames,returnType:cReturn,declaration:`${cReturn} ${name}(${cParams.join(", ")})`};
  }
  return contracts;
}
const asCases=(cases:CaseDef[])=>cases.map(({args,output})=>({input:JSON.stringify(args),expectedOutput:JSON.stringify(output)}));

export const CODING_PRACTICE_PROBLEMS: PracticeProblem[] = defs.map((definition)=>{
  const starterCode=startersFor(definition.slug);
  const functionContracts=contractsFor(definition.slug,definition.public[0]?.output);
  const harnesses:Partial<Record<CodingLanguageKey,string>>={};
  for(const key of Object.keys(starterCode) as CodingLanguageKey[]){
    if(key==="javascript"&&functionContracts.javascript)harnesses.javascript=jsHarness(functionContracts.javascript.name);
    else if(key==="typescript"&&functionContracts.typescript)harnesses.typescript=tsHarness(functionContracts.typescript.name);
    else if(key==="python"&&functionContracts.python)harnesses.python=pyHarness(functionContracts.python.name);
    else if(key==="c"&&functionContracts.c){const harness=generateCPracticeHarness(definition.slug,functionContracts.c.name);if(harness)harnesses.c=harness;}
    else if(key==="cpp"&&functionContracts.cpp){const harness=generateNativeHarness(definition.slug,"cpp",functionContracts.cpp.name);if(harness)harnesses.cpp=harness;}
    else if(key==="java"&&functionContracts.java){const harness=generateNativeHarness(definition.slug,"java",functionContracts.java.name);if(harness)harnesses.java=harness;}
    else if((key==="go"||key==="csharp"||key==="rust"||key==="php")&&functionContracts[key]){const harness=generateAdditionalHarness(definition.slug,key,functionContracts[key]!.name);if(harness)harnesses[key]=harness;}
    else if(definition.slug==="two-sum"&&twoSumHarnesses[key])harnesses[key]=twoSumHarnesses[key];
  }
  return {...definition,functionContracts,publicTests:asCases(definition.public),hiddenTests:asCases(definition.hidden),starterCode,harnesses};
});

export function getPracticeProblem(slug:string){return CODING_PRACTICE_PROBLEMS.find((problem)=>problem.slug===slug)||null;}
export function publicPracticeProblem(problem:PracticeProblem):import("./types").PublicPracticeProblem {
  const source = problem && typeof problem === "object" ? problem : {} as PracticeProblem;
  const sourceHarnesses = source.harnesses && typeof source.harnesses === "object" ? source.harnesses : {};
  const sourceStarters = source.starterCode && typeof source.starterCode === "object" ? source.starterCode : {};
  const availableLanguages = (Object.keys(sourceHarnesses) as CodingLanguageKey[]).filter((key) => {
    const harness = sourceHarnesses[key];
    return typeof sourceStarters[key] === "string" && typeof harness === "string" && harness.split("{{CANDIDATE_CODE}}").length === 2;
  });
  const starterCode = Object.fromEntries(availableLanguages.map((key) => [key, sourceStarters[key]])) as PracticeProblem["starterCode"];
  const { hiddenTests: _hidden, harnesses: _harnesses, ...candidate } = source;
  void _hidden; void _harnesses;
  return { ...candidate, starterCode, availableLanguages };
}
export function difficultyForPackage(pkg:PracticePackage):PracticeDifficulty[]{switch(pkg){case"0-10":return["Easy","Medium"];case"10-20":return["Easy","Medium","Hard"];case"20-30":return["Medium","Hard"];case"30-40":return["Medium","Hard","Advanced"];case"40-50":return["Hard","Advanced"];}}

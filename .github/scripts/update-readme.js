const fs = require('fs');
const path = require('path');

const prBody = process.env.PR_BODY || "";
console.log("PR Body to parse:\n", prBody);

const numMatch = prBody.match(/-\s+\*\*Exercise Number\*\*:\s*([^\r\n]+)/i);
const dirMatch = prBody.match(/-\s+\*\*Exercise Directory\*\*:\s*([^\r\n]+)/i);
const chapterMatch = prBody.match(/-\s+\*\*Chapter\*\*:\s*([^\r\n]+)/i);
const descMatch = prBody.match(/-\s+\*\*Description\*\*:\s*([^\r\n]+)/i);

const exerciseNum = numMatch ? numMatch[1].trim() : "";
const exerciseDir = dirMatch ? dirMatch[1].trim() : "";
const chapter = chapterMatch ? chapterMatch[1].trim() : "";
const description = descMatch ? descMatch[1].trim() : "";

if (!exerciseNum || !exerciseDir || !chapter) {
  console.log("Missing exercise metadata (Number, Directory, or Chapter) in PR body. Skipping README update and release.");
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, "should_release=false\n");
  }
  process.exit(0);
}

console.log(`Extracted metadata:
- Exercise Number: ${exerciseNum}
- Exercise Directory: ${exerciseDir}
- Chapter: ${chapter}
- Description: ${description}`);

// Write outputs for subsequent workflow steps
if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, "should_release=true\n");
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `exercise_num=${exerciseNum}\n`);
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `exercise_dir=${exerciseDir}\n`);
}

const readmePath = 'README.md';
let readmeContent = '';
if (fs.existsSync(readmePath)) {
  readmeContent = fs.readFileSync(readmePath, 'utf8');
}

const lines = readmeContent.split(/\r?\n/);
let preamble = [];
let chapters = [];
let currentChapter = null;

for (const line of lines) {
  if (line.startsWith('## ')) {
    if (currentChapter) {
      chapters.push(currentChapter);
    }
    currentChapter = { title: line.trim(), lines: [] };
  } else if (currentChapter) {
    currentChapter.lines.push(line);
  } else {
    preamble.push(line);
  }
}
if (currentChapter) {
  chapters.push(currentChapter);
}

// Clean up preamble
preamble = preamble.map(l => l.trim());
while (preamble.length > 0 && preamble[preamble.length - 1] === "") {
  preamble.pop();
}
if (preamble.length === 0 || (preamble.length === 1 && preamble[0] === "")) {
  preamble = [
    "# Kubernetes MOOC Submissions",
    "",
    "My submissions for the DevOps with Kubernetes course."
  ];
}

const targetChapterTitle = `## ${chapter}`;
let chapterObj = chapters.find(c => c.title.toLowerCase() === targetChapterTitle.toLowerCase());
if (!chapterObj) {
  chapterObj = { title: targetChapterTitle, lines: [] };
  chapters.push(chapterObj);
}

// Filter out existing entry for this exercise to prevent duplication
chapterObj.lines = chapterObj.lines.filter(line => {
  const trimmed = line.trim();
  const pattern = new RegExp(`^[-*]\\s+\\[${exerciseNum.replace('.', '\\.')}\\]`);
  return !pattern.test(trimmed);
});

// Construct the new link line
const repo = process.env.GITHUB_REPOSITORY || "ShuttingDownExe/Mooc-Kubernetes-Submissions";
const linkUrl = `https://github.com/${repo}/tree/${exerciseNum}/${exerciseDir}`;
const newLine = `- [${exerciseNum}](${linkUrl})${description ? ` - ${description}` : ''}`;
chapterObj.lines.push(newLine);

// Clean up chapter lines
chapterObj.lines = chapterObj.lines
  .map(line => line.trim())
  .filter(line => line.length > 0);

// Helper function to sort exercises numerically
function getExerciseValue(line) {
  const match = line.match(/^[-*]\s+\[([^\]]+)\]/);
  if (!match) return 0;
  const val = parseFloat(match[1]);
  return isNaN(val) ? 0 : val;
}

chapterObj.lines.sort((a, b) => {
  const valA = getExerciseValue(a);
  const valB = getExerciseValue(b);
  if (valA !== valB) {
    return valA - valB;
  }
  return a.localeCompare(b);
});

// Sort chapters numerically if possible
function getChapterValue(title) {
  const match = title.match(/(\d+)/);
  if (!match) return 999;
  return parseInt(match[1], 10);
}

chapters.sort((a, b) => {
  const valA = getChapterValue(a.title);
  const valB = getChapterValue(b.title);
  if (valA !== valB) {
    return valA - valB;
  }
  return a.title.localeCompare(b.title);
});

// Reconstruct README
let newContent = preamble.join('\n').trim();
if (newContent) {
  newContent += '\n\n';
}

const chapterStrings = chapters.map(c => {
  return `${c.title}\n${c.lines.join('\n')}`;
});

newContent += chapterStrings.join('\n\n') + '\n';

fs.writeFileSync(readmePath, newContent, 'utf8');
console.log(`Successfully updated ${readmePath} with exercise ${exerciseNum}`);

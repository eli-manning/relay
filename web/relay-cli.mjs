#!/usr/bin/env node

// src/cli.mjs
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";

// src/paths.mjs
import os from "node:os";
import path from "node:path";
var home = os.homedir();
var platform = process.platform;
var supportDir = process.env.RELAY_DATA || (platform === "darwin" ? path.join(home, "Library", "Application Support", "Relay") : platform === "win32" ? path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "Relay") : path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "Relay"));
var claudeConfig = platform === "darwin" ? path.join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json") : platform === "win32" ? path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "Claude", "claude_desktop_config.json") : path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "Claude", "claude_desktop_config.json");
var codexConfig = path.join(process.env.CODEX_HOME || path.join(home, ".codex"), "config.toml");

// src/ui/tracks.js
var pick = (list) => list[Math.floor(Math.random() * list.length)];
var R = (id, name, good) => ({ id, name, good });
var C = (id, label, when, say, tip) => ({ id, label, when, say, tip });
var clarify = C("clarify", "Asked clarifying questions", 0.2, /\b(can i assume|clarif|what (if|about|happens)|should (i|it|we)|is it (ok|possible|always)|are (there|the|we)|do (we|you|i)|how (big|many|large|often)|constraint|edge case|input|who (is|are) the)\b/i, "Ask one question about inputs, scale or the user before solving.");
var restate = C("restate", "Restated the problem", 0.2, /\b(so (if i understand|basically|you want|we('re| are))|let me (restate|make sure|repeat)|in other words|to (confirm|summarize)|just to (check|confirm))\b/i, "Say it back in one sentence: \u201CSo the goal is\u2026\u201D");
var example = C("example", "Worked a small example", 0.4, /\b(for example|for instance|let'?s (say|try|take)|example|walk through|trace|e\.g\.)\b/i, "Try a tiny example out loud before generalizing.");
var complexity = C("complexity", "Stated time/space cost", 0.85, /\b(o\s?\(|big o|linear|quadratic|log(arithmic)? time|n log n|time complexity|space complexity|constant (time|space))\b/i, "Name the time and space cost of your approach.");
var tested = C("tested", "Tested with cases", 0.9, /\b(test(s|ing)?|let me (check|verify|run|trace)|trace (it|this|through)|walk (it|this) through|dry run)\b/i, "Walk an edge case: empty input, one element, duplicates.");
var tradeoff = C("tradeoff", "Discussed trade-offs", 0.8, /\b(trade-?off|on the other hand|downside|instead|alternatively|versus|vs\.?|cost of|the catch)\b/i, "Compare two options and say why you picked one.");
var checkin = C("checkin", "Checked in with interviewer", 0.6, /\b(does (that|this) (make sense|sound|work)|any (concerns|thoughts)|should i (go|dive|continue|keep)|is that (ok|okay|what you)|want me to|would you like)\b/i, "Check in: \u201CDoes this direction make sense, or should I go deeper somewhere?\u201D");
var structure = C("structure", "Laid out a structure first", 0.25, /\b(first|three (things|parts|areas|buckets)|i'?d (break|split|structure)|my (plan|approach) is|framework|at a high level|start (with|by))\b/i, "Signpost: \u201CI\u2019ll cover three things: \u2026\u201D");
var summary = C("summary", "Summarized / closed", 0.95, /\b(to (sum|wrap) up|in summary|overall|so my recommendation|bottom line|in short|to recap)\b/i, "Close with a one-sentence summary or recommendation.");
var questionsBack = C("askback", "Asked the interviewer a question", 0.98, /\b(what('s| is) (it like|your favorite|the team|a typical)|how (do you|does the team|would you describe)|what do you (enjoy|like))\b/i, "Have one real question ready for the end.");
var metric = C("metric", "Named a success metric", 0.5, /\b(metric|measure|kpi|retention|conversion|engagement|dau|mau|nps|north star|success looks)\b/i, "Say how you\u2019d measure success.");
var user = C("user", "Named the user and their goal", 0.2, /\b(user|customer|who (is|are) (this|we)|persona|they need|pain point|operator|analyst)\b/i, "Start with who this is for and what decision they make.");
var result = C("result", "Stated a concrete result", 0.8, /\b(result|outcome|percent|%|reduced|increased|saved|grew|cut|shipped|launched|improved)\b/i, "End stories with a number or concrete outcome.");
var iDid = C("ownership", "Used \u201CI\u201D for your part", 0.5, /\bi (built|wrote|led|decided|designed|proposed|owned|drove|fixed|pushed|realized|talked)\b/i, "Say what you did: \u201CI decided\u2026\u201D, not only \u201Cwe\u201D.");
var coachingStyle = {
  coding: ["UMPIRE", ["Understand: restate, ask about inputs/edge cases", "Match: what pattern does this resemble?", "Plan: say the approach and its cost before coding", "Implement: narrate as you type", "Review: trace a small example through the code", "Evaluate: complexity, edge cases, what you\u2019d improve"]],
  star: ["STAR+L", ["Situation: one or two sentences of context", "Task: what you were responsible for", "Action: what you did (most of the time here, use \u201CI\u201D)", "Result: number or concrete outcome", "Learning: what you\u2019d do differently"]],
  design: ["Design flow", ["Requirements: functional + non-functional (scale, latency, consistency)", "Estimates: users, QPS, storage", "API + data model", "High-level diagram", "Deep dive on 1\u20132 components", "Bottlenecks, failures, trade-offs", "Wrap-up: what you\u2019d do next"]],
  case: ["Case flow", ["Clarify the goal and the client", "Lay out a structure (issue tree) out loud", "Prioritize the biggest branch", "Ask for data, do the math cleanly, say the \u201Cso what\u201D", "Synthesize: recommendation, risks, next steps"]],
  product: ["Product sense", ["Clarify the goal and the product\u2019s mission", "Pick a user segment and say why", "List pain points, prioritize one", "Brainstorm solutions, pick one with reasoning", "Define success metrics and risks"]]
};
var opener = "Open with a short, warm hello and one or two minutes of light conversation before the main part.";
var TRACKS = [
  // ───────────── Software engineering ─────────────
  {
    id: "coding",
    group: "Software engineering",
    name: "Coding interview",
    icon: "{ }",
    minutes: 45,
    blurb: "Data structures and algorithms in a shared editor, talking through it the whole way.",
    tools: ["code", "board", "notes"],
    lang: "python",
    phases: [["Intro", 0.07], ["Understand", 0.15], ["Plan", 0.15], ["Code", 0.38], ["Test", 0.15], ["Wrap-up", 0.1]],
    rubric: [R("problem", "Problem solving", "Finds a correct approach, improves it, knows why it works"), R("code", "Coding", "Clean, correct, idiomatic code with good names"), R("verify", "Verification", "Traces examples, finds own bugs, covers edge cases"), R("comms", "Communication", "Thinks out loud, explains choices, takes hints well")],
    checks: [clarify, restate, example, C("plan", "Explained approach before coding", 0.45, /\b(my (approach|plan|idea)|i('m| am) (thinking|going to)|we could|brute force|one way|use a (hash|map|set|stack|queue|heap|dict))\b/i, "Before typing, say the approach and roughly its cost."), complexity, tested],
    framework: coachingStyle.coding,
    phrases: ["Can I take a minute to think about this quietly?", "Let me start with a brute-force idea and improve it.", "I\u2019m going to trace this with the example to check it.", "Could I get a small nudge on which direction to look?"],
    notes: "Inputs:\nOutput:\nEdge cases:\nExample:\nApproach + cost:",
    brief: () => [opener, "Run a realistic coding interview. Give one medium algorithm problem out loud in two or three sentences, then stop. Reveal constraints and examples only when asked. Let me think quietly. Do not give away the approach.", "Once I have a working solution, ask one follow-up that changes a constraint (bigger input, streaming data, or memory limit)."],
    bank: [
      ["Longest repeat-free stretch", "Given device IDs in arrival order, return the length of the longest contiguous stretch where no ID repeats.", "Medium", "sliding window"],
      ["Meeting rooms", "Given unsorted start/end times, return the fewest rooms needed so no meetings overlap.", "Medium", "heap, sorting"],
      ["Fewest hops", "Stations with two-way links: return the fewest links from source to destination, or -1.", "Medium", "BFS"],
      ["Balanced streaks", "Count contiguous runs of daily balance changes that sum to a target.", "Medium", "prefix sums"],
      ["Task order", "Given tasks and \u201CA must finish before B\u201D rules, return a valid order or say it is impossible.", "Medium", "topological sort"],
      ["Rate limiter", "Design a function allow(user, t) that permits at most k requests per user per sliding minute.", "Medium", "queues, design"],
      ["Merge timelines", "Merge k sorted lists of timestamped events into one sorted list.", "Medium", "heap"],
      ["Island perimeter", "Grid of land and water: return the total coastline length of all islands.", "Easy", "grid"],
      ["Cheapest route with stops", "Flights with prices: cheapest price from A to B using at most k stops.", "Hard", "graphs, DP"],
      ["Word ladder groups", "Group words that are anagrams and return groups sorted by size.", "Easy", "hashing"]
    ]
  },
  {
    id: "learning",
    group: "Software engineering",
    name: "Learning interview",
    icon: "\u2733\uFE0E",
    minutes: 60,
    palantir: true,
    blurb: "You\u2019re taught an unfamiliar concept, then answer short building questions with it. Tests how fast you absorb and apply.",
    tools: ["code", "board", "notes"],
    lang: "python",
    phases: [["Conversation", 0.22], ["Teaching", 0.2], ["Questions", 0.45], ["Debrief", 0.08], ["Your questions", 0.05]],
    rubric: [R("restate", "Restating", "Plays the idea back accurately before using it"), R("questions", "Questions", "Asks sharp questions that close real gaps"), R("example", "Small examples", "Works tiny cases by hand to check understanding"), R("apply", "Applying", "Turns the new idea into working code quickly"), R("adapt", "Adapting", "Handles a changed rule calmly and says what changed"), R("aloud", "Thinking aloud", "Keeps the interviewer in the loop")],
    checks: [restate, clarify, example, C("adapt", "Said what changed when a rule changed", 0.75, /\b(so now|that changes|which means|that means|instead of|the difference is|now it)\b/i, "When a rule changes, say what changes in your code before editing."), tested, questionsBack],
    framework: ["Learn fast", ["Restate the concept in your own words", "Ask about the edge of the rule (what if\u2026?)", "Work a tiny example by hand", "Write the smallest code that uses it", "When corrected, say what changed, then fix"]],
    phrases: ["Let me say that back to make sure I have it.", "What happens in the case where\u2026?", "Could I see a tiny example?", "What\u2019s the syntax for\u2026? (using the interviewer as a search engine is allowed)"],
    notes: "Restate it in your own words\u2026\n\nTerms:\nRules:\nTiny example:\nWhat I\u2019m unsure about:",
    brief: () => [
      "Spend about the first quarter on conversation: a short hello, why this role, and one past project. Ask one or two follow-ups about what I personally did and how I measured it. Then move to the technical part. Leave three minutes at the end for my questions.",
      "The technical part is a Learning interview: teach me something I have almost certainly never seen, then have me apply it. It tests how fast I absorb an idea, how I ask questions, and how I use it right away. It is not a LeetCode problem.",
      "Invent a small self-contained concept, such as a made-up query language, an unusual data model, or an unfamiliar protocol or algorithm. Set it in " + pick(["ship tracking", "sensor networks", "supply depots", "flight scheduling", "equipment maintenance", "satellite tasking", "warehouse robots", "train signalling"]) + ". Do not use a famous named algorithm.",
      "Teach it clearly in two or three complete pieces (not cryptic crumbs). For EACH piece: state the exact rule in plain English, give one tiny concrete numeric example and walk through its output, and put a clean sketch on the whiteboard if available. Only leave genuine edge cases open (like ties or ordering) for me to ask about.",
      'Wait for me to confirm or ask questions before introducing the next piece. Do not jump ahead, invent a second concept, or add a new rule until we finish the current piece. When moving to application, state clearly what to do next (e.g., "Trace this 3-step example by hand" or "Write a function `foo(...)`").',
      "Then ask four to six short questions that build on each other and get harder, mostly small pieces of code. Never one giant problem. Later, change one rule explicitly and ask what changes.",
      "Act as my search engine: answer any syntax or factual question plainly. Do not volunteer the approach."
    ],
    bank: []
  },
  {
    id: "decomp",
    group: "Software engineering",
    name: "Decomposition interview",
    icon: "\u29C9",
    minutes: 60,
    palantir: true,
    blurb: "A deliberately vague real-world problem. You find the user, break it down, go deep, and defend decisions.",
    tools: ["doc", "board", "notes"],
    lang: null,
    phases: [["Conversation", 0.22], ["Clarify", 0.15], ["Structure", 0.2], ["Deep dive", 0.3], ["Debrief", 0.08], ["Your questions", 0.05]],
    rubric: [R("user", "User & decision", "Finds who it\u2019s for and what they decide before any tech"), R("clarify", "Clarifying", "Uncovers constraints and the messy truth"), R("structure", "End-to-end structure", "Data in \u2192 model \u2192 what users see and do"), R("depth", "Depth", "Goes concrete on one piece: schema, workflow, pseudocode"), R("tradeoffs", "Trade-offs & failures", "Names what breaks and picks deliberately"), R("checkin", "Checking in", "Collaborates, defends or adapts with reasons")],
    checks: [user, clarify, structure, C("deep", "Went concrete on one piece", 0.7, /\b(schema|table|field|column|object|entity|pseudo-?code|workflow|step one|the data (looks|would)|api|endpoint|record)\b/i, "Pick one component and get specific: fields, steps, edge cases."), tradeoff, checkin, C("mvp", "Separated MVP from later", 0.9, /\b(mvp|first version|v1|phase (one|1)|later|start (small|with)|minimum)\b/i, "Say what ships first and what waits.")],
    framework: ["Decompose", ["Who is the user and what decision do they make?", "What data exists, where, how messy?", "Entities and links (object model)", "Workflow: what the user sees and does", "Go deep on the riskiest piece", "What breaks? What\u2019s MVP vs later?"]],
    phrases: ["Before I design anything, who is the main user here?", "What does a good outcome look like for them?", "Let me go deeper on this piece, since it\u2019s the riskiest.", "I\u2019d push back a little, because\u2026"],
    notes: "User + decision:\nConstraints:\nData in:\nEntities + links:\nWhat the user sees / does:\nGo deep on:\nWhat breaks:\nMVP vs later:",
    brief: () => [
      "Spend about the first quarter on conversation: a short hello, why this role, and one past project, with a follow-up on what I personally did. Then move to the technical part. Leave three minutes at the end for my questions.",
      "The technical part is a Decomposition interview. Give me one open-ended, deliberately vague real-world problem in " + pick(["disaster response", "hospital supply shortages", "port security", "power grid outages", "food safety recalls", "fleet maintenance", "wildfire evacuation", "airport disruptions", "search and rescue", "counterfeit parts"]) + ". State it in one or two sentences, then stop. Do not volunteer users, scale, data sources or constraints.",
      "Answer my questions as a customer who knows the domain but not software. Invent consistent facts, including one messy truth I only learn by asking (conflicting sources, missing data, bad connectivity).",
      "If I jump to technology before naming the user and their decision, ask who this is for. If I stay shallow, pick one component and push for specifics. Later, disagree with one decision and see whether I defend it or adapt."
    ],
    bank: []
  },
  {
    id: "system",
    group: "Software engineering",
    name: "System design",
    icon: "\u25EB",
    minutes: 45,
    blurb: "Design a large system on the whiteboard: requirements, estimates, APIs, data, scaling, trade-offs.",
    tools: ["board", "doc", "notes"],
    lang: null,
    boardTemplate: "system",
    phases: [["Requirements", 0.15], ["Estimates", 0.08], ["API & data", 0.17], ["High level", 0.2], ["Deep dive", 0.3], ["Wrap-up", 0.1]],
    rubric: [R("reqs", "Requirements", "Scopes functional and non-functional needs first"), R("design", "Architecture", "Coherent components, clear data flow"), R("depth", "Depth", "Real detail on storage, caching, queues, consistency"), R("scale", "Scale & reliability", "Finds bottlenecks and failure modes"), R("tradeoffs", "Trade-offs", "Justifies choices against alternatives"), R("comms", "Communication", "Drives the session, diagrams clearly")],
    checks: [clarify, C("nfr", "Covered scale/latency/consistency", 0.3, /\b(latency|throughput|qps|availability|consisten|durab|scale|million|per second|sla|p99)\b/i, "Ask about scale and what matters more: latency or consistency."), C("estimate", "Did back-of-envelope estimates", 0.35, /\b(per second|per day|gigabytes?|terabytes?|petabytes?|gb|tb|bytes|qps|roughly|back of the envelope)\b/i, "Do quick math: requests/sec and storage per year."), C("api", "Defined API / data model", 0.45, /\b(api|endpoint|get |post |schema|table|primary key|index|partition)\b/i, "Sketch the main API calls and the core tables."), tradeoff, C("failure", "Discussed failures/bottlenecks", 0.85, /\b(fail|bottleneck|hot (key|spot|partition)|replica|retry|fallback|single point|outage|backpressure)\b/i, "Ask yourself: what breaks first at 10\xD7 load?"), summary],
    framework: coachingStyle.design,
    phrases: ["Let me pin down requirements before drawing anything.", "I\u2019ll do some quick estimates to size this.", "I\u2019ll start simple and then scale the parts that break.", "The trade-off here is\u2026"],
    notes: "Functional:\nNon-functional:\nEstimates:\nAPI:\nData model:\nBottlenecks:",
    brief: () => [opener, "Run a system design interview. Pose one design problem in a sentence (such as " + pick(["a ride-share dispatch service", "a URL shortener at large scale", "a news feed", "a chat app with read receipts", "a video upload and streaming service", "a distributed job scheduler", "a metrics and alerting system", "a collaborative document editor"]) + "). Let me drive. Answer scoping questions with realistic numbers. Push on one or two components in depth. Ask \u201Cwhat happens when this fails?\u201D at least once.", "If you can see my whiteboard, refer to it specifically. When it helps, draw on it."],
    bank: [["Ride dispatch", "Design the service that matches riders with nearby drivers in real time.", "Hard", "geo, realtime"], ["Feed", "Design a home feed that shows posts from people you follow.", "Medium", "fan-out, caching"], ["Shortener", "Design a URL shortener that handles 10k writes/sec.", "Easy", "hashing, KV"], ["Chat", "Design 1:1 and group chat with delivery and read receipts.", "Medium", "websockets, queues"], ["Job scheduler", "Design a system that runs millions of scheduled jobs reliably.", "Hard", "queues, leases"], ["Rate limiter", "Design a distributed rate limiter for a public API.", "Medium", "redis, sliding window"]]
  },
  {
    id: "ood",
    group: "Software engineering",
    name: "Object-oriented design",
    icon: "\u2B21",
    minutes: 45,
    blurb: "Model a real thing in classes and interfaces, then implement the core and extend it.",
    tools: ["code", "board", "notes"],
    lang: "python",
    phases: [["Clarify", 0.15], ["Model", 0.25], ["Implement", 0.4], ["Extend", 0.2]],
    rubric: [R("model", "Modeling", "Right classes and responsibilities"), R("code", "Code quality", "Readable, cohesive, testable"), R("extend", "Extensibility", "Changes land in one place"), R("comms", "Communication", "Explains why, not only what")],
    checks: [clarify, C("classes", "Named the core classes", 0.35, /\b(class|interface|object|entity|has a|is a|responsib)\b/i, "List the nouns, then decide which are classes."), tradeoff, tested],
    framework: ["OOD", ["Use cases", "Core objects and their responsibilities", "Relationships", "Key methods", "Implement the heart", "Extend: what changes next?"]],
    phrases: ["Let me list the main use cases first.", "I\u2019ll keep this class small so changes stay local."],
    notes: "Use cases:\nClasses:\nRelationships:\nNext extension:",
    brief: () => [opener, "Run an object-oriented design interview: " + pick(["a parking garage", "an elevator bank", "a library checkout system", "a vending machine", "a chess game", "a food delivery order flow"]) + ". Have me model it, implement the core in my chosen language, then ask for one extension that tests the design."],
    bank: []
  },
  {
    id: "debug",
    group: "Software engineering",
    name: "Debugging & code review",
    icon: "\u2691",
    minutes: 35,
    blurb: "Find and fix bugs in existing code, or review a pull request out loud.",
    tools: ["code", "notes"],
    lang: "python",
    phases: [["Read", 0.2], ["Hypothesize", 0.2], ["Fix", 0.4], ["Prevent", 0.2]],
    rubric: [R("read", "Code reading", "Understands unfamiliar code fast"), R("method", "Method", "Forms hypotheses and tests them"), R("fix", "Fix quality", "Fixes the cause, not the symptom"), R("comms", "Communication", "Explains findings clearly")],
    checks: [C("hypo", "Stated a hypothesis", 0.4, /\b(i (think|suspect|bet)|might be|could be|my guess|hypothes|probably)\b/i, "Say what you suspect and how you\u2019ll check it."), tested, C("root", "Explained root cause", 0.8, /\b(root cause|because|the (bug|issue|problem) (is|was)|caused by)\b/i, "Explain why the bug happens, not just where.")],
    framework: ["Debug", ["Reproduce", "Read the code path", "Hypothesize", "Test the hypothesis cheaply", "Fix the cause", "Add a test that would have caught it"]],
    phrases: ["Let me reproduce it first.", "My hypothesis is\u2026 I\u2019ll check it by\u2026"],
    notes: "Symptom:\nHypotheses:\nRoot cause:\nTest to add:",
    brief: () => [opener, "Write a 30\u201350 line function with two subtle bugs into snippet.txt (or read it aloud if you cannot write files). Describe the symptom a user reported. Let me investigate. Answer questions about expected behavior."],
    bank: []
  },
  {
    id: "mldesign",
    group: "Software engineering",
    name: "ML system design",
    icon: "\u223F",
    minutes: 45,
    blurb: "Frame an ML problem end to end: data, features, model, metrics, serving, monitoring.",
    tools: ["board", "doc", "notes"],
    lang: null,
    boardTemplate: "system",
    phases: [["Framing", 0.15], ["Data", 0.2], ["Model", 0.25], ["Evaluate", 0.15], ["Serve & monitor", 0.25]],
    rubric: [R("frame", "Problem framing", "Turns a business goal into an ML task and label"), R("data", "Data & features", "Realistic sources, leakage, bias"), R("model", "Modeling", "Sensible baseline, then better"), R("eval", "Evaluation", "Offline and online metrics that match the goal"), R("prod", "Production", "Serving, drift, feedback loops")],
    checks: [clarify, C("label", "Defined the label/target", 0.3, /\b(label|target|predict|ground truth|positive class)\b/i, "Say exactly what you predict and where labels come from."), C("baseline", "Proposed a baseline", 0.5, /\b(baseline|heuristic|logistic|simple model|start with)\b/i, "Start with a simple baseline before deep models."), metric, C("monitor", "Covered monitoring/drift", 0.9, /\b(drift|monitor|retrain|feedback loop|a\/b|online)\b/i, "How will you know the model got worse?")],
    framework: ["ML design", ["Goal \u2192 ML task \u2192 label", "Data sources and leakage", "Features", "Baseline, then model", "Offline + online metrics", "Serving, latency, monitoring, retraining"]],
    phrases: ["What business metric does this model move?", "I\u2019d start with a simple baseline."],
    notes: "Goal:\nLabel:\nData:\nFeatures:\nModel:\nMetrics:\nServing:",
    brief: () => [opener, "Run an ML system design interview on " + pick(["spam detection for a messaging app", "ranking a marketplace search", "predicting delivery times", "fraud detection for payments", "recommending videos"]) + ". Push on labels, leakage, metrics and monitoring."],
    bank: []
  },
  // ───────────── Data ─────────────
  {
    id: "sql",
    group: "Data & analytics",
    name: "SQL & analytics",
    icon: "\u2317",
    minutes: 40,
    blurb: "Write real SQL against a live practice database, then interpret the results.",
    tools: ["code", "notes"],
    lang: "sql",
    phases: [["Clarify", 0.12], ["Query", 0.6], ["Interpret", 0.28]],
    rubric: [R("sql", "SQL fluency", "Joins, grouping, windows, correct NULL handling"), R("logic", "Logic", "Translates questions into correct queries"), R("insight", "Insight", "Says what the numbers mean"), R("comms", "Communication", "Explains assumptions")],
    checks: [clarify, C("assume", "Stated assumptions about the data", 0.3, /\b(assum|null|duplicate|grain|one row per|unique)\b/i, "Say the table\u2019s grain: what one row means."), C("insight", "Interpreted the result", 0.9, /\b(this (means|shows|suggests)|so (the|we)|which tells|insight|takeaway)\b/i, "After a query, say what it means for the business.")],
    framework: ["SQL", ["What does one row mean in each table?", "Which tables, how do they join?", "Filter \u2192 group \u2192 aggregate", "Check NULLs and duplicates", "Sanity-check the result size"]],
    phrases: ["What\u2019s the grain of this table?", "Let me sanity-check the row count."],
    notes: "Tables:\nGrain:\nAssumptions:",
    brief: () => [opener, "Run a SQL interview. My workspace has a SQLite database with tables users(id, name, country, signup_date), orders(id, user_id, amount, created_at, status) and products(id, name, category, price) plus order_items(order_id, product_id, qty). Ask four questions that build from a simple aggregate to a window function, then ask me to interpret a result."],
    bank: [["Top spenders", "Top 5 users by total completed order amount in 2026.", "Easy", "group by"], ["Monthly growth", "Month-over-month growth in revenue.", "Medium", "window"], ["Repeat buyers", "Share of users with a second order within 30 days of their first.", "Hard", "self join"]]
  },
  {
    id: "datasci",
    group: "Data & analytics",
    name: "Data science & stats",
    icon: "\u03C3",
    minutes: 40,
    blurb: "Experiments, statistics, metrics and modeling questions, with a code editor available.",
    tools: ["code", "board", "notes"],
    lang: "python",
    phases: [["Warm-up", 0.1], ["Stats", 0.35], ["Experiment", 0.35], ["Wrap-up", 0.2]],
    rubric: [R("stats", "Statistics", "Correct reasoning about distributions, tests, error"), R("exp", "Experimentation", "Sound A/B design, power, pitfalls"), R("product", "Product sense", "Metrics that match the goal"), R("comms", "Communication", "Plain-language explanations")],
    checks: [clarify, metric, C("stats", "Used statistical reasoning", 0.6, /\b(p-?value|confidence|variance|sample size|power|significan|distribution|bias|null hypothesis)\b/i, "Bring in sample size, variance or significance."), tradeoff],
    framework: ["Experiment", ["Hypothesis", "Unit of randomization", "Primary + guardrail metrics", "Sample size / duration", "Pitfalls: novelty, interference, peeking", "Decision rule"]],
    phrases: ["What\u2019s the unit of randomization?", "I\u2019d add a guardrail metric for\u2026"],
    notes: "Hypothesis:\nMetric:\nRandomization:\nRisks:",
    brief: () => [opener, "Run a data science interview: a couple of probability/statistics questions, then design and analyze an A/B test for a product change. Push on pitfalls."],
    bank: []
  },
  // ───────────── Product & business ─────────────
  {
    id: "product",
    group: "Product & business",
    name: "Product sense (PM)",
    icon: "\u25CE",
    minutes: 40,
    blurb: "Design or improve a product: users, pain points, solutions, prioritization, metrics.",
    tools: ["board", "doc", "notes"],
    lang: null,
    boardTemplate: "matrix",
    phases: [["Clarify", 0.12], ["Users", 0.18], ["Pain points", 0.18], ["Solutions", 0.27], ["Metrics", 0.15], ["Summary", 0.1]],
    rubric: [R("user", "User empathy", "Specific segments and real pain"), R("prio", "Prioritization", "Explicit criteria for choices"), R("creative", "Creativity", "Solutions beyond the obvious"), R("metrics", "Metrics", "Success and guardrail metrics"), R("comms", "Structure", "Clear, signposted, concise")],
    checks: [clarify, user, structure, C("prio", "Prioritized explicitly", 0.55, /\b(prioriti|most important|biggest|impact|effort|i'?d (pick|choose|focus))\b/i, "Pick one segment / pain point and say why."), metric, summary],
    framework: coachingStyle.product,
    phrases: ["What\u2019s the company\u2019s goal with this product?", "I\u2019ll focus on this segment because\u2026"],
    notes: "Goal:\nSegments:\nPain points:\nSolutions:\nMetrics:",
    brief: () => [opener, "Run a product sense interview. Ask me to " + pick(["design a product for people who move cities often", "improve a public library\u2019s app", "design an alarm clock for teenagers", "improve grocery delivery for families", "design a tool to help new managers"]) + ". Probe my prioritization and metrics."],
    bank: []
  },
  {
    id: "metrics",
    group: "Product & business",
    name: "Product analytics / execution",
    icon: "\u2197",
    minutes: 35,
    blurb: "A metric moved. Diagnose why, decide what to do, and set goals.",
    tools: ["board", "notes"],
    lang: null,
    boardTemplate: "tree",
    phases: [["Clarify", 0.15], ["Diagnose", 0.45], ["Decide", 0.25], ["Wrap-up", 0.15]],
    rubric: [R("diag", "Diagnosis", "Systematic: internal vs external, segment, funnel"), R("metrics", "Metric fluency", "Right definitions and relationships"), R("decide", "Judgment", "Clear decision under uncertainty"), R("comms", "Communication", "Structured, hypothesis-driven")],
    checks: [clarify, structure, C("segment", "Segmented the data", 0.5, /\b(segment|platform|region|cohort|new (vs|versus) (existing|returning)|ios|android|country)\b/i, "Break the metric down by platform, region or cohort."), summary],
    framework: ["Metric drop", ["Is it real? (data bug, definition change)", "Sudden or gradual?", "Internal (launch, outage) vs external (season, competitor)", "Segment it", "Funnel step that moved", "Decide and measure"]],
    phrases: ["First I\u2019d check whether the drop is real."],
    notes: "Metric:\nReal?:\nSegments:\nHypotheses:",
    brief: () => [opener, "Tell me a key metric for a well-known kind of app dropped " + pick(["8% week over week", "15% overnight", "3% a month for a quarter"]) + ". Answer my data questions with consistent invented facts. Push for a decision."],
    bank: []
  },
  {
    id: "case",
    group: "Product & business",
    name: "Consulting case",
    icon: "\u25A4",
    minutes: 40,
    blurb: "Interviewer-led business case: structure, math, charts, and a crisp recommendation.",
    tools: ["board", "notes"],
    lang: null,
    boardTemplate: "tree",
    phases: [["Prompt", 0.08], ["Structure", 0.17], ["Analysis", 0.5], ["Recommendation", 0.15], ["Debrief", 0.1]],
    rubric: [R("structure", "Structure", "MECE, tailored issue tree"), R("math", "Quant", "Fast, accurate, sanity-checked math"), R("insight", "Insight", "Says the \u201Cso what\u201D of each number"), R("synth", "Synthesis", "Clear answer-first recommendation"), R("presence", "Presence", "Confident, organized, coachable")],
    checks: [restate, C("time", "Asked for a moment to structure", 0.15, /\b(take a (minute|moment|second)|organize my thoughts|structure my)\b/i, "It\u2019s normal to ask for 60 seconds to structure."), structure, C("math", "Talked through the math", 0.6, /\b(times|divided|percent|million|billion|per|so that'?s|roughly)\b/i, "Say each math step out loud and round smartly."), C("sowhat", "Said the \u201Cso what\u201D", 0.7, /\b(so what|which means|that implies|this suggests|meaning)\b/i, "After each number: what does it mean for the client?"), summary],
    framework: coachingStyle.case,
    phrases: ["Could I take a minute to structure my thoughts?", "Let me walk you through my structure.", "So what this means for the client is\u2026", "My recommendation is\u2026 because\u2026 risks are\u2026 next steps are\u2026"],
    notes: "Client / goal:\nStructure:\nMath:\nRecommendation:",
    brief: () => [opener, "Run an interviewer-led consulting case on " + pick(["a coffee chain with falling profits", "a hospital deciding whether to open a new clinic", "a bike maker entering a new country", "an airline evaluating a new route", "a software company setting prices"]) + ". Give data only when asked, include one quick calculation and one \u201Cread this chart\u201D moment (describe the chart in words or draw it on the board). End by asking for a recommendation as if the CEO walked in."],
    bank: []
  },
  {
    id: "sizing",
    group: "Product & business",
    name: "Market sizing sprint",
    icon: "\u2248",
    minutes: 12,
    blurb: "Quick estimation drills: build a tree of assumptions and land on a number.",
    tools: ["board", "notes"],
    lang: null,
    boardTemplate: "tree",
    phases: [["Approach", 0.3], ["Math", 0.5], ["Sanity check", 0.2]],
    rubric: [R("approach", "Approach", "Logical, simple tree of drivers"), R("math", "Math", "Clean arithmetic, smart rounding"), R("sanity", "Sanity check", "Cross-checks the answer")],
    checks: [structure, C("math", "Talked through the math", 0.6, /\b(times|divided|percent|million|billion|per)\b/i, "Narrate each step."), C("sanity", "Sanity-checked", 0.9, /\b(sanity|sense check|seems (high|low|reasonable)|cross-?check)\b/i, "Does the number pass a gut check?")],
    framework: ["Estimate", ["Top-down or bottom-up?", "Write the driver tree", "Round to friendly numbers", "Compute", "Sanity-check against something you know"]],
    phrases: ["I\u2019ll go bottom-up from households."],
    notes: "Drivers:\nMath:\nAnswer:",
    brief: () => ["Give me two quick market-sizing questions, one at a time, such as how many " + pick(["dog groomers in Texas", "basketballs sold yearly in the US", "EV chargers a city needs", "pizza slices eaten at US colleges a day"]) + ". Let me work each out loud. Critique briefly after each."],
    bank: []
  },
  {
    id: "finance",
    group: "Product & business",
    name: "Finance technical",
    icon: "$",
    minutes: 30,
    blurb: "Accounting, valuation and deal questions for banking, PE and corporate finance roles.",
    tools: ["notes", "board"],
    lang: null,
    phases: [["Fit", 0.2], ["Accounting", 0.3], ["Valuation", 0.35], ["Markets", 0.15]],
    rubric: [R("acct", "Accounting", "Statements link correctly"), R("val", "Valuation", "DCF, comps, precedents and when to use each"), R("clarity", "Clarity", "Short, structured answers"), R("markets", "Commercial awareness", "Knows current deals and markets")],
    checks: [structure, C("walk", "Walked the three statements", 0.5, /\b(income statement|balance sheet|cash flow|net income|depreciation|working capital)\b/i, "Walk the change through all three statements.")],
    framework: ["Answer shape", ["Headline answer first", "Walk the mechanics", "Give a quick example", "Note the exception"]],
    phrases: ["The short answer is\u2026 here\u2019s why."],
    notes: "",
    brief: () => [opener, "Run a finance technical interview: one fit question, then accounting (walk a change through the three statements), valuation (DCF and comps) and one markets question. Keep it brisk; ask follow-ups on weak answers."],
    bank: []
  },
  {
    id: "sales",
    group: "Product & business",
    name: "Sales role-play",
    icon: "\u260F",
    minutes: 20,
    blurb: "You run a discovery call or pitch; the interviewer plays a skeptical buyer.",
    tools: ["notes"],
    lang: null,
    phases: [["Open", 0.1], ["Discovery", 0.4], ["Pitch", 0.25], ["Objections", 0.15], ["Close", 0.1]],
    rubric: [R("discovery", "Discovery", "Open questions, finds real pain"), R("listen", "Listening", "Reflects back, adapts"), R("value", "Value", "Ties features to their problem"), R("objections", "Objections", "Calm, curious, specific"), R("close", "Close", "Clear next step")],
    checks: [C("open", "Asked open questions", 0.35, /\b(tell me about|how do you|what('s| is) (your|the)|walk me through)\b/i, "Use \u201Chow\u201D and \u201Cwhat\u201D questions."), C("reflect", "Reflected back what they said", 0.6, /\b(it sounds like|so what i'?m hearing|if i understand)\b/i, "Mirror their words before pitching."), C("next", "Asked for a next step", 0.95, /\b(next step|schedule|follow up|demo|trial|does (thursday|next week))\b/i, "Always end with a concrete next step.")],
    framework: ["Call", ["Agenda", "Discovery: situation, pain, impact", "Tie value to pain", "Handle objections: clarify, empathize, answer", "Next step"]],
    phrases: ["What made you take this call today?", "It sounds like\u2026 is that right?"],
    notes: "Their pain:\nImpact:\nObjections:\nNext step:",
    brief: () => ["Play a skeptical but fair buyer at " + pick(["a 200-person logistics company", "a regional hospital", "a university IT office", "a growing restaurant group"]) + ". I am selling " + pick(["a scheduling tool", "a security product", "an analytics dashboard", "a customer support platform"]) + ". Reveal pain only to good questions. Raise two objections (price and timing)."],
    bank: []
  },
  // ───────────── Behavioral & general ─────────────
  {
    id: "behavioral",
    group: "Behavioral & general",
    name: "Behavioral",
    icon: "\u275D",
    minutes: 30,
    blurb: "Past-experience questions with deep follow-ups. Uses your story bank.",
    tools: ["notes", "board"],
    lang: null,
    boardTemplate: "star",
    usesStories: true,
    phases: [["Intro", 0.1], ["Stories", 0.75], ["Your questions", 0.15]],
    rubric: [R("star", "Structure", "Clear situation, task, action, result"), R("own", "Ownership", "Your actions, your decisions"), R("impact", "Impact", "Concrete results and numbers"), R("reflect", "Reflection", "Honest learning and growth"), R("concise", "Concision", "Two minutes, not ten")],
    checks: [iDid, result, C("learn", "Shared a lesson learned", 0.7, /\b(learned|i('d| would) (do|change)|next time|taught me|in hindsight|differently)\b/i, "Close with what you learned."), questionsBack],
    framework: coachingStyle.star,
    phrases: ["Let me give you a specific example.", "What I personally did was\u2026", "The result was\u2026", "Looking back, I\u2019d\u2026"],
    notes: "Stories to use:\n",
    brief: (ctx) => [opener, "Run a behavioral interview with four or five questions across teamwork, conflict, failure, leadership, ambiguity and impact. After each answer ask one or two probing follow-ups (what exactly did you do, what would you change, how did you measure it). Interrupt kindly if an answer runs past three minutes.", ctx.stories ? "My story titles, so you can probe the right ones: " + ctx.stories : ""],
    bank: [["Conflict", "Tell me about a time you disagreed with a teammate.", "", "conflict"], ["Failure", "Tell me about something that didn\u2019t go as planned.", "", "failure"], ["Ambiguity", "Describe a time you had to act without clear direction.", "", "ambiguity"], ["Impact", "What\u2019s the project you\u2019re proudest of?", "", "impact"], ["Leadership", "Tell me about a time you led without authority.", "", "leadership"], ["Feedback", "Tell me about hard feedback you received.", "", "growth"], ["Deadline", "Tell me about a time you had too much to do.", "", "prioritization"], ["Customer", "Tell me about going above and beyond for a user.", "", "customer"]]
  },
  {
    id: "screen",
    group: "Behavioral & general",
    name: "Recruiter screen",
    icon: "\u263A",
    minutes: 20,
    blurb: "The first call: tell me about yourself, why us, logistics, salary expectations.",
    tools: ["notes"],
    lang: null,
    phases: [["Intro", 0.3], ["Motivation", 0.3], ["Logistics", 0.25], ["Your questions", 0.15]],
    rubric: [R("pitch", "Pitch", "Crisp, relevant \u201Ctell me about yourself\u201D"), R("motive", "Motivation", "Specific reasons for this company"), R("poise", "Poise", "Friendly, confident, concise"), R("logistics", "Logistics", "Handles salary/timeline smoothly")],
    checks: [C("why", "Gave a specific \u201Cwhy this company\u201D", 0.6, /\b(because|mission|product|team|i('ve| have) (used|read|seen))\b/i, "Name one specific thing about the company."), questionsBack],
    framework: ["Tell me about yourself", ["Present: who you are now", "Past: one or two proof points", "Future: why this role next"]],
    phrases: ["I\u2019m flexible on compensation and want to learn more about the full package."],
    notes: "",
    brief: (ctx) => ["Play a friendly recruiter doing a 20-minute screen" + (ctx.company ? " for " + ctx.company : "") + ": tell me about yourself, why this company, a quick resume walk, timeline, salary expectations, and my questions."],
    bank: []
  },
  {
    id: "pitch",
    group: "Behavioral & general",
    name: "\u201CTell me about yourself\u201D drill",
    icon: "\u27B6",
    minutes: 8,
    blurb: "Repeat your 90-second opener until it\u2019s natural. Gets timed and scored.",
    tools: ["notes"],
    lang: null,
    phases: [["Take 1", 0.35], ["Feedback", 0.2], ["Take 2", 0.3], ["Feedback", 0.15]],
    rubric: [R("hook", "Hook", "Memorable first line"), R("flow", "Flow", "Present \u2192 past \u2192 future"), R("fit", "Fit", "Ends on why this role"), R("time", "Timing", "60\u201390 seconds")],
    checks: [result],
    framework: ["Present\u2013Past\u2013Future", ["Present: who you are now", "Past: one or two proof points", "Future: why this role next"]],
    phrases: [],
    notes: "Hook:\nProof points:\nWhy this role:",
    brief: () => ["Ask me to tell you about myself. Time it. Give three bullet points of feedback in one breath, then ask me to try again. Repeat twice."],
    bank: []
  },
  {
    id: "negotiate",
    group: "Behavioral & general",
    name: "Offer negotiation",
    icon: "\u21C4",
    minutes: 15,
    blurb: "Role-play an offer call with a recruiter. Practice anchoring, asking and staying warm.",
    tools: ["notes"],
    lang: null,
    phases: [["Offer", 0.2], ["Ask", 0.4], ["Close", 0.4]],
    rubric: [R("prep", "Preparation", "Knows the market and priorities"), R("ask", "The ask", "Clear, specific, justified"), R("warmth", "Warmth", "Enthusiastic and collaborative"), R("close", "Close", "Leaves with next steps")],
    checks: [C("enthusiasm", "Expressed enthusiasm", 0.3, /\b(excited|thrilled|really (want|like)|great (fit|team))\b/i, "Lead with excitement for the role."), C("specific", "Made a specific ask", 0.7, /\b(\$|\d+k|thousand|signing|equity|start date|is there (room|flexibility))\b/i, "Ask for a specific number or term.")],
    framework: ["Negotiate", ["Thank + enthusiasm", "Ask about the full package", "Anchor with data", "Ask: \u201CIs there flexibility on\u2026?\u201D", "Silence is fine", "Agree next steps"]],
    phrases: ["I\u2019m really excited about this. Is there any flexibility on the base?"],
    notes: "Target:\nWalk-away:\nPriorities:",
    brief: () => ["Play a recruiter calling with a job offer for a new grad role. Be warm but hold the line at first; offer flexibility only on reasonable, specific, well-justified asks."],
    bank: []
  },
  {
    id: "custom",
    group: "Behavioral & general",
    name: "Custom from job description",
    icon: "\u270E",
    minutes: 45,
    blurb: "Paste any job posting. Relay builds a mixed interview for that exact role.",
    tools: ["notes", "code", "board", "doc"],
    lang: "python",
    phases: [["Intro", 0.1], ["Background", 0.25], ["Role-specific", 0.5], ["Your questions", 0.15]],
    rubric: [R("fit", "Role fit", "Connects experience to the posting"), R("skill", "Core skill", "Shows the main skill the job needs"), R("comms", "Communication", "Clear, structured, concise"), R("motive", "Motivation", "Specific interest in the role")],
    checks: [clarify, result, questionsBack],
    framework: coachingStyle.star,
    phrases: [],
    notes: "",
    brief: (ctx) => [opener, "Read the job description below and run the interview a real hiring manager for this exact role would run: background, the two or three skills the posting stresses most (including a hands-on exercise if the role is technical), and motivation."],
    bank: []
  },
  // ───────────── Beyond tech ─────────────
  {
    id: "mmi",
    group: "Beyond tech",
    name: "Medical school MMI",
    icon: "\u271A",
    minutes: 24,
    blurb: "Multiple mini interviews: ethics, empathy, teamwork and policy stations.",
    tools: ["notes"],
    lang: null,
    phases: [["Station 1", 0.33], ["Station 2", 0.33], ["Station 3", 0.34]],
    rubric: [R("ethics", "Ethical reasoning", "Weighs principles and stakeholders"), R("empathy", "Empathy", "Patient-centered, kind"), R("reason", "Reasoning", "Balanced, decisive"), R("comms", "Communication", "Clear and calm")],
    checks: [C("stake", "Named stakeholders", 0.4, /\b(patient|family|team|nurse|doctor|stakeholder|community)\b/i, "List who is affected."), C("principles", "Weighed principles", 0.6, /\b(autonomy|beneficence|non-?maleficence|justice|confidential|consent)\b/i, "Weigh autonomy, beneficence, harm and fairness."), summary],
    framework: ["Ethics station", ["Restate the dilemma", "Stakeholders", "Principles in tension", "Options and consequences", "Your decision and how you\u2019d communicate it"]],
    phrases: ["The key tension here is between\u2026"],
    notes: "",
    brief: () => ["Run three MMI stations of eight minutes: an ethical dilemma, a role-play where you play an upset patient or family member, and a health policy question. Read each prompt, give me 30 seconds to think, then let me answer, with one follow-up."],
    bank: []
  },
  {
    id: "teaching",
    group: "Beyond tech",
    name: "Teaching demo / TA",
    icon: "\u2710",
    minutes: 20,
    blurb: "Teach a short concept to a \u201Cstudent\u201D who gets confused. Uses the whiteboard.",
    tools: ["board", "notes"],
    lang: null,
    phases: [["Hook", 0.15], ["Explain", 0.45], ["Check", 0.25], ["Wrap", 0.15]],
    rubric: [R("clarity", "Clarity", "Simple, well-ordered explanation"), R("check", "Checking understanding", "Asks, adapts"), R("engage", "Engagement", "Examples, visuals, energy"), R("patience", "Patience", "Handles confusion kindly")],
    checks: [example, C("checkund", "Checked for understanding", 0.6, /\b(does that make sense|can you tell me|what do you think|try (this|one)|questions so far)\b/i, "Ask the student to try one.")],
    framework: ["Teach", ["Hook: why it matters", "One idea at a time", "Concrete example, then general rule", "Check understanding", "Summary"]],
    phrases: [],
    notes: "Topic:\nHook:\nExample:",
    brief: () => ["Play a curious student. I will teach you a short concept of my choice. Get confused once in a realistic way and ask one off-topic question. Afterwards, step out of role and give feedback as a hiring committee member."],
    bank: []
  },
  {
    id: "research",
    group: "Beyond tech",
    name: "Grad school / research",
    icon: "\u2697",
    minutes: 30,
    blurb: "PhD or research interview: your project, methods, why this lab, future ideas.",
    tools: ["board", "notes"],
    lang: null,
    phases: [["Background", 0.2], ["Research deep dive", 0.45], ["Future", 0.2], ["Your questions", 0.15]],
    rubric: [R("depth", "Research depth", "Knows methods and limits"), R("own", "Ownership", "Clear personal contribution"), R("curiosity", "Curiosity", "Good questions and ideas"), R("fit", "Fit", "Knows the lab and why")],
    checks: [iDid, C("limits", "Discussed limitations", 0.6, /\b(limitation|didn'?t work|threat|confound|bias|future work)\b/i, "Name a limitation of your work honestly."), questionsBack],
    framework: ["Research story", ["Question and why it matters", "What you did (methods)", "What you found", "Limits", "What next"]],
    phrases: [],
    notes: "",
    brief: () => ["Play a professor interviewing me for a research position. Ask me to explain my main project, probe methods and my exact contribution, ask what I would do next, and why your lab."],
    bank: []
  }
];
var track = (id) => TRACKS.find((t) => t.id === id) || TRACKS[0];
var COMPETENCIES = ["Teamwork", "Conflict", "Failure", "Leadership", "Ambiguity", "Impact", "Prioritization", "Customer focus", "Learning fast", "Initiative", "Technical depth", "Feedback"];

// src/ui/languages.js
var rows = [
  ["python", "Python", "py", "worker"],
  ["javascript", "JavaScript", "js", "worker"],
  ["typescript", "TypeScript", "ts", "worker"],
  ["java", "Java", "java", "mac"],
  ["cpp", "C++", "cpp", "mac"],
  ["c", "C", "c", "mac"],
  ["csharp", "C#", "cs", "mac"],
  ["go", "Go", "go", "mac"],
  ["rust", "Rust", "rs", "mac"],
  ["swift", "Swift", "swift", "mac"],
  ["kotlin", "Kotlin", "kt", "mac"],
  ["ruby", "Ruby", "rb", "mac"],
  ["php", "PHP", "php"],
  ["dart", "Dart", "dart"],
  ["scala", "Scala", "scala"],
  ["r", "R", "r"],
  ["lua", "Lua", "lua", "worker"],
  ["bash", "Bash", "sh", "mac"],
  ["perl", "Perl", "pl", "mac"],
  ["objectivec", "Objective-C", "m", "mac"],
  ["julia", "Julia", "jl"],
  ["haskell", "Haskell", "hs"],
  ["clojure", "Clojure", "clj"],
  ["ocaml", "OCaml", "ml"],
  ["fsharp", "F#", "fsx", "mac"],
  ["groovy", "Groovy", "groovy"],
  ["sql", "SQL", "sql", "worker"]
];
var languages = Object.fromEntries(rows.map(([id, name, ext, runner]) => [id, { name, ext, runner }]));

// src/ui/locations.js
var REGIONS = new Set("al ak az ar ca co ct de fl ga hi id il in ia ks ky me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc uk us usa on bc qc ab nsw vic qld".split(" "));
var NAMES = /* @__PURE__ */ new Set([
  "alabama",
  "alaska",
  "arizona",
  "arkansas",
  "california",
  "colorado",
  "connecticut",
  "delaware",
  "florida",
  "georgia",
  "hawaii",
  "idaho",
  "illinois",
  "indiana",
  "iowa",
  "kansas",
  "kentucky",
  "louisiana",
  "maine",
  "maryland",
  "massachusetts",
  "michigan",
  "minnesota",
  "mississippi",
  "missouri",
  "montana",
  "nebraska",
  "nevada",
  "new hampshire",
  "new jersey",
  "new mexico",
  "north carolina",
  "north dakota",
  "ohio",
  "oklahoma",
  "oregon",
  "pennsylvania",
  "rhode island",
  "south carolina",
  "south dakota",
  "tennessee",
  "texas",
  "utah",
  "vermont",
  "virginia",
  "west virginia",
  "wisconsin",
  "wyoming",
  "united states",
  "united kingdom",
  "england",
  "scotland",
  "wales",
  "ireland",
  "france",
  "germany",
  "spain",
  "portugal",
  "italy",
  "netherlands",
  "belgium",
  "switzerland",
  "austria",
  "sweden",
  "norway",
  "denmark",
  "finland",
  "poland",
  "israel",
  "india",
  "japan",
  "south korea",
  "korea",
  "china",
  "taiwan",
  "australia",
  "new zealand",
  "canada",
  "ontario",
  "quebec",
  "british columbia",
  "alberta",
  "mexico",
  "brazil",
  "argentina",
  "south africa",
  "kenya",
  "nigeria",
  "uae",
  "united arab emirates",
  "u.s.",
  "u.k.",
  "u.s.a."
]);
function finishes(part, before) {
  const t = part.toLowerCase().replace(/\s+\d{5}$/, "").replace(/\s*\(.*\)$/, ""), prev = before.toLowerCase();
  if (t === "dc" || t === "d.c.") return /washington$/.test(prev);
  if (t === "la") return /new orleans|baton rouge|lafayette|shreveport/.test(prev);
  if (t === "washington") return /seattle|bellevue|redmond|kirkland|tacoma|spokane/.test(prev);
  if (/^remote\b/.test(prev)) return t === "us" || t === "usa" || NAMES.has(t);
  return REGIONS.has(t) || NAMES.has(t);
}
function parseLocations(text) {
  const out = [];
  for (const chunk of String(text || "").split(/[;|·•\n]|\s*\/\s*|\s+or\s+|\s+and\s+|\s+&\s+/i)) {
    let from = out.length;
    for (const part of chunk.split(",").map((s) => s.trim()).filter(Boolean)) {
      if (out.length > from && finishes(part, out.at(-1))) out[out.length - 1] += ", " + part;
      else out.push(part);
    }
  }
  const seen = /* @__PURE__ */ new Set();
  return out.map((s) => s.replace(/^(or|and)\s+/i, "")).filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
}
function setLocations(p, list) {
  p.locations = (Array.isArray(list) ? list : parseLocations(list)).map((s) => String(s).trim()).filter(Boolean);
  p.location = p.locations[0] || "";
  return p;
}
function fixLocations(p) {
  if (!Array.isArray(p.locations) || (p.location || "") !== (p.locations[0] || "")) setLocations(p, p.location || "");
  return p;
}
var locationsOf = (p) => p?.locations?.length ? p.locations : p?.location ? [p.location] : [];
function locationText(p) {
  const l = locationsOf(p);
  return l.length > 2 ? `${l[0]} and ${l.length - 1} more` : l.join(" or ");
}

// src/ui/core.js
var listeners = {};
var bus = {
  on(name, fn) {
    (listeners[name] ||= /* @__PURE__ */ new Set()).add(fn);
    return () => listeners[name].delete(fn);
  },
  emit(name, data2) {
    for (const fn of listeners[name] || []) try {
      fn(data2);
    } catch (e) {
      console.error(e);
    }
  }
};
var win = typeof window === "undefined" ? {} : window;
var bridge = win.webkit?.messageHandlers?.relay || win.relayHost;
var host = win.webkit?.messageHandlers?.relay ? "mac" : win.relayHost ? "desktop" : "web";
var isMac = host === "mac";
var os2 = win.relayHost?.platform || (isMac ? "darwin" : /Win/.test(win.navigator?.platform || "") ? "win32" : /Mac/.test(win.navigator?.platform || "") ? "darwin" : "linux");
function mac(op, text = "") {
  bridge?.postMessage({ op, text: typeof text === "string" ? text : JSON.stringify(text) });
}
var waiting = {};
win.nativeEvent = (op, text) => {
  if (op === "got") {
    const i = text.indexOf("\n");
    const key = text.slice(0, i);
    waiting[key]?.(text.slice(i + 1));
    delete waiting[key];
    return;
  }
  bus.emit("native", { op, text });
  bus.emit("native:" + op, text);
};
win.relayHost?.onEvent((op, text) => win.nativeEvent(op, text));
var data = {
  profile: { name: "", target: "", targetDate: "", role: "", resume: "", job: "" },
  sessions: [],
  // summaries; full records under session:<id>
  positions: [],
  // jobs with their interview rounds
  stories: [],
  progress: {},
  // question id -> {n, ease, got, last, due}
  ready: {},
  // job id (or 'any') -> { checklist item: true }
  picked: {},
  // job id (or 'any') -> [questions to bring]
  asks: [],
  // questions to ask interviewers
  settings: { provider: "chat", person: "owen", voicePairs: {}, coach: true, captions: true, sounds: true, theme: "system", prepDays: true }
};
var night = win.matchMedia?.("(prefers-color-scheme: dark)");
function applyTheme() {
  const want = data.settings.theme || "system", now = want === "system" ? night?.matches ? "dark" : "light" : want;
  try {
    localStorage.setItem("relay-theme", want);
  } catch {
  }
  mac("theme", want);
  if (document.documentElement.dataset.theme === now) return;
  document.documentElement.dataset.theme = now;
  bus.emit("theme", now);
}
night?.addEventListener("change", () => {
  if ((data.settings.theme || "system") === "system") applyTheme();
});

// src/ui/brief.js
function feedbackPrompt(rec, t, transcriptText) {
  const rubric = t.rubric.map((r) => `- ${r.id}: ${r.name} (good looks like: ${r.good})`).join("\n");
  const m = rec.metrics || {};
  return [
    `You are an experienced interviewer and coach. Evaluate this ${t.name.toLowerCase()} mock interview fairly and specifically. Be honest but kind; the goal is to help me improve fast.`,
    `Rubric (score each 1\u20134: 1 = clear no-hire signal, 2 = leaning no, 3 = solid hire, 4 = exceptional):
${rubric}`,
    `Measured on-device: pace ${m.wpm ?? "?"} wpm, ${m.fillers?.total ?? "?"} filler words, I spoke ${Math.round((m.talkShare || 0) * 100)}% of the time, longest silence ${Math.round(m.longestSilence || 0)} s.`,
    rec.finalCode ? "My final code (" + (languages[rec.lang]?.name || "language unspecified") + "):\n```\n" + rec.finalCode.slice(0, 8e3) + "\n```" : "",
    rec.doc ? "My written doc:\n" + rec.doc.slice(0, 6e3) : "",
    rec.boardText ? "My whiteboard:\n" + rec.boardText.slice(0, 3e3) : "",
    "Transcript (speech-to-text, so expect small recognition errors):\n" + (transcriptText?.trim() ? transcriptText.slice(0, 6e4) : "(none recorded \u2014 grade from the code, doc and whiteboard above and note that no transcript was captured)"),
    `Reply with only one JSON object, no prose before or after, in exactly this shape:
{"overall": 1-4, "verdict": "one sentence hiring signal", "summary": "3-4 sentences",
 "scores": {${t.rubric.map((r) => `"${r.id}": {"score": 1-4, "evidence": "quote or moment", "improve": "one specific change"}`).join(", ")}},
 "strengths": ["..."], "fixes": ["most important first"], "moments": [{"at": "mm:ss", "note": "what happened and what to do instead"}],
 "betterAnswer": "a short model answer or approach for the hardest moment", "drills": ["short practice exercises for next time"]}`
  ].filter(Boolean).join("\n\n");
}
function parseFeedback(text) {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw Error("No feedback found in that text. Copy the AI\u2019s whole reply, including the part in { }, and paste it again.");
  const raw = text.slice(start, end + 1).replace(/[“”]/g, '"');
  let f;
  try {
    f = JSON.parse(raw);
  } catch {
    throw Error("The reply looks cut off. Copy all of it, or ask the AI to send the JSON again.");
  }
  if (!f.scores) throw Error("The reply has no scores. Ask the AI to answer with the full JSON from the grading request.");
  return f;
}

// src/ui/analyze.js
var FILLERS = [/\bum+\b/gi, /\buh+\b/gi, /\berm?\b/gi, /\bhmm+\b/gi, /\byou know\b/gi, /\bbasically\b/gi, /\bliterally\b/gi, /\bi mean\b/gi, /(^|[.,!?]\s*)like,/gi, /,\s*like\s*,/gi, /\bkind of like\b/gi, /\bso yeah\b/gi];
var HEDGES = [/\bi think\b/gi, /\bmaybe\b/gi, /\bprobably\b/gi, /\bi guess\b/gi, /\bkind of\b/gi, /\bsort of\b/gi, /\bi'?m not (sure|certain)\b/gi, /\bi don'?t know\b/gi, /\bmight\b/gi];
var QUESTION = /\?\s*$|^(what|how|why|when|where|who|which|can|could|should|would|is|are|do|does|did)\b/i;
var words = (s) => (s.match(/[\w']+/g) || []).length;
function count(text, patterns) {
  const hits = {};
  let total = 0;
  for (const p of patterns) for (const m of text.matchAll(p)) {
    const k = m[0].replace(/[.,!?]/g, "").trim().toLowerCase();
    hits[k] = (hits[k] || 0) + 1;
    total++;
  }
  return { total, hits };
}
function analyze(segments, seconds) {
  const you = segments.filter((s) => s.who === "you"), them = segments.filter((s) => s.who === "them");
  const dur = (list) => list.reduce((a, s) => a + Math.max(0.3, s.t1 - s.t0), 0);
  const youTalk = dur(you), themTalk = dur(them);
  const youText = you.map((s) => s.text).join(" ");
  const youWords = words(youText);
  const fill = count(youText, FILLERS), hedge = count(youText, HEDGES);
  let longest = 0, run = null;
  for (const s of segments) {
    if (s.who !== "you") {
      run = null;
      continue;
    }
    if (run && s.t0 - run.t1 < 4) run.t1 = s.t1;
    else run = { t0: s.t0, t1: s.t1 };
    longest = Math.max(longest, run.t1 - run.t0);
  }
  const sorted = [...segments].sort((a, b) => a.t0 - b.t0);
  let silence = 0, at = 0, cursor = 0;
  for (const s of sorted) {
    if (s.t0 - cursor > silence) {
      silence = s.t0 - cursor;
      at = cursor;
    }
    cursor = Math.max(cursor, s.t1);
  }
  const questions = you.filter((s) => QUESTION.test(s.text.trim())).length;
  const mins = Math.max(1 / 60, youTalk / 60);
  const wpm = youWords ? Math.round(youWords / mins) : 0;
  const talkShare = youTalk + themTalk ? youTalk / (youTalk + themTalk) : 0;
  const perMin = youWords ? fill.total / (youWords / 150) : 0;
  const minutes = Math.max(1, Math.ceil((seconds || cursor) / 60));
  const strip = Array.from({ length: minutes }, () => ({ you: 0, them: 0 }));
  for (const s of segments) {
    const m = Math.min(minutes - 1, Math.floor(s.t0 / 60));
    strip[m][s.who] += s.t1 - s.t0;
  }
  return { youTalk, themTalk, talkShare, youWords, wpm, fillers: fill, hedges: hedge, fillersPerMin: +perMin.toFixed(1), longestMonologue: longest, longestSilence: silence, silenceAt: at, questions, strip };
}

// src/ui/dates.js
var isoDay = (d = /* @__PURE__ */ new Date()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

// src/connect.mjs
import fs from "node:fs";
import os3 from "node:os";
import path2 from "node:path";
import { spawnSync } from "node:child_process";
var home2 = os3.homedir();
var win2 = platform === "win32";
var cliPath = path2.join(supportDir, "relay-cli.mjs");
var shimPath = path2.join(supportDir, win2 ? "relay.cmd" : "relay");
function server() {
  if (!win2 && fs.existsSync(shimPath)) return { command: shimPath, args: ["mcp"] };
  const script = fs.existsSync(cliPath) ? cliPath : path2.resolve(process.argv[1] || cliPath);
  return { command: process.execPath, args: [script, "mcp"], ...process.versions.electron ? { env: { ELECTRON_RUN_AS_NODE: "1" } } : {} };
}
var PLACES = win2 ? [path2.join(process.env.APPDATA || "", "npm"), path2.join(home2, ".local", "bin")] : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", path2.join(home2, ".local/bin"), path2.join(home2, ".claude/local"), path2.join(home2, ".npm-global/bin"), path2.join(home2, ".volta/bin"), path2.join(home2, ".bun/bin"), path2.join(home2, "bin")];
function find(bin) {
  for (const dir of [...(process.env.PATH || "").split(path2.delimiter), ...PLACES]) for (const ext of win2 ? [".exe", ".cmd"] : [""]) {
    const file = dir && path2.join(dir, bin + ext);
    try {
      if (file && fs.statSync(file).isFile()) return file;
    } catch {
    }
  }
  return "";
}
var readJSON = (file) => {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return {};
  }
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Error(`${file} isn\u2019t valid JSON, so Relay left it alone. Fix it or use \u201CSet it up by hand\u201D.`);
  }
};
var backup = (file) => {
  if (fs.existsSync(file)) fs.copyFileSync(file, file + ".before-relay");
};
var same = (a, b) => !!a && a.command === b.command && JSON.stringify(a.args || []) === JSON.stringify(b.args);
var jsonApp = (name, file, found, again) => ({
  name,
  found,
  entry: () => {
    try {
      return readJSON(file()).mcpServers?.relay;
    } catch {
      return null;
    }
  },
  add(s) {
    const f = file(), config = readJSON(f);
    backup(f);
    config.mcpServers = { ...config.mcpServers || {}, relay: s };
    fs.mkdirSync(path2.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(config, null, 2));
    return again;
  }
});
var gemini = (...p) => () => path2.join(home2, ".gemini", ...p);
var BLOCK = /^\[mcp_servers\.relay\][^\n]*\n(?:(?!\[)[^\n]*(?:\n|$))*/m;
var APPS = {
  claude: jsonApp("the Claude app", () => claudeConfig, () => fs.existsSync(path2.dirname(claudeConfig)), "Quit and reopen Claude to use it."),
  "claude-code": {
    name: "Claude Code",
    found: () => !!find("claude"),
    entry: () => {
      try {
        return readJSON(path2.join(process.env.CLAUDE_CONFIG_DIR || home2, ".claude.json")).mcpServers?.relay;
      } catch {
        return null;
      }
    },
    add(s) {
      const bin = find("claude"), run = (args2) => spawnSync(win2 ? `"${bin}"` : bin, win2 ? args2.map((a) => `"${a}"`) : args2, { encoding: "utf8", timeout: 2e4, shell: win2, windowsHide: true, env: { ...process.env, PATH: [process.env.PATH, ...PLACES, path2.dirname(process.execPath)].join(path2.delimiter) } });
      run(["mcp", "remove", "-s", "user", "relay"]);
      const r = run(["mcp", "add", "-s", "user", "relay", ...Object.entries(s.env || {}).flatMap(([k, v]) => ["-e", `${k}=${v}`]), "--", s.command, ...s.args]);
      if (r.status !== 0) throw Error((r.stderr || r.stdout || r.error?.message || "Claude Code did not answer").trim().slice(0, 200));
      return "Start a new session to use it.";
    }
  },
  codex: {
    name: "ChatGPT and Codex",
    found: () => fs.existsSync(path2.dirname(codexConfig)) || !!find("codex"),
    entry() {
      let t;
      try {
        t = fs.readFileSync(codexConfig, "utf8").match(BLOCK)?.[0];
      } catch {
      }
      if (!t) return null;
      const get = (k) => {
        try {
          return JSON.parse(t.match(new RegExp(`^${k}\\s*=\\s*(.+)$`, "m"))[1]);
        } catch {
          return null;
        }
      };
      return { command: get("command"), args: get("args") };
    },
    add(s) {
      let t = "";
      try {
        t = fs.readFileSync(codexConfig, "utf8");
      } catch {
      }
      backup(codexConfig);
      const q = JSON.stringify;
      const block = `[mcp_servers.relay]
command = ${q(s.command)}
args = [${s.args.map(q).join(", ")}]
` + (s.env ? `env = { ${Object.entries(s.env).map(([k, v]) => `${k} = ${q(v)}`).join(", ")} }
` : "");
      t = BLOCK.test(t) ? t.replace(BLOCK, () => block + "\n") : t + (t && !t.endsWith("\n") ? "\n" : "") + (t ? "\n" : "") + block;
      fs.mkdirSync(path2.dirname(codexConfig), { recursive: true });
      fs.writeFileSync(codexConfig, t);
      return "Quit and reopen it to use Relay.";
    }
  },
  antigravity: jsonApp("Antigravity", gemini("config", "mcp_config.json"), () => fs.existsSync(gemini("config")()) || fs.existsSync(gemini("antigravity")()), "Quit and reopen Antigravity to use it."),
  gemini: jsonApp("the Gemini command line", gemini("settings.json"), () => !!find("gemini") || fs.existsSync(gemini("settings.json")()), "Start a new Gemini session to use it.")
};
var appIds = Object.keys(APPS);
function status(s = server()) {
  return appIds.map((id) => {
    const a = APPS[id], e = a.entry();
    return { id, name: a.name, found: a.found(), connected: !e ? "no" : same(e, s) ? "yes" : "old" };
  });
}
function connect(ids, s = server()) {
  const list = ids?.length ? ids : appIds.filter((id) => APPS[id].found());
  return list.map((id) => {
    const a = APPS[id];
    if (!a) return { id, name: id, ok: false, message: `Relay doesn\u2019t know \u201C${id}\u201D. Try: ${appIds.join(", ")}.` };
    if (!a.found()) return { id, name: a.name, ok: false, missing: true, message: "Not on this computer." };
    try {
      return { id, name: a.name, ok: true, message: a.add(s) };
    } catch (e) {
      return { id, name: a.name, ok: false, message: e.message };
    }
  });
}
function addCommand() {
  if (!fs.existsSync(shimPath)) throw Error("Open Relay once first.");
  if (win2) {
    const ps = `$d='${supportDir.replace(/'/g, "''")}'; $p=[Environment]::GetEnvironmentVariable('Path','User'); if (($p -split ';') -notcontains $d) { [Environment]::SetEnvironmentVariable('Path', ($p.TrimEnd(';') + ';' + $d).TrimStart(';'), 'User') }`;
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", timeout: 2e4, windowsHide: true });
    if (r.status !== 0) throw Error((r.stderr || "Windows did not allow it").trim().slice(0, 200));
    return "Open a new terminal and type: relay";
  }
  const local = path2.join(home2, ".local/bin"), dirs = ["/opt/homebrew/bin", "/usr/local/bin", local];
  for (const dir of dirs) {
    if (dir === local) fs.mkdirSync(local, { recursive: true });
    const file = path2.join(dir, "relay");
    try {
      fs.accessSync(dir, fs.constants.W_OK);
    } catch {
      continue;
    }
    let there = "";
    try {
      there = fs.lstatSync(file).isSymbolicLink() ? fs.readlinkSync(file) : "other";
    } catch {
    }
    if (there && there !== shimPath) throw Error(`${file} already exists and isn\u2019t Relay\u2019s, so it was left alone.`);
    if (!there) fs.symlinkSync(shimPath, file);
    return dir === local && !(process.env.PATH || "").split(":").includes(local) ? "Added to ~/.local/bin. If your terminal can\u2019t find relay, add that folder to your PATH." : "Open a terminal and type: relay";
  }
}
function commandAdded() {
  if (win2) return false;
  return ["/opt/homebrew/bin", "/usr/local/bin", path2.join(home2, ".local/bin")].some((d) => {
    try {
      return fs.readlinkSync(path2.join(d, "relay")) === shimPath;
    } catch {
      return false;
    }
  });
}

// package.json
var package_default = {
  name: "relay",
  productName: "Relay",
  version: "1.4.4",
  private: true,
  description: "Mock interviews with a lifelike interviewer, live coaching, a shared whiteboard and graded reviews.",
  author: "Eli Manning",
  license: "MIT",
  repository: "github:eli-manning/relay",
  main: "desktop/main.cjs",
  scripts: {
    bundle: "./bundle.sh",
    test: "tests/run.sh",
    desktop: "./bundle.sh && electron .",
    "dist:linux": "./bundle.sh && electron-builder --linux",
    "dist:win": "./bundle.sh && electron-builder --win",
    "build:mac": "./build.sh"
  },
  devDependencies: {
    "@codemirror/lang-cpp": "^6.0.3",
    "@codemirror/lang-go": "^6.0.1",
    "@codemirror/lang-java": "^6.0.3",
    "@codemirror/lang-javascript": "^6.2.5",
    "@codemirror/lang-markdown": "^6.5.3",
    "@codemirror/lang-php": "^6.0.2",
    "@codemirror/lang-python": "^6.2.1",
    "@codemirror/lang-rust": "^6.0.2",
    "@codemirror/lang-sql": "^6.10.0",
    "@codemirror/legacy-modes": "^6.5.5",
    "@codemirror/theme-one-dark": "^6.1.3",
    "@gltf-transform/core": "^4.5.1",
    "@gltf-transform/extensions": "^4.5.1",
    "@gltf-transform/functions": "^4.5.1",
    "@huggingface/transformers": "^4.3.2",
    codemirror: "^6.0.2",
    "d3-geo": "^3.1.2",
    draco3dgltf: "^1.5.9",
    electron: "^45.8.2",
    "electron-builder": "^26.18.0",
    "electron-updater": "^6.8.11",
    esbuild: "^0.28.2",
    fengari: "^0.1.5",
    meshoptimizer: "^1.3.0",
    "perfect-freehand": "^1.2.3",
    "playwright-core": "1.48",
    pyodide: "^0.27.7",
    "qrcode-generator": "^2.0.4",
    sharp: "^0.35.6",
    "sql.js": "^1.17.0",
    sucrase: "^3.35.1",
    three: "^0.187.0",
    "topojson-client": "^3.1.0",
    "world-atlas": "^2.0.2"
  },
  build: {
    appId: "com.elimanning.relay",
    productName: "Relay",
    publish: {
      provider: "github",
      owner: "eli-manning",
      repo: "relay"
    },
    copyright: "Eli Manning",
    directories: {
      output: "build/desktop"
    },
    files: [
      "desktop/main.cjs",
      "desktop/preload.cjs",
      "package.json"
    ],
    extraResources: [
      {
        from: "web",
        to: "web",
        filter: [
          "**/*"
        ]
      }
    ],
    asar: true,
    compression: "normal",
    win: {
      target: [
        {
          target: "nsis",
          arch: [
            "x64",
            "arm64"
          ]
        }
      ],
      icon: "desktop/icon.png",
      artifactName: "Relay-${version}-Windows-${arch}.${ext}"
    },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      shortcutName: "Relay",
      deleteAppDataOnUninstall: false
    },
    linux: {
      target: [
        {
          target: "AppImage",
          arch: [
            "x64",
            "arm64"
          ]
        },
        {
          target: "deb",
          arch: [
            "x64",
            "arm64"
          ]
        }
      ],
      icon: "desktop/icon.png",
      category: "Education",
      synopsis: "Mock interview practice",
      artifactName: "Relay-${version}-Linux-${arch}.${ext}",
      executableName: "relay-interview",
      maintainer: "Eli Manning"
    },
    deb: {
      packageName: "relay-interview",
      depends: [
        "libgtk-3-0",
        "libnss3",
        "libxss1",
        "libxtst6",
        "xdg-utils",
        "libatspi2.0-0",
        "libuuid1",
        "libsecret-1-0",
        "libasound2 | libasound2t64"
      ]
    }
  }
};

// src/cli.mjs
var DIR = supportDir;
var uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
var mmss = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(Math.round(s % 60)).padStart(2, "0");
var todayISO = () => isoDay();
var PIPELINE_ORDER = ["applied", "interviewing", "offer"];
var STAGE_ALIAS = { saved: "applied", "recruiter screen": "interviewing", "technical screen": "interviewing", onsite: "interviewing", screen: "interviewing", phone: "interviewing", tech: "interviewing", oa: "interviewing", final: "interviewing", withdrawn: "rejected", closed: "rejected" };
var normStage = (s) => {
  const k = String(s || "applied").toLowerCase().trim();
  return STAGE_ALIAS[k] || (["applied", "interviewing", "offer", "rejected"].includes(k) ? k : "applied");
};
var nextStageOf = (s) => {
  const i = PIPELINE_ORDER.indexOf(normStage(s));
  return i >= 0 && i < PIPELINE_ORDER.length - 1 ? PIPELINE_ORDER[i + 1] : null;
};
function findPos(d, query) {
  const list = d.positions || [], q = String(query || "").toLowerCase().trim();
  return list.find((x) => x.id === query || x.id.startsWith(query)) || list.find((x) => (x.company || "").toLowerCase() === q) || list.find((x) => (x.company || "").toLowerCase().includes(q) || (x.role || "").toLowerCase().includes(q)) || null;
}
async function load() {
  try {
    return JSON.parse(await readFile(DIR + "/data.json", "utf8"));
  } catch {
    return {};
  }
}
async function save(d) {
  await mkdir(DIR, { recursive: true });
  const f = `${DIR}/data.json`, tmp = `${f}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(d));
  await rename(tmp, f);
}
async function session(id) {
  const d = await load();
  const s = (d.sessions || []).find((x) => x.id === id || x.id.startsWith(id)) || (id === "latest" ? d.sessions?.[0] : null);
  if (!s) throw Error("No session " + id + ". Use relay_list_sessions to see ids.");
  return JSON.parse(await readFile(`${DIR}/session-${s.id}.json`, "utf8"));
}
var transcript = (rec) => (rec.transcript || []).map((s) => `[${mmss(s.t0)}] ${s.who === "you" ? "Candidate" : "Interviewer"}: ${s.text}`).join("\n");
var S = (props, required = []) => ({ type: "object", properties: props, required });
var str = (d) => ({ type: "string", description: d });
var num = (d) => ({ type: "number", description: d });
var roundSchema = { type: "object", properties: { track: str("Interview type id from relay_list_interview_types, e.g. coding, system, behavioral, learning, decomp, product, case"), title: str('Round name, e.g. "Onsite 2: System design"'), minutes: num("Length"), focus: str("What this round should probe, specific to the job") }, required: ["track"] };
var TOOLS = {
  relay_overview: {
    description: "Everything Relay knows: profile, target interview, positions and their rounds, recent sessions with scores, and story titles. Call this first.",
    input: S({}),
    run: async () => {
      const d = await load();
      return { profile: d.profile || {}, positions: d.positions || [], recentSessions: (d.sessions || []).slice(0, 15), stories: (d.stories || []).map((s) => ({ id: s.id, title: s.title, tags: s.tags })), questionsToAsk: d.asks || [] };
    }
  },
  relay_list_interview_types: {
    description: "All interview types Relay can run, with ids, length, tools (code/whiteboard/doc) and rubric dimensions.",
    input: S({}),
    run: async () => TRACKS.map((t) => ({ id: t.id, name: t.name, group: t.group, minutes: t.minutes, tools: t.tools, rubric: t.rubric.map((r) => r.name), about: t.blurb }))
  },
  relay_set_profile: {
    description: "Update the user profile: first name, target company, interview date (YYYY-MM-DD), role, resume/background text, default job description. Only the fields given change.",
    input: S({ name: str("First name"), target: str("Target company"), targetDate: str("YYYY-MM-DD"), role: str("Role title"), resume: str("Resume or background as plain text"), job: str("Default job description") }),
    run: async (a) => {
      const d = await load();
      d.profile = { ...d.profile || {}, ...a };
      await save(d);
      return d.profile;
    }
  },
  relay_save_position: {
    description: "Create or update a job position the user is interviewing for, with application tracking fields and interview rounds in order. Read the job posting and design realistic rounds (e.g. recruiter screen, coding, system design, behavioral) with a specific focus for each. Pass id to update.",
    input: S({ id: str("Existing position id to update"), company: str("Company"), role: str("Role title"), jobDescription: str("Full job description text"), notes: str("Anything else: team, recruiter tips, format"), stage: str("applied, interviewing, offer or rejected"), url: str("Job posting URL"), site: str("Company website, e.g. stripe.com. Finds the logo when the posting is on a job board"), location: str('City, or Remote. Several are fine: "New York, Seattle or Remote"'), locations: { type: "array", items: { type: "string" }, description: 'Every place this one application covers, favorite first, e.g. ["New York", "Austin, TX", "Remote"]. Use this instead of location when there is more than one.' }, comp: str("Compensation range"), appliedAt: str("Applied date YYYY-MM-DD"), nextDate: str("Next interview or deadline YYYY-MM-DD"), contact: str("Recruiter or hiring manager"), rounds: { type: "array", items: roundSchema, description: "Rounds in order. Replaces the existing list when given." } }, ["company", "role"]),
    run: async (a) => {
      const d = await load();
      d.positions ||= [];
      let p = a.id && d.positions.find((x) => x.id === a.id);
      const isNew = !p;
      if (!p) {
        p = { id: uid(), created: Date.now(), rounds: [], history: [] };
        d.positions.unshift(p);
      }
      const prevStage = p.stage;
      const nextStage = a.stage != null ? normStage(a.stage) : p.stage || "applied";
      Object.assign(p, {
        company: a.company ?? p.company,
        role: a.role ?? p.role,
        job: a.jobDescription ?? p.job,
        notes: a.notes ?? p.notes,
        stage: nextStage,
        url: a.url ?? p.url,
        site: a.site ?? p.site,
        comp: a.comp ?? p.comp,
        appliedAt: a.appliedAt ?? p.appliedAt ?? (nextStage === "applied" ? todayISO() : void 0),
        nextDate: a.nextDate ?? p.nextDate,
        contact: a.contact ?? p.contact,
        updatedAt: Date.now()
      });
      if (a.locations?.length) setLocations(p, a.locations);
      else if (a.location != null) setLocations(p, a.location);
      else fixLocations(p);
      if (isNew || prevStage && prevStage !== nextStage) {
        p.history ||= [];
        p.history.push({ at: Date.now(), stage: nextStage });
      }
      if (a.rounds) p.rounds = a.rounds.map((r, i) => ({ id: p.rounds[i]?.id || uid(), sessions: p.rounds[i]?.sessions || [], ...checkRound(r) }));
      await save(d);
      return p;
    }
  },
  relay_log_application: {
    description: 'Quickly log a new job application (company, role, optional URL/location/comp/JD/notes/date). Defaults stage to "applied" and appliedAt to today.',
    input: S({ company: str("Company"), role: str("Role title"), url: str("Posting URL"), location: str("City, or Remote. Several are fine"), locations: { type: "array", items: { type: "string" }, description: "Every place it covers, favorite first" }, comp: str("Comp range"), stage: str("Default: applied"), appliedAt: str("YYYY-MM-DD, default today"), nextDate: str("Deadline or next interview YYYY-MM-DD"), contact: str("Recruiter/contact"), jobDescription: str("Posting text"), notes: str("Notes") }, ["company", "role"]),
    run: async (a) => TOOLS.relay_save_position.run({ ...a, stage: a.stage || "applied", appliedAt: a.appliedAt || todayISO() })
  },
  relay_advance_position: {
    description: "Advance a tracked job application to the next pipeline stage (or set a specific stage: applied, interviewing, offer or rejected). Records stage history.",
    input: S({ position: str("Position id or company name"), stage: str("Optional target stage; omit to advance one step"), note: str("Optional note for history"), nextDate: str("Optional upcoming interview/deadline YYYY-MM-DD") }, ["position"]),
    run: async (a) => {
      const d = await load(), p = findPos(d, a.position);
      if (!p) throw Error("No matching position: " + a.position);
      const target = a.stage ? normStage(a.stage) : nextStageOf(p.stage);
      if (!target) throw Error(`${p.company} is already at "${p.stage}". Pass an explicit stage to change it.`);
      p.stage = target;
      if (target === "applied" && !p.appliedAt) p.appliedAt = todayISO();
      if (a.nextDate) p.nextDate = a.nextDate;
      if (a.note) p.notes = p.notes ? `${p.notes}
${a.note}` : a.note;
      p.history ||= [];
      p.history.push({ at: Date.now(), stage: target, ...a.note ? { note: a.note } : {} });
      p.updatedAt = Date.now();
      await save(d);
      return p;
    }
  },
  relay_add_round: {
    description: "Add one interview round to an existing position (e.g. the next round the recruiter just scheduled).",
    input: S({ positionId: str("Position id"), ...roundSchema.properties }, ["positionId", "track"]),
    run: async (a) => {
      const d = await load(), p = (d.positions || []).find((x) => x.id === a.positionId);
      if (!p) throw Error("No such position");
      const r = { id: uid(), sessions: [], ...checkRound(a) };
      delete r.positionId;
      p.rounds.push(r);
      await save(d);
      return p;
    }
  },
  relay_add_story: {
    description: "Add a STAR story to the story bank. Write it in the user\u2019s voice from what they told you; do not invent facts. Tags are competencies.",
    input: S({ title: str("Short title"), situation: str(""), task: str(""), action: str("What they personally did"), result: str("Concrete outcome, numbers if any"), learning: str(""), tags: { type: "array", items: { type: "string", enum: COMPETENCIES } } }, ["title"]),
    run: async (a) => {
      const d = await load();
      d.stories ||= [];
      const s = { id: uid(), title: a.title, s: a.situation || "", t: a.task || "", a: a.action || "", r: a.result || "", l: a.learning || "", tags: a.tags || [] };
      d.stories.push(s);
      await save(d);
      return s;
    }
  },
  relay_add_questions_to_ask: {
    description: "Add questions the user can ask interviewers at the end.",
    input: S({ questions: { type: "array", items: { type: "string" } } }, ["questions"]),
    run: async (a) => {
      const d = await load();
      d.asks = [...d.asks || [], ...a.questions];
      await save(d);
      return d.asks;
    }
  },
  relay_list_sessions: {
    description: "Past practice sessions, newest first, with ids, type, date, length, score and position/round.",
    input: S({ limit: num("Default 20") }),
    run: async (a) => ((await load()).sessions || []).slice(0, a.limit || 20)
  },
  relay_get_session: {
    description: 'One session in full: transcript, metrics, final code, doc, whiteboard summary, checklist, coach notes and saved feedback. Use id "latest" for the most recent.',
    input: S({ id: str('Session id or "latest"') }, ["id"]),
    run: async (a) => {
      const r = await session(a.id);
      const { boardPng, codeTimeline, board, ...rest } = r;
      return { ...rest, transcriptText: transcript(r), metrics: r.metrics || analyze(r.transcript || [], r.seconds) };
    }
  },
  relay_grading_request: {
    description: "The grading instructions, rubric and material for a session. Grade it yourself, then call relay_save_feedback with the JSON.",
    input: S({ id: str('Session id or "latest"') }, ["id"]),
    run: async (a) => {
      const r = await session(a.id);
      return feedbackPrompt(r, track(r.track), transcript(r));
    }
  },
  relay_save_feedback: {
    description: "Save graded feedback for a session so it shows in Relay\u2019s review and progress charts. feedback must follow the JSON shape from relay_grading_request (overall, verdict, summary, scores{id:{score,evidence,improve}}, strengths, fixes, moments, betterAnswer, drills).",
    input: S({ id: str('Session id or "latest"'), feedback: { type: "object" } }, ["id", "feedback"]),
    run: async (a) => {
      const r = await session(a.id), f = typeof a.feedback === "string" ? parseFeedback(a.feedback) : a.feedback;
      if (!f.scores) throw Error("feedback.scores is required");
      r.feedback = { ...f, at: Date.now() };
      await writeFile(`${DIR}/session-${r.id}.json`, JSON.stringify(r));
      const d = await load(), s = d.sessions.find((x) => x.id === r.id);
      if (s) {
        s.scores = Object.fromEntries(Object.entries(f.scores).map(([k, v]) => [k, +v.score]));
        s.overall = +(f.overall ?? Object.values(s.scores).reduce((x, y) => x + y, 0) / Object.keys(s.scores).length);
      }
      await save(d);
      return { saved: true, overall: s?.overall };
    }
  }
};
function checkRound(r) {
  if (!TRACKS.some((t) => t.id === r.track)) throw Error(`Unknown interview type "${r.track}". Use relay_list_interview_types.`);
  return { track: r.track, title: r.title || track(r.track).name, minutes: r.minutes || track(r.track).minutes, focus: r.focus || "" };
}
function mcp() {
  const send = (m) => process.stdout.write(JSON.stringify(m) + "\n");
  let buf = "";
  process.stdin.on("data", async (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        continue;
      }
      if (m.id === void 0) continue;
      const reply = (result2) => send({ jsonrpc: "2.0", id: m.id, result: result2 }), error = (code, message) => send({ jsonrpc: "2.0", id: m.id, error: { code, message } });
      try {
        if (m.method === "initialize") reply({ protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "relay", version: package_default.version }, instructions: "Relay is the user\u2019s local mock-interview app. Use these tools to set up positions and interview rounds from job postings, fill in their profile and STAR stories, and read or grade their practice sessions. Call relay_overview first." });
        else if (m.method === "tools/list") reply({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.description, inputSchema: t.input })) });
        else if (m.method === "tools/call") {
          const t = TOOLS[m.params?.name];
          if (!t) return error(-32602, "Unknown tool");
          try {
            const out = await t.run(m.params.arguments || {});
            reply({ content: [{ type: "text", text: typeof out === "string" ? out : JSON.stringify(out, null, 1) }] });
          } catch (e) {
            reply({ content: [{ type: "text", text: "Error: " + e.message }], isError: true });
          }
        } else if (m.method === "ping") reply({});
        else error(-32601, "Method not found");
      } catch (e) {
        error(-32603, e.message);
      }
    }
  });
}
var [cmd, ...args] = process.argv.slice(2);
var print = (x) => console.log(typeof x === "string" ? x : JSON.stringify(x, null, 2));
function parseFlags(list) {
  const pos = [], flags = {};
  for (let i = 0; i < list.length; i++) {
    if (list[i].startsWith("--")) {
      const k = list[i].slice(2);
      flags[k] = list[i + 1] && !list[i + 1].startsWith("--") ? list[++i] : true;
    } else pos.push(list[i]);
  }
  return { pos, flags };
}
var cli = {
  mcp,
  async status() {
    const o = await TOOLS.relay_overview.run({});
    print({ profile: o.profile, positions: o.positions.map((p) => `${p.company} \xB7 ${p.role} [${p.stage || "applied"}] (${(p.rounds || []).length} rounds)`), sessions: o.recentSessions.length, stories: o.stories.length });
  },
  async track() {
    const list = (await load()).positions || [];
    if (!list.length) return console.log('No applications tracked yet. Try: relay apply "Company" "Role"');
    const counts = {};
    for (const p of list) {
      const s = normStage(p.stage);
      counts[s] = (counts[s] || 0) + 1;
    }
    console.log(`Applications (${list.length}): ` + Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(" \xB7 "));
    for (const p of list) {
      const done = (p.rounds || []).filter((r) => r.sessions?.length).length;
      const next = p.nextDate ? `  next ${p.nextDate}` : "";
      const loc = locationText(fixLocations(p)) ? `  (${locationText(p)})` : "";
      console.log(`  ${(p.stage || "applied").padEnd(17)} ${p.company} \xB7 ${p.role}${loc}${next}  [${done}/${(p.rounds || []).length} rounds]  id:${p.id}`);
    }
  },
  async apply() {
    const { pos, flags } = parseFlags(args);
    if (!pos[0] || !pos[1]) throw Error('Usage: relay apply <company> <role> [--url U] [--location "L1, L2 or L3"] [--comp C] [--stage S] [--date YYYY-MM-DD] [--next YYYY-MM-DD] [--contact C] [--note N]');
    const p = await TOOLS.relay_log_application.run({ company: pos[0], role: pos[1], url: flags.url, location: flags.location, comp: flags.comp, stage: flags.stage, appliedAt: flags.date, nextDate: flags.next, contact: flags.contact, notes: flags.note });
    console.log(`Logged ${p.company} \xB7 ${p.role} [${p.stage}] (id: ${p.id})`);
  },
  async advance() {
    const { pos, flags } = parseFlags(args);
    if (!pos[0]) throw Error("Usage: relay advance <id-or-company> [stage] [--note N] [--date YYYY-MM-DD]");
    const p = await TOOLS.relay_advance_position.run({ position: pos[0], stage: pos[1], note: flags.note, nextDate: flags.date });
    console.log(`${p.company} \xB7 ${p.role} \u2192 ${p.stage}`);
  },
  async positions() {
    for (const p of (await load()).positions || []) {
      console.log(`${p.id}  [${p.stage || "applied"}]  ${p.company} \xB7 ${p.role}${p.nextDate ? "  (next " + p.nextDate + ")" : ""}`);
      (p.rounds || []).forEach((r, i) => console.log(`   ${i + 1}. ${r.title} [${r.track}, ${r.minutes} min] ${r.sessions?.length ? "\u2713 practiced " + r.sessions.length + "\xD7" : ""}`));
    }
  },
  async sessions() {
    for (const s of await TOOLS.relay_list_sessions.run({})) console.log(`${s.id}  ${new Date(s.date).toLocaleString()}  ${s.title}  ${Math.round(s.seconds / 60)} min  ${s.overall ? s.overall.toFixed(1) + "/4" : ""}`);
  },
  async types() {
    for (const t of TRACKS) console.log(`${t.id.padEnd(12)} ${t.name} (${t.minutes} min)`);
  },
  async grade() {
    print(await TOOLS.relay_grading_request.run({ id: args[0] || "latest" }));
  },
  async feedback() {
    let s = "";
    for await (const c of process.stdin) s += c;
    print(await TOOLS.relay_save_feedback.run({ id: args[0] || "latest", feedback: parseFeedback(s) }));
  },
  async connect() {
    const { pos, flags } = parseFlags(args);
    if (flags.status) {
      const apps = status();
      if (flags.json) return print(JSON.stringify({ apps, command: commandAdded(), server: server(), shim: shimPath }));
      for (const a of apps) console.log(`  ${a.connected === "yes" ? "\u2713" : a.connected === "old" ? "!" : "\xB7"} ${a.name.padEnd(26)} ${a.connected === "yes" ? "connected" : a.connected === "old" ? "needs an update: relay connect " + a.id : a.found ? "relay connect " + a.id : "not on this computer"}`);
      return;
    }
    const done = connect(pos);
    if (flags.json) return print(JSON.stringify(done));
    if (!done.length) return console.log("No AI apps found. Install Claude, ChatGPT or Gemini, then run this again.");
    for (const r of done) console.log(`${r.ok ? "\u2713" : "\u2717"} ${r.name}: ${r.message}`);
    if (done.some((r) => r.ok)) console.log("\nThen try: \u201CAdd this job to Relay and set up my interviews: \u2026\u201D");
    else process.exitCode = 1;
  },
  async "install-command"() {
    print(addCommand());
  },
  async version() {
    print(package_default.version);
  },
  async help() {
    console.log(`relay \u2014 Relay job tracker & mock interviews from the command line
  relay connect [app]                   add Relay to your AI apps (claude, claude-code, codex, antigravity, gemini)
  relay connect --status                see which ones have it
  relay status                          profile, positions, counts
  relay track                           application pipeline summary
  relay apply <company> <role> [flags]  log a new job application
  relay advance <id|company> [stage]    advance an application stage
  relay positions                       positions and their rounds
  relay sessions                        past sessions
  relay types                           interview types
  relay grade [id]                      print grading request (default: latest)
  relay feedback [id]                   read graded JSON on stdin and save it
  relay mcp                             run as an MCP server (stdio)`);
  }
};
Promise.resolve().then(() => (cli[cmd] || (["-v", "--version"].includes(cmd) ? cli.version : cli.help))()).catch((e) => {
  console.error(e.message);
  process.exit(1);
});

// js/app.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getFirestore, doc, setDoc, getDoc, updateDoc,
  collection, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

/** 1) FIREBASE CONFIG (paste yours here) **/
const firebaseConfig = {
  // apiKey: "…",
  // authDomain: "…",
  // projectId: "…",
  // storageBucket: "…",
  // messagingSenderId: "…",
  // appId: "…"
};

/** Safe Firebase init: do NOT crash if config missing */
let db = null;
const hasFirebaseConfig =
  firebaseConfig &&
  typeof firebaseConfig === "object" &&
  !!firebaseConfig.projectId &&
  !!firebaseConfig.apiKey;

if (!hasFirebaseConfig) {
  console.warn("Firebase config missing. Paste firebaseConfig into js/app.js.");
} else {
  const app = initializeApp(firebaseConfig);
  db = getFirestore(app);
}

/** 2) GAME DATA **/
const PIECES = [
  { id: "puzzle", emoji: "🧩", name: "Puzzle", color: "var(--mint)" },
  { id: "hat", emoji: "🤠", name: "Hat", color: "var(--peach)" },
  { id: "star", emoji: "⭐", name: "Star", color: "var(--butter)" },
  { id: "bill", emoji: "💵", name: "$100", color: "var(--sky)" },
];

const MODES = {
  external: { label: "External Voice", icon: "🌍", desc: "Clarity + trust. What does a family need to understand?" },
  data: { label: "Data Analyst", icon: "📊", desc: "Evidence + uncertainty. What makes this defensible?" },
  product: { label: "Product", icon: "📦", desc: "Action + outcomes. What would you change & measure?" }
};

const SCENARIOS = [
  {
    title: "Pricing Confusion", mode: "external",
    text: "Families can’t tell what’s included in packages online. Complaints mention hidden add-ons and confusing terms.",
    options: [
      { q: "What do families think they’re buying vs. what’s actually included?", fit: { external: 2, data: 1, product: 1 } },
      { q: "How do package prices distribute by region/provider and add-ons?", fit: { external: 1, data: 2, product: 1 } },
      { q: "Where do users abandon comparison, and what info is missing?", fit: { external: 1, data: 1, product: 2 } },
    ]
  },
  {
    title: "Cremation Trend Spike", mode: "data",
    text: "Direct cremation requests rose sharply. Unsure if seasonal, economic, competitive, or reporting artifact.",
    options: [
      { q: "Is the spike real? Trend over time by region/type with confidence checks?", fit: { external: 1, data: 2, product: 1 } },
      { q: "How do we explain the change without assumptions or alarmism?", fit: { external: 2, data: 1, product: 1 } },
      { q: "Which part of the flow to adjust first and what metric should change?", fit: { external: 1, data: 1, product: 2 } },
    ]
  },
  {
    title: "Drop-Off in Flow", mode: "product",
    text: "Online arrangement tool drops halfway through. Might be too many choices or confusing required fields.",
    options: [
      { q: "Where is drop-off, what hypothesis explains it, and what experiment first?", fit: { external: 1, data: 1, product: 2 } },
      { q: "Which fields confuse families, and what language reduces intimidation?", fit: { external: 2, data: 1, product: 1 } },
      { q: "Are funnel events defined correctly and how confident is the measurement?", fit: { external: 1, data: 2, product: 1 } },
    ]
  },
  {
    title: "Equity & Access", mode: "external",
    text: "Partners say low-income families struggle to access affordable options; data is partial and sensitive.",
    options: [
      { q: "What barriers do families face and which steps are hardest/confusing?", fit: { external: 2, data: 1, product: 1 } },
      { q: "What measurable differences exist by neighborhood income proxies?", fit: { external: 1, data: 2, product: 1 } },
      { q: "What quick change could improve access and how will we validate impact?", fit: { external: 1, data: 1, product: 2 } },
    ]
  },
  {
    title: "Data Reliability Alarm", mode: "data",
    text: "Internal records don’t match public death records. Leadership wants a report tomorrow; merge may be flawed.",
    options: [
      { q: "Mismatch rate + failure modes (names/dates/IDs) + confidence per metric?", fit: { external: 1, data: 2, product: 1 } },
      { q: "What’s safe to communicate now and what disclaimers are needed?", fit: { external: 2, data: 1, product: 1 } },
      { q: "Minimum fix to prevent future mismatches + rollback plan?", fit: { external: 1, data: 1, product: 2 } },
    ]
  }
];

// Candyland positions (host board)
const SQUARES = [
  { x: 14, y: 75 },
  { x: 72, y: 55 },
  { x: 45, y: 170 },
  { x: 80, y: 245 },
  { x: 24, y: 315 }
];

const BLOCKS_BETWEEN = 5;
const BLOCK_COLORS = [
  "rgba(255, 212, 90, .88)",
  "rgba(99, 169, 232, .78)",
  "rgba(111, 211, 166, .84)",
  "rgba(255, 157, 136, .82)",
  "rgba(200, 170, 255, .74)",
];

function uid() {
  return Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2);
}
function roomCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}
function pointsFor(option, modeKey) {
  return option.fit?.[modeKey] ?? 0;
}
function modeLabel(modeKey) {
  const m = MODES[modeKey];
  return `${m.icon} ${m.label}`;
}
function segPoints(a, b, n) {
  const pts = [];
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return pts;
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function requireFirebase() {
  if (!db) {
    alert("Firebase is not configured yet.\n\nPaste your firebaseConfig into js/app.js (Firebase Console → Project settings → Web app config).");
    throw new Error("Firebase config missing");
  }
}

/** 3) HOST LOGIC **/
async function hostInit() {
  requireFirebase();

  const els = {
    roomCode: document.getElementById("roomCode"),
    codeBig: document.getElementById("codeBig"),
    playerLink: document.getElementById("playerLink"),
    copyBtn: document.getElementById("copyBtn"),
    newRoomBtn: document.getElementById("newRoomBtn"),
    endRoomBtn: document.getElementById("endRoomBtn"),

    scoreA: document.getElementById("scoreA"),
    scoreB: document.getElementById("scoreB"),
    roundPill: document.getElementById("roundPill"),
    modeBadge: document.getElementById("modeBadge"),
    modeDesc: document.getElementById("modeDesc"),

    path: document.getElementById("path"),
    voteA: document.getElementById("voteA"),
    voteB: document.getElementById("voteB"),

    revealBtn: document.getElementById("revealBtn"),
    nextBtn: document.getElementById("nextBtn"),
    feedback: document.getElementById("feedback"),
  };

  // Guard: if host elements missing, don't crash
  if (!els.newRoomBtn || !els.path) {
    console.log("Not on host page; skipping hostInit.");
    return;
  }

  let activeRoom = null;
  let unsubRoom = null;
  let unsubVotes = null;

  let tokenA = null, tokenB = null;
  let squareEls = [];

  function setUI(room) {
    els.roomCode.textContent = room?.code ?? "—";
    els.codeBig.textContent = room?.code ?? "—";
    els.scoreA.textContent = room?.scoreA ?? 0;
    els.scoreB.textContent = room?.scoreB ?? 0;
    els.roundPill.textContent = `${(room?.roundIdx ?? -1) + 1}/5`;

    if (room) {
      const scen = SCENARIOS[room.roundIdx] ?? null;
      if (scen) {
        els.modeBadge.textContent = `${MODES[scen.mode].icon} ${MODES[scen.mode].label}`;
        els.modeDesc.textContent = MODES[scen.mode].desc;
      } else {
        els.modeBadge.textContent = "—";
        els.modeDesc.textContent = "—";
      }

      const base = location.origin + "/Data-Presentation-Game/"; // repo-absolute for your site
      els.playerLink.textContent = `${base}play.html?room=${room.code}`;
    } else {
      els.playerLink.textContent = "—";
    }
  }

  function renderBoard() {
    els.path.innerHTML = "";
    squareEls = [];

    // blocks between squares
    for (let i = 0; i < SQUARES.length - 1; i++) {
      const between = segPoints(SQUARES[i], SQUARES[i + 1], BLOCKS_BETWEEN);
      between.forEach((p, k) => {
        const b = document.createElement("div");
        b.className = "block";
        b.style.left = `${p.x}%`;
        b.style.top = `${p.y}px`;
        b.style.background = BLOCK_COLORS[(i + k) % BLOCK_COLORS.length];
        els.path.appendChild(b);
      });
    }

    // squares
    for (let i = 0; i < 5; i++) {
      const scen = SCENARIOS[i];
      const sq = document.createElement("div");
      sq.className = "square";
      sq.style.left = `${SQUARES[i].x}%`;
      sq.style.top = `${SQUARES[i].y}px`;

      const tint =
        scen.mode === "external" ? "rgba(255, 212, 90, .95)" :
        scen.mode === "data" ? "rgba(99, 169, 232, .85)" :
          "rgba(255, 157, 136, .85)";
      sq.style.background = `linear-gradient(180deg, ${tint}, rgba(255,255,255,.25))`;

      sq.innerHTML = `
        <div>
          <span>Round ${i + 1}</span>
          <strong>${scen.title}</strong>
        </div>
        <div class="icon">${MODES[scen.mode].icon}</div>
      `;
      els.path.appendChild(sq);
      squareEls.push(sq);
    }

    tokenA = document.createElement("div");
    tokenB = document.createElement("div");
    tokenA.className = "token";
    tokenB.className = "token";
    tokenA.textContent = "🧩";
    tokenB.textContent = "⭐";
    tokenA.style.background = "var(--mint)";
    tokenB.style.background = "var(--peach)";
    els.path.appendChild(tokenA);
    els.path.appendChild(tokenB);

    tokenA.style.left = "6%"; tokenA.style.top = "45px";
    tokenB.style.left = "6%"; tokenB.style.top = "105px";
  }

  async function hopToRound(roundIdx) {
    if (!tokenA || !tokenB) return;

    squareEls.forEach((sq, i) => sq.classList.toggle("active", i === roundIdx));

    const from = roundIdx === 0 ? { x: 6, y: SQUARES[0].y } : SQUARES[roundIdx - 1];
    const to = SQUARES[roundIdx];
    const steps = [...segPoints(from, to, BLOCKS_BETWEEN), to];

    const offset = 18;
    for (const p of steps) {
      tokenA.classList.remove("hop"); tokenB.classList.remove("hop");
      void tokenA.offsetWidth; void tokenB.offsetWidth;

      tokenA.style.left = `${p.x - 2}%`;
      tokenA.style.top = `${p.y - offset}px`;
      tokenB.style.left = `${p.x + 2}%`;
      tokenB.style.top = `${p.y + offset}px`;

      tokenA.classList.add("hop");
      tokenB.classList.add("hop");
      await sleep(140);
    }
  }

  function summarizeVotes(votes, roundIdx) {
    const cur = votes.filter(v => v.roundIdx === roundIdx);
    const counts = (team) => {
      const c = [0, 0, 0];
      cur.filter(v => v.team === team).forEach(v => {
        if (v.choiceIdx >= 0 && v.choiceIdx < 3) c[v.choiceIdx]++;
      });
      return c;
    };
    const a = counts("A");
    const b = counts("B");
    const fmt = (c) => `1️⃣ ${c[0]} · 2️⃣ ${c[1]} · 3️⃣ ${c[2]}`;
    return { aText: fmt(a), bText: fmt(b), aCounts: a, bCounts: b };
  }

  function pickWinner(counts) {
    const max = Math.max(...counts);
    if (max === 0) return null;
    const idxs = counts.map((v, i) => ({ v, i })).filter(x => x.v === max).map(x => x.i);
    return idxs.length === 1 ? idxs[0] : null;
  }

  async function attachRoom(code) {
    unsubRoom?.(); unsubVotes?.();
    activeRoom = code;

    const roomRef = doc(db, "rooms", code);

    unsubRoom = onSnapshot(roomRef, async (snap) => {
      if (!snap.exists()) {
        els.feedback.textContent = "Room ended.";
        els.revealBtn.disabled = true;
        els.nextBtn.disabled = true;
        setUI(null);
        return;
      }

      const room = snap.data();
      setUI(room);

      if (!tokenA) renderBoard();
      await hopToRound(room.roundIdx);

      els.revealBtn.disabled = room.phase !== "voting";
      els.nextBtn.disabled = room.phase !== "reveal";
      els.feedback.textContent =
        room.phase === "voting"
          ? "Waiting for votes. Click Reveal when ready."
          : "Revealed. Click Next Round to continue.";
    });

    const votesRef = collection(db, "rooms", code, "votes");
    unsubVotes = onSnapshot(votesRef, async (qs) => {
      const votes = qs.docs.map(d => d.data());
      const roomSnap = await getDoc(doc(db, "rooms", code));
      if (!roomSnap.exists()) return;

      const room = roomSnap.data();
      const s = summarizeVotes(votes, room.roundIdx);
      els.voteA.textContent = s.aText;
      els.voteB.textContent = s.bText;
    });
  }

  async function createRoom() {
    const code = roomCode();
    const roomRef = doc(db, "rooms", code);
    await setDoc(roomRef, {
      code,
      createdAt: serverTimestamp(),
      roundIdx: 0,
      phase: "voting",
      scoreA: 0,
      scoreB: 0
    });
    setUI({ code, roundIdx: 0, phase: "voting", scoreA: 0, scoreB: 0 });
    renderBoard();
    await attachRoom(code);
  }

  els.newRoomBtn.addEventListener("click", createRoom);

  els.endRoomBtn.addEventListener("click", async () => {
    if (!activeRoom) return;
    await updateDoc(doc(db, "rooms", activeRoom), { ended: true });
    unsubRoom?.(); unsubVotes?.();
    activeRoom = null;
    setUI(null);
    els.path.innerHTML = "";
  });

  els.copyBtn.addEventListener("click", async () => {
    const t = els.codeBig.textContent;
    if (t && t !== "—") await navigator.clipboard.writeText(t);
  });

  els.revealBtn.addEventListener("click", async () => {
    if (!activeRoom) return;
    const roomSnap = await getDoc(doc(db, "rooms", activeRoom));
    if (!roomSnap.exists()) return;
    const room = roomSnap.data();

    // read votes for this round (snapshot once)
    const votesRef = collection(db, "rooms", activeRoom, "votes");
    const votesSnap = await new Promise((resolve) => {
      const unsub = onSnapshot(votesRef, (qs) => {
        unsub();
        resolve(qs.docs.map(d => d.data()));
      });
    });

    const scen = SCENARIOS[room.roundIdx];
    const cur = votesSnap.filter(v => v.roundIdx === room.roundIdx);

    const aCounts = [0, 0, 0], bCounts = [0, 0, 0];
    cur.forEach(v => {
      if (v.team === "A") aCounts[v.choiceIdx] = (aCounts[v.choiceIdx] || 0) + 1;
      if (v.team === "B") bCounts[v.choiceIdx] = (bCounts[v.choiceIdx] || 0) + 1;
    });

    const pickA = pickWinner(aCounts);
    const pickB = pickWinner(bCounts);

    const ptsA = pickA == null ? 0 : pointsFor(scen.options[pickA], scen.mode);
    const ptsB = pickB == null ? 0 : pointsFor(scen.options[pickB], scen.mode);

    await updateDoc(doc(db, "rooms", activeRoom), {
      phase: "reveal",
      scoreA: (room.scoreA || 0) + ptsA,
      scoreB: (room.scoreB || 0) + ptsB,
      reveal: {
        roundIdx: room.roundIdx,
        lens: scen.mode,
        teamA: { pick: pickA, points: ptsA },
        teamB: { pick: pickB, points: ptsB }
      }
    });

    els.feedback.innerHTML =
      `<b>Reveal:</b> Lens = <b>${modeLabel(scen.mode)}</b><br>
       Team A pick: ${pickA == null ? "TIE/NO VOTES" : `Option ${pickA + 1}`} (+${ptsA})<br>
       Team B pick: ${pickB == null ? "TIE/NO VOTES" : `Option ${pickB + 1}`} (+${ptsB})`;
  });

  els.nextBtn.addEventListener("click", async () => {
    if (!activeRoom) return;
    const roomRef = doc(db, "rooms", activeRoom);
    const snap = await getDoc(roomRef);
    if (!snap.exists()) return;
    const room = snap.data();

    const next = room.roundIdx + 1;
    if (next >= SCENARIOS.length) {
      await updateDoc(roomRef, { phase: "done" });
      els.feedback.textContent = "Game over!";
      els.revealBtn.disabled = true;
      els.nextBtn.disabled = true;
      return;
    }

    await updateDoc(roomRef, { roundIdx: next, phase: "voting", reveal: null });
  });
}

/** 4) PLAYER LOGIC **/
async function playerInit() {
  requireFirebase();

  const els = {
    joinPanel: document.getElementById("joinPanel"),
    setupPanel: document.getElementById("setupPanel"),
    votePanel: document.getElementById("votePanel"),

    roomInput: document.getElementById("roomInput"),
    joinBtn: document.getElementById("joinBtn"),
    roomPill: document.getElementById("roomPill"),
    youPill: document.getElementById("youPill"),

    teamA: document.getElementById("teamA"),
    teamB: document.getElementById("teamB"),
    tokenGrid: document.getElementById("tokenGrid"),
    saveSetupBtn: document.getElementById("saveSetupBtn"),
    setupHint: document.getElementById("setupHint"),

    voteTitle: document.getElementById("voteTitle"),
    voteMode: document.getElementById("voteMode"),
    voteStatus: document.getElementById("voteStatus"),
    scenarioText: document.getElementById("scenarioText"),
    choices: document.getElementById("choices"),
    submitVoteBtn: document.getElementById("submitVoteBtn"),
    voteHint: document.getElementById("voteHint"),
  };

  // Guard: if player elements missing, don't crash
  if (!els.joinBtn || !els.roomInput) {
    console.log("Not on player page; skipping playerInit.");
    return;
  }

  const playerId = localStorage.getItem("tla_playerId") || uid();
  localStorage.setItem("tla_playerId", playerId);

  let roomCodeVal = null;
  let team = null;
  let token = null;
  let selectedChoice = null;
  let currentRoundIdx = null;
  let unsubRoom = null;

  const params = new URLSearchParams(location.search);
  const preRoom = params.get("room");
  if (preRoom && els.roomInput) {
    els.roomInput.value = preRoom.toUpperCase();
  }

  function show(panel) {
    els.joinPanel.style.display = panel === "join" ? "block" : "none";
    els.setupPanel.style.display = panel === "setup" ? "block" : "none";
    els.votePanel.style.display = panel === "vote" ? "block" : "none";
  }

  function renderTokens() {
    els.tokenGrid.innerHTML = "";
    PIECES.forEach(p => {
      const b = document.createElement("button");
      b.className = "tokenBtn";
      b.type = "button";
      b.innerHTML = `<div class="ico" style="background:${p.color}">${p.emoji}</div><div>${p.name}</div>`;
      b.addEventListener("click", () => {
        token = p.id;
        [...els.tokenGrid.children].forEach(x => x.classList.remove("selected"));
        b.classList.add("selected");
        updateSetupBtn();
      });
      els.tokenGrid.appendChild(b);
    });
  }

  function updateSetupBtn() {
    const ok = !!team && !!token;
    els.saveSetupBtn.disabled = !ok;
    els.setupHint.textContent = ok ? "Ready — Save to continue." : "Choose a team and a token.";
  }

  async function joinRoom(code) {
    code = code.toUpperCase().trim();
    const roomRef = doc(db, "rooms", code);
    const snap = await getDoc(roomRef);

    if (!snap.exists()) {
      alert("Room not found. Check the code.");
      return;
    }

    roomCodeVal = code;
    els.roomPill.textContent = code;

    show("setup");
    renderTokens();

    unsubRoom?.();
    unsubRoom = onSnapshot(roomRef, (rs) => {
      if (!rs.exists()) {
        els.voteStatus.textContent = "Room ended";
        return;
      }
      const room = rs.data();
      if (room.ended) {
        els.voteStatus.textContent = "Room ended";
        return;
      }
      if (!team || !token) return;

      show("vote");

      currentRoundIdx = room.roundIdx;
      const scen = SCENARIOS[room.roundIdx];

      els.voteTitle.textContent = `Round ${room.roundIdx + 1} of 5`;
      els.voteMode.textContent = `Lens: ${modeLabel(scen.mode)}`;
      els.scenarioText.textContent = scen.text;

      if (room.phase === "voting") {
        els.voteStatus.textContent = "Voting";
        renderChoices(scen);
      } else if (room.phase === "reveal") {
        els.voteStatus.textContent = "Revealed";
        els.submitVoteBtn.disabled = true;
        els.voteHint.textContent = "Waiting for next round…";
      } else if (room.phase === "done") {
        els.voteStatus.textContent = "Done";
      }
    });
  }

  function renderChoices(scen) {
    els.choices.innerHTML = "";
    selectedChoice = null;
    els.submitVoteBtn.disabled = true;
    els.voteHint.textContent = "Pick one option.";

    const tileBg = (modeKey, idx) => {
      const palettes = {
        external: ["rgba(255,212,90,.40)", "rgba(99,169,232,.25)", "rgba(111,211,166,.25)"],
        data: ["rgba(99,169,232,.30)", "rgba(111,211,166,.25)", "rgba(255,157,136,.22)"],
        product: ["rgba(255,157,136,.28)", "rgba(255,212,90,.25)", "rgba(99,169,232,.22)"]
      };
      return (palettes[modeKey] || palettes.external)[idx % 3];
    };

    scen.options.forEach((opt, idx) => {
      const c = document.createElement("button");
      c.className = "choice";
      c.type = "button";
      c.style.background = `linear-gradient(180deg, ${tileBg(scen.mode, idx)}, rgba(255,255,255,.78))`;
      c.innerHTML = `<div>${opt.q}</div><small>Tap to select</small>`;
      c.addEventListener("click", () => {
        selectedChoice = idx;
        [...els.choices.children].forEach(x => x.classList.remove("selected"));
        c.classList.add("selected");
        els.submitVoteBtn.disabled = false;
      });
      els.choices.appendChild(c);
    });
  }

  els.joinBtn.addEventListener("click", () => joinRoom(els.roomInput.value));

  els.teamA.addEventListener("click", () => {
    team = "A";
    els.teamA.classList.add("host");
    els.teamB.classList.remove("host");
    updateSetupBtn();
  });

  els.teamB.addEventListener("click", () => {
    team = "B";
    els.teamB.classList.add("host");
    els.teamA.classList.remove("host");
    updateSetupBtn();
  });

  els.saveSetupBtn.addEventListener("click", async () => {
    if (!roomCodeVal || !team || !token) return;
    const p = PIECES.find(x => x.id === token);
    els.youPill.textContent = `Team ${team} ${p?.emoji ?? ""}`;

    await setDoc(doc(db, "rooms", roomCodeVal, "players", playerId), {
      playerId, team, token, joinedAt: serverTimestamp()
    });

    show("vote");
  });

  els.submitVoteBtn.addEventListener("click", async () => {
    if (selectedChoice == null || !roomCodeVal || currentRoundIdx == null) return;

    els.submitVoteBtn.disabled = true;
    els.voteHint.textContent = "Submitted ✅";

    await setDoc(doc(db, "rooms", roomCodeVal, "votes", `${currentRoundIdx}_${playerId}`), {
      playerId, team, token,
      roundIdx: currentRoundIdx,
      choiceIdx: selectedChoice,
      ts: serverTimestamp()
    });
  });

  show("join");
}

/** 5) ROUTE SAFELY (no window.__ROLE__) **/
function isHostPage() {
  return !!(document.getElementById("newRoomBtn") && document.getElementById("path"));
}
function isPlayerPage() {
  return !!(document.getElementById("joinBtn") && document.getElementById("roomInput"));
}

const page = (location.pathname.split("/").pop() || "").toLowerCase();

try {
  if (page.includes("host") && isHostPage()) {
    hostInit();
  } else if (page.includes("play") && isPlayerPage()) {
    playerInit();
  } else {
    console.log("app.js loaded on landing/unknown page; skipping init.");
  }
} catch (err) {
  console.error(err);
}

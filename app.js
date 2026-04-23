import express from "express";
import fetch from "node-fetch";
import cookieParser from "cookie-parser";
import OBSWebSocket from "obs-websocket-js";

const app = express();
const PORT = 3000;

// 🔑 PUT YOUR NEW API KEY HERE (REGENERATE IT FIRST)
const TBA_KEY = "PUT_YOUR_NEW_KEY_HERE";

const headers = {
  "X-TBA-Auth-Key": TBA_KEY
};

app.use(cookieParser());

// 🎬 OBS SETUP
const obs = new OBSWebSocket();

async function connectOBS() {
  try {
    await obs.connect("ws://127.0.0.1:4455", "your_password_here");
    console.log("✅ Connected to OBS");
  } catch (err) {
    console.log("❌ OBS not connected (that's ok if not using it yet)");
  }
}
connectOBS();

// 🍪 Helpers
function getInputs(req) {
  const team = req.query.team || req.cookies.team;
  const date = req.query.date || req.cookies.date;
  return { team, date };
}

function saveCookies(res, team, date) {
  if (team) res.cookie("team", team, { maxAge: 7 * 86400000 });
  if (date) res.cookie("date", date, { maxAge: 7 * 86400000 });
}

// 🔍 API helpers
async function getEvents(team) {
  const res = await fetch(`https://www.thebluealliance.com/api/v3/team/frc${team}/events`, { headers });
  return res.json();
}

function findEvent(events, date) {
  return events.find(e => date >= e.start_date && date <= e.end_date);
}

async function getMatches(eventKey) {
  const res = await fetch(`https://www.thebluealliance.com/api/v3/event/${eventKey}/matches`, { headers });
  return res.json();
}

function teamMatches(matches, team) {
  return matches.filter(m =>
    m.alliances.red.team_keys.includes(`frc${team}`) ||
    m.alliances.blue.team_keys.includes(`frc${team}`)
  ).sort((a,b)=>a.match_number-b.match_number);
}

function bumperColor(match, team) {
  return match.alliances.red.team_keys.includes(`frc${team}`) ? "RED" : "BLUE";
}

// 🏠 CONTROL PANEL
app.get("/", (req, res) => {
  const { team, date } = getInputs(req);

  res.send(`
    <h1>FRC Stream Control</h1>

    <form>
      Team: <input name="team" value="${team || ""}" /><br/>
      Date: <input name="date" value="${date || ""}" /><br/>
      <button type="submit">Save</button>
    </form>

    <h2>Pages</h2>
    <a href="/current">Current</a><br/>
    <a href="/next-color">Next Color</a><br/>
    <a href="/next-matches">Next Matches</a><br/>
    <a href="/scores">Scores</a><br/>

    <h2>OBS Scenes</h2>
    <a href="/scene/Dashboard">Dashboard</a><br/>
    <a href="/scene/FullscreenMatch">Fullscreen Match</a>
  `);
});

// 1️⃣ CURRENT MATCH
app.get("/current", async (req, res) => {
  const { team, date } = getInputs(req);
  saveCookies(res, team, date);

  if (!team || !date) return res.send("Missing team/date");

  const events = await getEvents(team);
  const event = findEvent(events, date);
  if (!event) return res.send("No event");

  const matches = await getMatches(event.key);
  const list = teamMatches(matches, team);

  const current = list.find(m => m.actual_time);

  if (!current) return res.send("No current match");

  res.send(`
    <h1>Match ${current.match_number}</h1>
    <h2>${current.alliances.red.team_keys.join(" vs ")}</h2>
    <h2>VS</h2>
    <h2>${current.alliances.blue.team_keys.join(" vs ")}</h2>
  `);
});

// 2️⃣ NEXT COLOR
app.get("/next-color", async (req, res) => {
  const { team, date } = getInputs(req);
  saveCookies(res, team, date);

  const events = await getEvents(team);
  const event = findEvent(events, date);

  const matches = await getMatches(event.key);
  const list = teamMatches(matches, team);

  const next = list.find(m => !m.actual_time);

  res.send(`
    <h1>Next Match: ${next.match_number}</h1>
    <h1 style="color:${bumperColor(next, team)}">
      ${bumperColor(next, team)}
    </h1>
  `);
});

// 3️⃣ NEXT 3 MATCHES
app.get("/next-matches", async (req, res) => {
  const { team, date } = getInputs(req);
  saveCookies(res, team, date);

  const events = await getEvents(team);
  const event = findEvent(events, date);

  const matches = await getMatches(event.key);
  const list = teamMatches(matches, team);

  const next3 = list.filter(m => !m.actual_time).slice(0,3);

  res.send(next3.map(m => `
    <h2>Match ${m.match_number}</h2>
    <p>Red: ${m.alliances.red.team_keys.join(", ")}</p>
    <p>Blue: ${m.alliances.blue.team_keys.join(", ")}</p>
  `).join(""));
});

// 4️⃣ SCORES
app.get("/scores", async (req, res) => {
  const { team, date } = getInputs(req);
  saveCookies(res, team, date);

  const events = await getEvents(team);
  const event = findEvent(events, date);

  const matches = await getMatches(event.key);
  const list = teamMatches(matches, team);

  res.send(list.map(m => `
    <h2>Match ${m.match_number}</h2>
    <p>${m.alliances.red.score} - ${m.alliances.blue.score}</p>
  `).join(""));
});

// 🎬 OBS SCENE SWITCH
app.get("/scene/:name", async (req, res) => {
  try {
    await obs.call("SetCurrentProgramScene", {
      sceneName: req.params.name
    });
    res.send("Switched scene");
  } catch {
    res.send("OBS not connected");
  }
});

app.listen(PORT, () => {
  console.log("🚀 Running on http://localhost:3000");
});

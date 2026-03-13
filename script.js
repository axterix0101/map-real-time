import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase,
  ref,
  push,
  set,
  onValue,
  onDisconnect,
  serverTimestamp,
  query,
  limitToLast,
  get
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

/* =========================
   FIREBASE
========================= */
const firebaseConfig = {
  apiKey: "AIzaSyBrSPqY4P45jeh-5EtT387NwZbHF4QLoGk",
  authDomain: "map-real-time-b8180.firebaseapp.com",
  databaseURL: "https://map-real-time-b8180-default-rtdb.firebaseio.com",
  projectId: "map-real-time-b8180",
  storageBucket: "map-real-time-b8180.firebasestorage.app",
  messagingSenderId: "774779522505",
  appId: "1:774779522505:web:b7851c9c28a6c60bfcac18"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

/* =========================
   ELEMENTOS
========================= */
const appCard = document.getElementById("appCard");
const onlineCountEl = document.getElementById("onlineCount");
const timeHereEl = document.getElementById("timeHere");
const myRegionEl = document.getElementById("myRegion");
const recentCountEl = document.getElementById("recentCount");
const countryRankingEl = document.getElementById("countryRanking");
const messagesList = document.getElementById("messagesList");
const helloBtn = document.getElementById("helloBtn");
const panelBtn = document.getElementById("panelBtn");
const soundBtn = document.getElementById("soundBtn");

/* =========================
   ESTADO
========================= */
const sessionId = crypto.randomUUID();
const joinedAt = Date.now();

const presenceRef = ref(db, `presence/${sessionId}`);
const presenceRootRef = ref(db, "presence");
const messagesRef = query(ref(db, "messages"), limitToLast(30));
const visitorsRef = query(ref(db, "visitors"), limitToLast(80));

let map;
let neonMarkers = [];
let connectionLines = [];
let lastOnlineCount = 0;
let soundEnabled = true;
let lastVisitorsSignature = "";
let audioContext = null;

const HELLO_COOLDOWN_MS = 8000;
let lastHelloAt = 0;

/* =========================
   MAPA
========================= */
function initMap() {
  map = L.map("map", {
    zoomControl: true,
    worldCopyJump: true,
    minZoom: 2,
    maxZoom: 6
  }).setView([20, 0], 2);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(map);
}

function clearMapLayers() {
  neonMarkers.forEach((marker) => map.removeLayer(marker));
  connectionLines.forEach((line) => map.removeLayer(line));
  neonMarkers = [];
  connectionLines = [];
}

function createNeonMarker(lat, lng, label) {
  const neonIcon = L.divIcon({
    className: "",
    html: `<div class="neon-marker"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  });

  const marker = L.marker([lat, lng], { icon: neonIcon }).addTo(map);
  marker.bindPopup(`<b>${label}</b>`);
  neonMarkers.push(marker);
}

function createConnectionLine(from, to, weight = 2, opacity = 0.28) {
  const line = L.polyline([from, to], {
    color: "#00e5ff",
    weight,
    opacity,
    dashArray: "8 10",
    lineCap: "round"
  }).addTo(map);

  connectionLines.push(line);
}

function drawRecentConnections(visitors) {
  clearMapLayers();

  const validVisitors = visitors.filter((visitor) =>
    typeof visitor.latitude === "number" &&
    typeof visitor.longitude === "number" &&
    visitor.latitude !== 0 &&
    visitor.longitude !== 0
  );

  validVisitors.forEach((visitor) => {
    createNeonMarker(
      visitor.latitude,
      visitor.longitude,
      formatLocationText(visitor)
    );
  });

  for (let i = 1; i < validVisitors.length; i++) {
    const previous = validVisitors[i - 1];
    const current = validVisitors[i];

    createConnectionLine(
      [previous.latitude, previous.longitude],
      [current.latitude, current.longitude],
      i >= validVisitors.length - 3 ? 3 : 2,
      i >= validVisitors.length - 3 ? 0.42 : 0.22
    );
  }
}

/* =========================
   EFEITOS
========================= */
function animateCounter() {
  onlineCountEl.classList.remove("bump");
  void onlineCountEl.offsetWidth;
  onlineCountEl.classList.add("bump");
}

function glowCard() {
  appCard.classList.add("glow");
  setTimeout(() => appCard.classList.remove("glow"), 650);
}

function playEnterSound() {
  if (!soundEnabled) return;

  try {
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }

    const now = audioContext.currentTime;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.025, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.20);

    osc.connect(gain);
    gain.connect(audioContext.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  } catch (error) {
    console.log("Som indisponível no navegador.");
  }
}

/* =========================
   GEOLOCALIZAÇÃO
========================= */
async function getVisitorLocation() {
  try {
    const response = await fetch("https://ipapi.co/json/");
    const data = await response.json();

    return {
      country: data.country_name || "Desconhecido",
      region: data.region || "Região não identificada",
      city: data.city || "",
      latitude: Number(data.latitude) || 0,
      longitude: Number(data.longitude) || 0
    };
  } catch (error) {
    return {
      country: "Desconhecido",
      region: "Região não identificada",
      city: "",
      latitude: 0,
      longitude: 0
    };
  }
}

/* =========================
   FORMATADORES
========================= */
function formatLocationText(location) {
  return location.city
    ? `${location.country} • ${location.region} • ${location.city}`
    : `${location.country} • ${location.region}`;
}

function buildVisitorsSignature(visitors) {
  return visitors
    .map((visitor) => `${visitor.country}-${visitor.region}-${visitor.city}-${visitor.createdAt ?? ""}`)
    .join("|");
}

/* =========================
   TIMER
========================= */
function updateTimeHere() {
  const diff = Date.now() - joinedAt;
  const totalSeconds = Math.floor(diff / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  timeHereEl.textContent = `${minutes}:${seconds}`;
}

/* =========================
   RENDER
========================= */
function renderCountryRanking(presenceData) {
  countryRankingEl.innerHTML = "";

  if (!presenceData) {
    const li = document.createElement("li");
    li.textContent = "Ainda sem visitantes.";
    countryRankingEl.appendChild(li);
    return;
  }

  const countryCounts = {};

  Object.values(presenceData).forEach((person) => {
    const country = person.country || "Desconhecido";
    countryCounts[country] = (countryCounts[country] || 0) + 1;
  });

  const ranking = Object.entries(countryCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7);

  if (ranking.length === 0) {
    const li = document.createElement("li");
    li.textContent = "Ainda sem visitantes.";
    countryRankingEl.appendChild(li);
    return;
  }

  ranking.forEach(([country, count], index) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <div class="ranking-row">
        <div class="ranking-left">
          <span class="rank-number">${index + 1}</span>
          <span class="country-name">${country}</span>
        </div>
        <span class="country-count">${count}</span>
      </div>
    `;
    countryRankingEl.appendChild(li);
  });
}

function renderMessages(messagesData) {
  messagesList.innerHTML = "";

  if (!messagesData) {
    const li = document.createElement("li");
    li.textContent = "Nenhuma movimentação ainda.";
    messagesList.appendChild(li);
    return;
  }

  const messages = Object.values(messagesData).reverse();

  messages.forEach((msg) => {
    const li = document.createElement("li");

    if (msg.type === "entry") {
      li.innerHTML = `<span class="entry-highlight">${msg.text}</span>`;
    } else if (msg.type === "hello") {
      li.innerHTML = `<span class="hello-highlight">${msg.text}</span>`;
    } else {
      li.innerHTML = `<span class="system-highlight">${msg.text || "Mensagem"}</span>`;
    }

    messagesList.appendChild(li);
  });
}

/* =========================
   REGISTRAR VISITANTE
========================= */
async function registerVisitor() {
  const location = await getVisitorLocation();

  myRegionEl.textContent = formatLocationText(location);

  await set(presenceRef, {
    joinedAt: serverTimestamp(),
    country: location.country,
    region: location.region,
    city: location.city,
    latitude: location.latitude,
    longitude: location.longitude
  });

  onDisconnect(presenceRef).remove();

  const visitorEntryRef = push(ref(db, "visitors"));
  await set(visitorEntryRef, {
    country: location.country,
    region: location.region,
    city: location.city,
    latitude: location.latitude,
    longitude: location.longitude,
    createdAt: serverTimestamp()
  });

  const entryMsgRef = push(ref(db, "messages"));
  await set(entryMsgRef, {
    text: `Novo visitante: ${formatLocationText(location)}`,
    type: "entry",
    createdAt: serverTimestamp()
  });
}

/* =========================
   LISTENERS
========================= */
function listenPresence() {
  onValue(presenceRootRef, (snapshot) => {
    const presenceData = snapshot.val();
    const onlineCount = presenceData ? Object.keys(presenceData).length : 0;

    onlineCountEl.textContent = onlineCount;
    renderCountryRanking(presenceData);

    if (onlineCount !== lastOnlineCount) {
      animateCounter();
      glowCard();

      if (onlineCount > lastOnlineCount) {
        playEnterSound();
      }

      lastOnlineCount = onlineCount;
    }
  });
}

function listenMessages() {
  onValue(messagesRef, (snapshot) => {
    renderMessages(snapshot.val());
  });
}

function listenVisitors() {
  onValue(visitorsRef, (snapshot) => {
    const visitorsData = snapshot.val();

    if (!visitorsData) {
      recentCountEl.textContent = "0";
      clearMapLayers();
      return;
    }

    const visitors = Object.values(visitorsData)
      .filter(Boolean)
      .sort((a, b) => {
        const aTime = typeof a.createdAt === "number" ? a.createdAt : 0;
        const bTime = typeof b.createdAt === "number" ? b.createdAt : 0;
        return aTime - bTime;
      });

    const recentVisitors = visitors.slice(-10);
    recentCountEl.textContent = String(recentVisitors.length);

    drawRecentConnections(recentVisitors);

    const signature = buildVisitorsSignature(recentVisitors);

    if (signature !== lastVisitorsSignature && recentVisitors.length > 0) {
      const newest = recentVisitors[recentVisitors.length - 1];

      if (newest.latitude && newest.longitude) {
        map.flyTo([newest.latitude, newest.longitude], 3, {
          animate: true,
          duration: 1.2
        });
      }

      lastVisitorsSignature = signature;
    }
  });
}

/* =========================
   AÇÕES
========================= */
helloBtn.addEventListener("click", async () => {
  const now = Date.now();

  if (now - lastHelloAt < HELLO_COOLDOWN_MS) {
    return;
  }

  lastHelloAt = now;
  helloBtn.disabled = true;
  helloBtn.textContent = "Enviado...";

  try {
    const snapshot = await get(presenceRef);
    const myData = snapshot.val();

    const text = myData?.country
      ? `Alguém do ${myData.country} disse olá 👋`
      : "Alguém disse olá 👋";

    const messageRef = push(ref(db, "messages"));
    await set(messageRef, {
      text,
      type: "hello",
      createdAt: serverTimestamp()
    });
  } catch (error) {
    console.error("Erro ao enviar olá:", error);
  } finally {
    setTimeout(() => {
      helloBtn.disabled = false;
      helloBtn.textContent = "Dizer olá 👋";
    }, HELLO_COOLDOWN_MS);
  }
});

panelBtn.addEventListener("click", () => {
  document.body.classList.toggle("panel-mode");

  panelBtn.textContent = document.body.classList.contains("panel-mode")
    ? "Sair do painel"
    : "Modo painel";

  setTimeout(() => {
    map.invalidateSize();
  }, 300);
});

soundBtn.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundBtn.classList.toggle("active", soundEnabled);
  soundBtn.textContent = soundEnabled ? "Som ligado" : "Som desligado";
});

/* =========================
   START
========================= */
initMap();
updateTimeHere();
setInterval(updateTimeHere, 1000);

registerVisitor();
listenPresence();
listenMessages();
listenVisitors();
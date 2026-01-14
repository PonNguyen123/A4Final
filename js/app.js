const Store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch { return fallback; }
  },
  set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
};

const AppState = {
  pet: Store.get("pet", "cat"),
  need: Store.get("need", "Shop"),
  tier: Store.get("tier", "FREE"),
  savedPlaces: Store.get("savedPlaces", []), // {name, lat, lng, cityId}
  favorites: Store.get("favorites", []), // productId[]
  compare: Store.get("compare", []), // productId max 3
  cart: Store.get("cart", []), // {productId, qty}
  petProfile: Store.get("petProfile", null),
  gps: { lat: null, lng: null, ok: false }
};

function formatVND(v) {
  const n = Number(v || 0);
  return n.toLocaleString("vi-VN") + "đ";
}

function setActiveSeg(containerId, dataAttr, value) {
  const root = document.getElementById(containerId);
  [...root.querySelectorAll(".segBtn")].forEach(btn => {
    btn.classList.toggle("active", btn.dataset[dataAttr] === value);
  });
}

function setupTabs() {
  const tabs = [...document.querySelectorAll(".tab")];
  const panes = [...document.querySelectorAll(".tabPane")];

  tabs.forEach(t => t.addEventListener("click", () => {
    tabs.forEach(x => x.classList.remove("active"));
    t.classList.add("active");
    const id = t.dataset.tab;
    panes.forEach(p => p.classList.toggle("active", p.id === id));
    // refresh map layout when switching to map
    if (id === "mapTab") window.PN_Map?.invalidate();
  }));
}

function spawnFallingIcons() {
  const layer = document.getElementById("fallLayer");
  layer.innerHTML = "";
  const icons = ["🐱", "🐶", "🐾", "🦴"];
  const count = 26;

  for (let i = 0; i < count; i++) {
    const s = document.createElement("div");
    s.className = "fall";
    s.textContent = icons[Math.floor(Math.random() * icons.length)];
    s.style.left = Math.random() * 100 + "vw";
    s.style.animationDuration = (8 + Math.random() * 10) + "s";
    s.style.animationDelay = (-Math.random() * 10) + "s";
    s.style.fontSize = (18 + Math.random() * 18) + "px";
    layer.appendChild(s);
  }
}

function setupSegments() {
  // Pet seg
  document.getElementById("segPet").addEventListener("click", (e) => {
    const btn = e.target.closest(".segBtn");
    if (!btn) return;
    AppState.pet = btn.dataset.pet;
    Store.set("pet", AppState.pet);
    setActiveSeg("segPet", "pet", AppState.pet);
    window.PN_Shop?.renderProducts();
    window.PN_Map?.updateNearestPath();
  });

  // Need seg
  document.getElementById("segNeed").addEventListener("click", (e) => {
    const btn = e.target.closest(".segBtn");
    if (!btn) return;
    AppState.need = btn.dataset.need;
    Store.set("need", AppState.need);
    setActiveSeg("segNeed", "need", AppState.need);
    window.PN_Map?.updateNearestPath();
  });

  setActiveSeg("segPet", "pet", AppState.pet);
  setActiveSeg("segNeed", "need", AppState.need);
}

function setupSavedPlacesUI() {
  const wrap = document.getElementById("savedPlaces");
  wrap.innerHTML = "";
  AppState.savedPlaces.slice().reverse().slice(0, 10).forEach((p) => {
    const chip = document.createElement("button");
    chip.className = "savedChip";
    chip.textContent = p.name;
    chip.addEventListener("click", () => {
      window.PN_Map?.setDestination({ name: p.name, lat: p.lat, lng: p.lng, cityId: p.cityId }, true);
      // jump to map tab
      document.querySelector('[data-tab="mapTab"]').click();
    });
    wrap.appendChild(chip);
  });
}

function setupIntro() {
  const overlay = document.getElementById("introOverlay");
  const text = document.getElementById("introText");
  const back = document.getElementById("introBack");
  const next = document.getElementById("introNext");
  const done = document.getElementById("introDone");
  const btnIntro = document.getElementById("btnIntro");
  const rect = document.getElementById("guideRect");

  const steps = [
    {
      t: "Bước 1: Chọn loại thú cưng (Mèo / Chó / Khác). App sẽ ưu tiên gợi ý sản phẩm phù hợp.",
      rect: { x: 8, y: 16, w: 84, h: 30 }
    },
    {
      t: "Bước 2: Chọn nhu cầu (Food Stores / Veterinary / Hub). Map sẽ vẽ đường đỏ đến nơi gần nhất.",
      rect: { x: 8, y: 52, w: 84, h: 30 }
    },
    {
      t: "Bước 3: Nhập “Bạn muốn đi đâu?” (chỉ gợi ý Việt Nam). Blue path: GPS → điểm đến. Yellow path: cảnh báo traffic (demo).",
      rect: { x: 6, y: 10, w: 88, h: 80 }
    }
  ];
  let idx = 0;

  function applyStep() {
    const s = steps[idx];
    text.textContent = s.t;

    rect.setAttribute("x", s.rect.x);
    rect.setAttribute("y", s.rect.y);
    rect.setAttribute("width", s.rect.w);
    rect.setAttribute("height", s.rect.h);

    back.disabled = idx === 0;
    next.classList.toggle("hidden", idx === steps.length - 1);
    done.classList.toggle("hidden", idx !== steps.length - 1);
  }

  function open() {
    overlay.classList.remove("hidden");
    idx = 0;
    applyStep();
  }
  function close() {
    overlay.classList.add("hidden");
  }

  btnIntro.addEventListener("click", open);
  back.addEventListener("click", () => { if (idx > 0) { idx--; applyStep(); } });
  next.addEventListener("click", () => { if (idx < steps.length - 1) { idx++; applyStep(); } });
  done.addEventListener("click", close);

  // first run
  const first = Store.get("firstRunDone", false);
  if (!first) {
    Store.set("firstRunDone", true);
    open();
  }
}

(async function boot() {
  setupTabs();
  spawnFallingIcons();
  setupSegments();
  setupSavedPlacesUI();
  setupIntro();

  // Load data & init modules
  const data = await Data.loadAll();

  window.PN_Map = await PetMap.init(data, AppState, Store, formatVND, setupSavedPlacesUI);
  window.PN_Shop = await PetShop.init(data, AppState, Store, formatVND);
  window.PN_Cart = await PetCart.init(data, AppState, Store, formatVND);
  window.PN_Account = await PetAccount.init(AppState, Store);

  // GPS auto
  window.PN_Map.requestGPS();
})();
